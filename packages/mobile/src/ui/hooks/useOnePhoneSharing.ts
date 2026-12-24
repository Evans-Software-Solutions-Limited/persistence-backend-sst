import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { randomUUID } from "expo-crypto";
import type {
  OnePhoneResult,
  OnePhoneSettings,
  PreviousNumbersPermission,
} from "@/domain/ports/onePhone.port";
import type { SocialPerson } from "@/domain/ports/togetherSocial.port";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { t } from "@persistence/i18n";

interface Sharing {
  settings: OnePhoneSettings;
  permissions: PreviousNumbersPermission[];
}

/**
 * What my partners may do for me on one phone (canvas row S): log for me, see
 * my previous numbers, and who is muted. The server's answer is the truth: a
 * switch moves at once and moves back if the change is refused. `state` is null
 * until read, and always null for another account.
 */
export function useOnePhoneSharing() {
  const api = useAdapters().api.onePhone;
  const userId = useAuth().session?.userId ?? null;
  const [held, setHeld] = useState<{ userId: string; value: Sharing } | null>(
    null,
  );
  const [failed, setFailed] = useState(false);
  /** The last refused change, with the partner it was about (null: nobody). */
  const [refused, setRefused] = useState<{
    personId: string | null;
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const locked = useRef(false);
  const state = held && held.userId === userId ? held.value : null;
  const latest = useRef(state);
  latest.current = state;

  const load = useCallback(async () => {
    if (!api || !userId) return;
    const mine = ++generation.current;
    const [settings, permissions] = await Promise.all([
      api.settings().catch(() => null),
      api.previousNumbers().catch(() => null),
    ]);
    if (mine !== generation.current) return;
    if (settings?.ok && permissions?.ok) {
      setFailed(false);
      setHeld({
        userId,
        value: { settings: settings.value, permissions: permissions.value },
      });
    } else setFailed(true);
  }, [api, userId]);
  useFocusEffect(
    useCallback(() => {
      locked.current = false;
      setBusy(false);
      setRefused(null);
      void load();
      return () => {
        generation.current++;
      };
    }, [load]),
  );

  const change = async <T>(
    personId: string | null,
    next: Sharing,
    send: (key: string) => OnePhoneResult<T>,
    confirm: (value: T, shown: Sharing) => Sharing,
  ) => {
    const before = latest.current;
    if (!userId || !before || locked.current) return;
    locked.current = true;
    const mine = ++generation.current;
    setBusy(true);
    setRefused(null);
    setHeld({ userId, value: next });
    const result = await send(randomUUID()).catch(() => null);
    if (mine !== generation.current) return;
    locked.current = false;
    setBusy(false);
    if (result?.ok) setHeld({ userId, value: confirm(result.value, next) });
    else {
      setHeld({ userId, value: before });
      setRefused({
        personId,
        text: t("together:error.change"),
      });
    }
  };

  const setPartnersCanLog = (value: boolean) => {
    if (!api || !state) return;
    const apply = (on: boolean, s: Sharing): Sharing => ({
      ...s,
      settings: { ...s.settings, partnersCanLogForMe: on },
    });
    void change(
      null,
      apply(value, state),
      (key) => api.setPartnersCanLog(key, value),
      (saved, shown) => apply(saved.partnersCanLogForMe, shown),
    );
  };
  const setMuted = (person: SocialPerson, value: boolean) => {
    if (!api || !state) return;
    const apply = (on: boolean, s: Sharing): Sharing => {
      const others = s.settings.muted.filter(
        (m) => m.person.userId !== person.userId,
      );
      return {
        ...s,
        settings: {
          ...s.settings,
          muted: on
            ? [...others, { person, mutedSince: new Date().toISOString() }]
            : others,
        },
      };
    };
    void change(
      person.userId,
      apply(value, state),
      (key) => api.setMuted(person.userId, key, value),
      (saved, shown) => apply(saved.muted, shown),
    );
  };
  const setPreviousNumbers = (person: SocialPerson, value: boolean) => {
    if (!api || !state) return;
    const apply = (
      allowed: boolean,
      allowedSince: string | null,
      s: Sharing,
    ): Sharing => ({
      ...s,
      permissions: s.permissions.map((row) =>
        row.person.userId === person.userId
          ? { ...row, allowed, allowedSince }
          : row,
      ),
    });
    void change(
      person.userId,
      apply(value, value ? new Date().toISOString() : null, state),
      (key) => api.setPreviousNumbers(person.userId, key, value),
      (saved, shown) => apply(saved.allowed, saved.allowedSince, shown),
    );
  };

  const clearNotice = useCallback(() => setRefused(null), []);

  return {
    /** False in a build or test without the port: draw nothing. */
    available: !!api && !!userId,
    settings: state?.settings ?? null,
    permissions: state?.permissions ?? null,
    failed,
    busy,
    /** For a page that shows everyone. */
    notice: refused?.text ?? "",
    /** For one partner's sheet: only what was refused about them. */
    noticeFor: (personId: string) =>
      refused?.personId === personId ? refused.text : "",
    clearNotice,
    reload: load,
    setPartnersCanLog,
    setMuted,
    setPreviousNumbers,
  };
}
export type OnePhoneSharing = ReturnType<typeof useOnePhoneSharing>;
