import { TogetherScannerPresenter } from "@/ui/presenters/TogetherScannerPresenter";
import { CameraView, useCameraPermissions } from "expo-camera";
import QRCode from "react-native-qrcode-svg";
import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Share } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
} from "expo-router";
import {
  partnerCodeFrom,
  partnerCodeGone,
} from "@/domain/services/partnerLink";
import {
  isPartnerCodeLive,
  keptPartnerCode,
  type PartnerCode,
} from "@/state/partner-code";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnePhoneSharing } from "@/ui/hooks/useOnePhoneSharing";
import { usePartnerRequests } from "@/state/partner-requests";
import { OwnQrRequestSheet } from "@/ui/containers/onePhone/OwnQrRequestSheet";
import {
  TogetherPartnersPresenter,
  type PartnerRow,
  type PartnersTab,
} from "@/ui/presenters/TogetherPartnersPresenter";
import type {
  TogetherSocialApi,
  SocialRelationship,
  TemplateOffer,
} from "@/domain/ports/togetherSocial.port";
import type { CloudResult } from "@/domain/ports/togetherCloud.port";
import { useT } from "@/ui/hooks/useT";
import { reportTogetherFailure } from "@/diagnostics/together/togetherReport";
import { partnerInviteLink } from "@/adapters/together/partnerInviteLink";

/** Delay before the single automatic retry of a transient cold-start load failure. */
export const TRANSIENT_RETRY_MS = 4_000;

/**
 * A failure that says nothing about what was asked for: no signal, a timeout,
 * a session still starting, or the API edge shedding a cold start (5xx).
 */
const isTransient = (failure: unknown) => {
  const { code, status } = (failure ?? {}) as {
    code?: unknown;
    status?: unknown;
  };
  return (
    code === "unauthorized" ||
    code === "network" ||
    code === "timeout" ||
    (code === "server" && typeof status === "number" && status >= 500)
  );
};

/** A keyed account boundary removes rendered personal data immediately on account changes. */
/** Kept in place of its text, so it can be told apart in any language. */
const REQUEST_SENT = "request-sent";

