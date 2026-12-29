import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCameraPermissions } from "expo-camera";
import { randomUUID } from "expo-crypto";
import type { OnePhonePerson } from "@/domain/services/onePhoneSession";
import {
  partnerCodeFrom,
  partnerCodeGone,
} from "@/domain/services/partnerLink";
import {
  isPartnerCodeLive,
  keptPartnerCode,
  type PartnerCode,
} from "@/state/partner-code";
import { usePartnerRequests } from "@/state/partner-requests";
import { useAdapters } from "./useAdapters";
import { useAppForeground } from "./useAppForeground";
import { useCloseAfterSave } from "./useCloseAfterSave";
import { t } from "@persistence/i18n";

/** How often an invitation sent from here is checked for its answer. */
export const INVITED_POLL_MS = 4_000;

/** The shipped lines from Training partners, so both places say the same. */
export const ADD_PARTNER_ERRORS = {
  get code() {
    return t("together:partners.error.unconfirmed");
  },
  get notCode() {
    return t("together:partners.error.notCode");
  },
  get gone() {
    return t("together:partners.error.gone");
  },
  get search() {
    return t("together:partners.error.search");
  },
  get camera() {
    return t("together:partners.error.camera");
  },
} as const;

/** One retry key per account and action, kept until the action lands. */
async function once<T>(
  userId: string,
  action: string,
  run: (key: string) => Promise<{ ok: true; value: T } | { ok: false }>,
): Promise<T | null> {
  const slot = `together.social.retry.v1:${userId}:${action}`;
  let key = await AsyncStorage.getItem(slot).catch(() => null);
  if (!key) {
    key = randomUUID();
    await AsyncStorage.setItem(slot, key).catch(() => undefined);
  }
  const result = await run(key).catch(() => ({ ok: false as const }));
  if (!result.ok) return null;
  await AsyncStorage.removeItem(slot).catch(() => undefined);
  return result.value;
}

/**
 * Canvas A3–A4b: my QR, scanning theirs, and what became of an invitation,
 * all without leaving the partner list.
 */
export function useAddPartner(p: {
  userId: string;
  /** Accepted partners now; null until they've been read. */
  partners: readonly string[] | null;
  refresh(): Promise<void>;
  onInvited(person: OnePhonePerson): void;
  onAccepted(person: OnePhonePerson): void;
}) {
  const { api } = useAdapters();
  const social = api.togetherSocial;
  const [visible, setVisible] = useState(false);
  const [code, setCode] = useState<PartnerCode | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [invited, setInvited] = useState<OnePhonePerson[]>([]);
  const [, requestPermission] = useCameraPermissions();
  const mounted = useRef(true);
  const lock = useRef(false);
  const asking = useRef(false);
  const latest = useRef(p);
  latest.current = p;
  useEffect(() => {
    mounted.current = true;
    const listener = AppState.addEventListener("change", (state) => {
      // Android's permission dialog also sends the app to the background.
      if (state === "background" && !asking.current) setScanning(false);
    });
    return () => {
      mounted.current = false;
      listener.remove();
    };
  }, []);

  const open = useCallback(() => {
    setVisible(true);
    setNotice("");
    if (!social || lock.current) return;
    if (code && isPartnerCodeLive(code)) return;
    const { userId } = latest.current;
    lock.current = true;
    void (async () => {
      // Issuing a code cancels the last one and any link shared with it, so
      // the one Training partners kept is used while it lasts.
      const kept = await keptPartnerCode.read(userId);
      const next =
        kept ??
        (await once(userId, "person-code", (key) => social.personCode(key)));
      lock.current = false;
      if (!mounted.current) return;
      // An answer replayed after it expired is not a code to show.
      if (!next || !isPartnerCodeLive(next)) {
        setCode(null);
        return setNotice(ADD_PARTNER_ERRORS.code);
      }
      setCode(next);
      if (!kept) void keptPartnerCode.write(userId, next);
    })();
  }, [social, code]);
  const close = useCallback(() => {
    setVisible(false);
    setScanning(false);
  }, []);

  // While my own QR shows, someone may be scanning it (canvas P0).
  const qrShowing = visible && !scanning && code !== null;
  useEffect(() => {
    if (!qrShowing) return;
    usePartnerRequests.getState().setOwnQrVisible(true);
    return () => usePartnerRequests.getState().setOwnQrVisible(false);
  }, [qrShowing]);

  const scan = useCallback(async () => {
    setNotice("");
    asking.current = true;
    const permission = await requestPermission().catch(() => null);
    asking.current = false;
    if (!mounted.current) return;
    if (permission?.granted) setScanning(true);
    else setNotice(ADD_PARTNER_ERRORS.camera);
  }, [requestPermission]);

  const startSave = useCloseAfterSave(visible, close);
  const scanned = useCallback(
    async (data: string) => {
      if (!social || lock.current) return;
      lock.current = true;
      const save = startSave();
      setScanning(false);
      setBusy(true);
      const fail = (message: string) => {
        if (mounted.current) setNotice(message);
      };
      try {
        const personCode = partnerCodeFrom(data);
        if (!personCode) return fail(ADD_PARTNER_ERRORS.notCode);
        const found = await social.resolvePersonCode(personCode);
        // Only the server can say a code has gone (PER-265).
        if (!found.ok)
          return fail(
            partnerCodeGone(found.error)
              ? ADD_PARTNER_ERRORS.gone
              : ADD_PARTNER_ERRORS.search,
          );
        const person = found.value;
        const me = latest.current.userId;
        if (person.userId === me) return fail(ADD_PARTNER_ERRORS.notCode);
        const sent = await once(me, `request:${person.userId}`, (key) =>
          social.request(key, person.userId, personCode),
        );
        if (!sent) return fail(ADD_PARTNER_ERRORS.code);
        let status = sent.status;
        if (status === "pending") {
          // They may have asked first: both scanning is both saying yes.
          const theirs = await social.requests();
          if (
            theirs.ok &&
            theirs.value.data.some(
              (r) => r.id === sent.requestId && r.initiatedBy === person.userId,
            )
          ) {
            const answer = await once(me, `accept:${sent.requestId}`, (key) =>
              social.decide(key, sent.requestId, "accept"),
            );
            if (!answer) return fail(ADD_PARTNER_ERRORS.code);
            status = "accepted";
          }
        }
        if (!mounted.current) return;
        save.close();
        if (status === "accepted") {
          await latest.current.refresh();
          if (mounted.current) latest.current.onAccepted(person);
          return;
        }
        setInvited((list) => [
          ...list.filter((x) => x.userId !== person.userId),
          person,
        ]);
        latest.current.onInvited(person);
      } catch {
        fail(ADD_PARTNER_ERRORS.code);
      } finally {
        lock.current = false;
        if (mounted.current) setBusy(false);
      }
    },
    [social, startSave],
  );

  // An invitation sent from here turns into a partner as soon as they accept.
  const foreground = useAppForeground();
  const waiting = invited.length > 0;
  useEffect(() => {
    if (!waiting || !foreground) return;
    let reading = false;
    const timer = setInterval(() => {
      // A newer read replaces one in flight, so on a slow connection
      // overlapping polls would never finish.
      if (reading) return;
      reading = true;
      void latest.current.refresh().finally(() => (reading = false));
    }, INVITED_POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, foreground]);
  const partners = p.partners;
  useEffect(() => {
    const accepted = invited.filter((x) => partners?.includes(x.userId));
    if (!accepted.length) return;
    setInvited((list) => list.filter((x) => !accepted.includes(x)));
    for (const person of accepted) latest.current.onAccepted(person);
  }, [partners, invited]);

  return {
    visible,
    qrShowing,
    open,
    close,
    code: code?.code ?? null,
    scanning,
    scan,
    scanned,
    stopScanning: () => setScanning(false),
    busy,
    notice,
    invited,
  };
}