export function TogetherPartnersContainer() {
  const { api } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const boundary = useRef(0);
  const active = useRef({ userId, api: api.togetherSocial });
  if (
    active.current.userId !== userId ||
    active.current.api !== api.togetherSocial
  ) {
    active.current = { userId, api: api.togetherSocial };
    boundary.current++;
  }
  const scope = active.current;
  return (
    <PartnersAccount
      key={`${userId ?? "signed-out"}:${boundary.current}`}
      userId={userId}
      api={api.togetherSocial}
      current={() => active.current === scope}
    />
  );
}
function PartnersAccount({
  userId,
  api,
  current,
}: {
  userId: string | null;
  api: TogetherSocialApi | undefined;
  current(): boolean;
}) {
  const t = useT();
  const [permission, requestPermission] = useCameraPermissions();
  // `?code=1` opens the Add tab with your QR; a partner's link carries their
  // code, and opens it with them found.
  const params = useLocalSearchParams<{ code?: string }>();
  // This screen's own, so a param is never cleared on a screen opened over it.
  const navigation = useNavigation() as {
    setParams(params: { code?: string }): void;
  };
  const linkedCode = partnerCodeFrom(params.code);
  const [code, setCode] = useState(""),
    // Undefined until the phone has been asked for the one it kept.
    [kept, setKept] = useState<PartnerCode | null | undefined>(undefined),
    [scanning, setScanning] = useState(false);
  const ownCode = kept && isPartnerCodeLive(kept) ? kept : null;
  const focused = useRef(false);
  const reloadRef = useRef<() => Promise<void>>(async () => {});
  const scanGeneration = useRef(0),
    scanned = useRef(false),
    // Android's camera permission dialog sends the app to "background";
    // closing the scanner then cancelled the very scan being granted.
    permissionPending = useRef(false);
  // A cold start races the auth bootstrap and the first reachability probe, so
  // an automatic load can fail transiently while the device is online. One
  // bounded retry absorbs that; a second failure, or a user pull, surfaces.
  const transientFailures = useRef(0),
    retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const generation = scanGeneration;
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active" && focused.current) void reloadRef.current();
      if (state === "background" && !permissionPending.current) {
        scanGeneration.current++;
        setScanning(false);
      }
    });
    return () => {
      generation.current++;
      listener.remove();
      clearTimeout(retryTimer.current);
    };
  }, []);
  const mounted = useRef(false),
    lock = useRef(false),
    reloadWanted = useRef(false),
    searchVersion = useRef(0);
  const [tab, setTab] = useState<PartnersTab>(params.code ? "Add" : "Partners"),
    [finding, setFinding] = useState(false),
    [query, setQuery] = useState("");
  const [friends, setFriends] = useState<PartnerRow[]>([]),
    [requests, setRequests] = useState<PartnerRow[]>([]),
    [results, setResults] = useState<PartnerRow[]>([]),
    // What a code lookup said. Kept apart from `error`, which every reload
    // of the lists clears.
    [lookupError, setLookupError] = useState(""),
    [offers, setOffers] = useState<TemplateOffer[]>([]);
  const [reporting, setReporting] = useState(false);
  const [selected, setSelected] = useState<PartnerRow | null>(null),
    [selectedOffer, setSelectedOffer] = useState<TemplateOffer | null>(null);
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false),
    [refreshing, setRefreshing] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const live = () => mounted.current && current();
  const row = (r: SocialRelationship): PartnerRow => ({
    userId: r.userId === userId ? r.friendId : r.userId,
    displayName: r.person?.displayName ?? null,
    avatarUrl: r.person?.avatarUrl ?? null,
    requestId: r.id,
    outgoing: r.initiatedBy === userId,
  });
  async function unwrap<T>(promise: CloudResult<T>): Promise<T> {
    const result = await promise;
    if (!result.ok) throw result.error;
    return result.value;
  }
  async function load(pull = false, keepError = false) {
    if (!api || !userId || !live()) return;
    if (lock.current) {
      // A code lookup holds the lock through its retry wait; the load it
      // turned away runs when it lets go, or the lists would stay empty.
      reloadWanted.current = true;
      return;
    }
    lock.current = true;
    reloadWanted.current = false;
    setLoading(true);
    if (pull) setRefreshing(true);
    if (!keepError) setError("");
    try {
      // Read complete bounded server pages, never silently presenting the first page as the whole list.
      const pages = async <T,>(
        read: (
          cursor?: string,
        ) => CloudResult<{ data: T[]; nextCursor: string | null }>,
      ) => {
        const values: T[] = [];
        let cursor: string | undefined;
        const seen = new Set<string>();
        do {
          const page = await unwrap(read(cursor));
          if (!live()) return [];
          values.push(...page.data);
          if (page.nextCursor) {
            if (seen.has(page.nextCursor) || seen.size >= 100)
              throw new Error("pagination");
            seen.add(page.nextCursor);
          }
          cursor = page.nextCursor ?? undefined;
        } while (cursor);
        return values;
      };
      const [f, r, o] = await Promise.all([
        pages(api.friends.bind(api)),
        pages(api.requests.bind(api)),
        pages(api.offers.bind(api)),
      ]);
      if (!live()) return;
      const partners = f.map(row);
      const pending = r
        .filter((request) => request.status === "pending")
        .map(row)
        .filter(
          (request) =>
            !partners.some((partner) => partner.userId === request.userId),
        );
      setFriends(partners);
      setRequests(pending);
      setNotice((value) =>
        value === REQUEST_SENT && !pending.some((request) => request.outgoing)
          ? ""
          : value,
      );
      setOffers(o.filter((x) => !x.revoked && x.recipientId === userId));
      transientFailures.current = 0;
    } catch (failure) {
      if (!live()) return;
      // Cold start fires many requests at once; the API edge answers the
      // overflow with 503 before the handler runs, so a 5xx is retried once.
      const transient = isTransient(failure);
      if (!pull && transient && transientFailures.current === 0) {
        transientFailures.current = 1;
        clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(() => {
          retryTimer.current = undefined;
          if (live() && focused.current) void reloadRef.current();
        }, TRANSIENT_RETRY_MS);
      } else setError(t("together:partners.error.refresh"));
    } finally {
      if (live()) {
        lock.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }
  reloadRef.current = load;
  /**
   * A lookup lets go of the lock, and the reload it turned away during its
   * retry wait runs. That reload leaves the line on screen alone: it is not
   * what the person asked for.
   */
  function release() {
    lock.current = false;
    setBusy(false);
    if (reloadWanted.current) void load(false, true);
  }
  // PER-254: while this person's own QR shows (the Add tab, with no sheet or
  // other screen over it), someone may be scanning it.
  const [onScreen, setOnScreen] = useState(false);
  const qrShowing =
    onScreen && tab === "Add" && ownCode !== null && !scanning && !finding;
  useEffect(() => {
    if (!qrShowing) return;
    usePartnerRequests.getState().setOwnQrVisible(true);
    return () => usePartnerRequests.getState().setOwnQrVisible(false);
  }, [qrShowing]);
  // A request answered from its sheet changes both lists.
  const answered = usePartnerRequests((s) => s.revision);
  const seenAnswered = useRef(answered);
  useEffect(() => {
    if (seenAnswered.current === answered) return;
    seenAnswered.current = answered;
    void reloadRef.current();
  }, [answered]);
  const sharing = useOnePhoneSharing();
  useEffect(() => {
    mounted.current = true;
    const version = searchVersion;

    return () => {
      mounted.current = false;
      version.current++;
    };
  }, [api, userId]);
  // The keyed account boundary remounts this component when api or userId change.
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      setOnScreen(true);
      void reloadRef.current();
      return () => {
        focused.current = false;
        setOnScreen(false);
      };
    }, []),
  );
  // The Add tab shows your QR. Issuing a code cancels the last one and any
  // link shared with it, so the one this phone kept is used until it expires,
  // and one is issued only when there is none. Issuing waits for the first
  // load to release the mutation lock. A partner's link is looked up first,
  // and never issues a code: that takes a tap on Add.
  const [pendingLink, setPendingLink] = useState(linkedCode);
  const [viaLink, setViaLink] = useState(
    params.code !== undefined && params.code !== "1",
  );
  // A link opened while this screen is already up changes the params without
  // mounting it again, so the state above never saw its code.
  const seenLink = useRef(linkedCode);
  useEffect(() => {
    if (seenLink.current === linkedCode) return;
    seenLink.current = linkedCode;
    if (!linkedCode) return;
    setTab("Add");
    setViaLink(true);
    setPendingLink(linkedCode);
  }, [linkedCode]);
  const codeAsked = useRef(false);
  const readKept = async () => {
    const value = userId ? await keptPartnerCode.read(userId) : null;
    if (live()) setKept(value);
    return value;
  };
  const prepareCode = async () => {
    codeAsked.current = true;
    // Again, as another copy of this screen may have issued one since.
    const again = await readKept();
    if (!live()) return;
    if (again || lock.current) {
      codeAsked.current = false;
      return;
    }
    await mutate("person-code", (key) => api!.personCode(key), "", {
      accept: (value) => {
        const issued = value as PartnerCode;
        setKept(issued);
        // An answer replayed after it expired is not a code to show: "Try
        // again" asks for a new one.
        if (!isPartnerCodeLive(issued)) {
          setError(t("together:partners.error.unconfirmed"));
          return;
        }
        codeAsked.current = false;
        void keptPartnerCode.write(userId!, issued);
      },
      quiet: true,
    });
  };
  useEffect(() => {
    void readKept();
    // Once per account: the keyed boundary remounts this component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A code that runs out while it is on screen goes, and the next is issued.
  useEffect(() => {
    if (!kept) return;
    const left = Date.parse(kept.expiresAt) - Date.now();
    const timer = setTimeout(() => setKept(null), Math.max(0, left));
    return () => clearTimeout(timer);
  }, [kept]);
  useEffect(() => {
    if (loading || busy || lock.current || !api || !userId) return;
    // Not before this phone's own code is read: the link may be its own.
    if (kept === undefined) return;
    if (pendingLink) {
      setPendingLink(null);
      void resolveCode(pendingLink, true);
    } else if (tab === "Add" && !viaLink && kept === null && !codeAsked.current)
      void prepareCode();
    // `prepareCode` and `resolveCode` are component-scope functions that read
    // the state listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingLink, tab, viaLink, kept, loading, busy, api, userId]);
  async function mutate(
    action: string,
    run: (key: string) => CloudResult<unknown>,
    success: string,
    options: {
      accept?: (value: unknown) => void;
      /** Issuing your code: leaves the results, messages and lists alone. */
      quiet?: boolean;
    } = {},
  ) {
    if (!api || !userId || !live() || lock.current) return;
    lock.current = true;
    setBusy(true);
    if (!options.quiet) {
      setError("");
      setNotice("");
    }
    const storageKey = `together.social.retry.v1:${userId}:${action}`;
    try {
      let key = await AsyncStorage.getItem(storageKey);
      if (!live()) return;
      if (!key) {
        key = randomUUID();
        await AsyncStorage.setItem(storageKey, key);
      }
      if (!live()) return;
      const result = await unwrap(run(key));
      // Remove only our account's completed command. Ambiguous failures retain its key for retry.
      await AsyncStorage.removeItem(storageKey);
      if (!live()) return;
      options.accept?.(result);
      if (options.quiet) return;
      setNotice(success);
      setSelected(null);
      setSelectedOffer(null);
      setResults([]);
      lock.current = false;
      await load();
    } catch {
      if (live()) setError(t("together:partners.error.unconfirmed"));
    } finally {
      if (live()) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  async function search() {
    if (!api || !userId || !live() || lock.current || query.trim().length < 2)
      return;
    const version = ++searchVersion.current;
    const term = query.trim();
    lock.current = true;
    setBusy(true);
    setError("");
    setResults([]);
    try {
      const result = await unwrap(api.people(term));
      if (live() && version === searchVersion.current) {
        setResults(result.data.filter((p) => p.userId !== userId));
        setNotice(
          result.data.length ? "" : t("together:partners.error.noMatch"),
        );
        if (result.nextCursor) setNotice(t("together:partners.firstMatches"));
      }
    } catch {
      if (live() && version === searchVersion.current)
        setError(t("together:partners.error.search"));
    } finally {
      if (live()) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  /**
   * `opened` is a link the app was opened with: it arrives with the cold
   * start, so one transient failure is retried before anything is said.
   */
  async function resolveCode(value = code, opened = false) {
    if (!api || !userId || !live() || lock.current) return;
    const normalized = partnerCodeFrom(value);
    if (!normalized) {
      setError("");
      setLookupError(t("together:partners.error.notCode"));
      return;
    }
    const version = ++searchVersion.current;
    const current = () => live() && version === searchVersion.current;
    setError("");
    setResults([]);
    // Somebody opening the link they were about to send: it isn't expired.
    if (normalized === ownCode?.code) {
      setLookupError(t("together:partners.error.own"));
      if (opened) navigation.setParams({ code: undefined });
      return;
    }
    lock.current = true;
    setBusy(true);
    setLookupError("");
    try {
      let found = await api.resolvePersonCode(normalized);
      if (!found.ok && opened && isTransient(found.error) && current()) {
        await new Promise((done) => setTimeout(done, TRANSIENT_RETRY_MS));
        if (!current()) return;
        found = await api.resolvePersonCode(normalized);
      }
      if (!found.ok) throw found.error;
      if (current()) setResults([{ ...found.value, personCode: normalized }]);
    } catch (failure) {
      if (!current()) return;
      // Only the server can say a code has gone. Anything else (no signal,
      // too many searches, a broken answer) must not send someone to ask for
      // a new code that works no better.
      const gone = partnerCodeGone(failure);
      setLookupError(
        t(
          gone
            ? "together:partners.error.gone"
            : "together:partners.error.search",
        ),
      );
      const failed = (failure as { code?: unknown } | null)?.code;
      reportTogetherFailure({
        mode: "online",
        stage: "partner-code",
        code: typeof failed === "string" ? failed : "unknown",
        copy: gone ? "specific" : "fallback",
      });
    } finally {
      if (live()) {
        release();
        // Once answered, the code leaves the address, so opening the same
        // link again (after a lookup that failed, say) is a change this
        // screen sees. Not before: the screen mounts again once the session
        // is read, and would find no code.
        if (opened) navigation.setParams({ code: undefined });
      }
    }
  }
  async function scan() {
    if (!live() || !api || !userId) return;
    const generation = ++scanGeneration.current;
    try {
      let result = permission;
      if (!result?.granted) {
        permissionPending.current = true;
        try {
          result = await requestPermission();
        } finally {
          permissionPending.current = false;
        }
      }
      if (!live() || generation !== scanGeneration.current) return;
      if (!result.granted) {
        setError(t("together:partners.error.cameraDenied"));
        return;
      }
      scanned.current = false;
      setScanning(true);
    } catch {
      if (live()) setError(t("together:partners.error.cameraPaste"));
    }
  }
  const available = !!api && !!userId;
  const screen = (
    <TogetherPartnersPresenter
      codeReady={!!ownCode}
      codeOffered={!viaLink || !!ownCode}
      onRetryCode={() => {
        setError("");
        void prepareCode();
      }}
      code={code}
      codeValid={partnerCodeFrom(code) !== null}
      onCode={(value) => {
        setCode(value);
        searchVersion.current++;
        setResults([]);
        setLookupError("");
      }}
      onResolve={() => void resolveCode()}
      onCopyLink={() => {
        if (ownCode && isPartnerCodeLive(ownCode) && live())
          void Clipboard.setStringAsync(partnerInviteLink(ownCode.code)).catch(
            () => {
              if (live()) setError(t("together:partners.error.copy"));
            },
          );
      }}
      onShareLink={() => {
        if (ownCode && isPartnerCodeLive(ownCode) && live())
          void Share.share({
            message: t("together:partners.shareMessage", {
              link: partnerInviteLink(ownCode.code),
            }),
          }).catch(() => {
            if (live()) setError(t("together:partners.error.share"));
          });
      }}
      finding={finding}
      onFinding={(value) => {
        setFinding(value);
        searchVersion.current++;
        setResults([]);
        setNotice("");
        setError("");
        setLookupError("");
      }}
      onScan={() => void scan()}
      qr={
        ownCode ? (
          <QRCode
            value={ownCode.code}
            size={140}
            backgroundColor="transparent"
          />
        ) : undefined
      }
      onCancelScan={() => {
        scanGeneration.current++;
        setScanning(false);
      }}
      scanner={
        scanning ? (
          <TogetherScannerPresenter
            onCancel={() => {
              scanGeneration.current++;
              setScanning(false);
            }}
            camera={
              <CameraView
                testID="partner-code-camera"
                style={{ flex: 1, width: "100%" }}
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={({ data }) => {
                  if (scanned.current || !live()) return;
                  scanned.current = true;
                  setScanning(false);
                  setCode(data);
                  void resolveCode(data);
                }}
              />
            }
          />
        ) : undefined
      }
      tab={tab}
      query={query}
      busy={busy || loading}
      loading={loading}
      refreshing={refreshing}
      available={available}
      error={
        !userId
          ? t("together:partners.error.signIn")
          : !api
            ? t("together:partners.error.version")
            : error || lookupError
      }
      notice={
        notice === REQUEST_SENT ? t("together:partners.done.sent") : notice
      }
      friends={friends}
      requests={requests}
      results={results}
      offers={offers}
      reporting={reporting}
      onReporting={setReporting}
      selected={selected}
      onePhone={
        selected && sharing.settings
          ? {
              muted:
                sharing.settings.muted.find(
                  (m) => m.person.userId === selected.userId,
                ) ?? null,
              numbers:
                sharing.permissions?.find(
                  (row) => row.person.userId === selected.userId,
                ) ?? null,
              busy: sharing.busy,
              notice: sharing.noticeFor(selected.userId),
              onMute: (muted) => sharing.setMuted(selected, muted),
              onNumbers: (allowed) =>
                sharing.setPreviousNumbers(selected, allowed),
            }
          : undefined
      }
      selectedOffer={selectedOffer}
      onTab={(value) => {
        scanGeneration.current++;
        setScanning(false);
        setTab(value);
        if (value === "Add") setViaLink(false);
        searchVersion.current++;
        setResults([]);
        setLookupError("");
        setNotice("");
        setFinding(false);
      }}
      onQuery={(value) => {
        setQuery(value);
        searchVersion.current++;
        setResults([]);
        setNotice("");
      }}
      onSearch={() => void search()}
      onRefresh={() => {
        void load(true);
      }}
      onBack={() => router.back()}
      onSelect={(value) => {
        setReporting(false);
        // An error from an earlier visit isn't this one's.
        sharing.clearNotice();
        setSelected(value);
      }}
      onRequest={(id) =>
        void mutate(
          `request:${id}`,
          (key) =>
            api!.request(
              key,
              id,
              results.find((p) => p.userId === id)?.personCode,
            ),
          REQUEST_SENT,
        )
      }
      onDecide={(id, decision) =>
        void mutate(
          `decide:${id}:${decision}`,
          (key) => api!.decide(key, id, decision),
          decision === "accept"
            ? t("together:partners.done.accepted")
            : t("together:partners.done.declined"),
        )
      }
      onRemove={(id) =>
        void mutate(
          `remove:${id}`,
          (key) => api!.remove(key, id),
          t("together:partners.done.removed"),
        )
      }
      onBlock={(id) =>
        void mutate(
          `block:${id}`,
          (key) => api!.block(key, id, true),
          t("together:partners.done.blocked"),
        )
      }
      onReport={(id, reason) =>
        void mutate(
          `report:${id}:${reason}`,
          (key) =>
            api!.report(key, {
              subjectUserId: id,
              context: "together",
              reason,
            }),
          t("together:partners.done.reported"),
        )
      }
      onOffer={setSelectedOffer}
      onCopy={(id) => {
        if (
          offers.some((o) => o.id === id && !o.revoked) &&
          selectedOffer?.id === id
        )
          void mutate(
            `copy:${id}`,
            (key) => api!.copy(key, id),
            t("together:partners.done.copied"),
          );
      }}
    />
  );
  return (
    <>
      {screen}
      <OwnQrRequestSheet qrShowing={qrShowing} />
    </>
  );
}
