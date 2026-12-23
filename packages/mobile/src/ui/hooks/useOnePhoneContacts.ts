import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CloudPage, CloudResult } from "@/domain/ports/togetherCloud.port";
import type { SocialRelationship } from "@/domain/ports/togetherSocial.port";
import type {
  OnePhoneContact,
  OnePhonePerson,
} from "@/domain/services/onePhoneSession";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { usePartnerRequests } from "@/state/partner-requests";
import { useAdapters } from "./useAdapters";
import { useAppForeground } from "./useAppForeground";
import { useOnlineStatus } from "./useOnlineStatus";

const MAX_PAGES = 100;
/** Every row, or null when any page can't be read. */
async function everyPage<T>(
  read: (cursor?: string) => CloudResult<CloudPage<T>>,
): Promise<T[] | null> {
  const rows: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await read(cursor).catch(() => null);
    if (!result?.ok) return null;
    rows.push(...result.value.data);
    if (!result.value.nextCursor) return rows;
    cursor = result.value.nextCursor;
  }
  return null;
}
const personOf = (row: SocialRelationship, me: string): OnePhonePerson => ({
  userId: row.userId === me ? row.friendId : row.userId,
  displayName: row.person?.displayName ?? null,
  avatarUrl: row.person?.avatarUrl ?? null,
});

/**
 * The training partners this account can log for. The last answer is kept on
 * the phone, so the list works offline; anyone who can't take a workout now
 * is left out, without saying why.
 */
export function useOnePhoneContacts(userId: string) {
  const { api } = useAdapters();
  const social = api.togetherSocial;
  const onePhone = api.onePhone;
  const online = useOnlineStatus();
  const owner = useOnePhoneSessionStore((s) => s.userId);
  const ready = useOnePhoneSessionStore((s) => s.ready);
  const saved = useOnePhoneSessionStore((s) => s.contacts);
  const mine = owner === userId && ready;
  const contacts = useMemo(() => (mine ? saved : []), [mine, saved]);
  /** Everyone who is a partner, whether or not they can be logged for. */
  const [partners, setPartners] = useState<readonly string[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const run = useRef(0);
  useEffect(() => {
    const runs = run;
    void useOnePhoneSessionStore.getState().load(userId);
    return () => {
      runs.current++;
    };
  }, [userId]);
  const refresh = useCallback(async () => {
    if (!social) return setState("failed");
    const mineRun = ++run.current;
    const [rows, shares] = await Promise.all([
      everyPage(social.friends.bind(social)),
      onePhone?.previousNumbers().catch(() => null) ?? null,
    ]);
    if (mineRun !== run.current) return;
    if (!rows) return setState("failed");
    const accepted = rows.filter((row) => row.status === "accepted");
    const before = useOnePhoneSessionStore.getState().contacts;
    const next: OnePhoneContact[] = accepted
      .filter((row) => row.canReceiveOnePhoneWorkout === true)
      .map((row) => {
        const person = personOf(row, userId);
        return {
          ...person,
          sharesPrevious: shares?.ok
            ? shares.value.some(
                (s) => s.person.userId === person.userId && s.sharesWithMe,
              )
            : (before.find((c) => c.userId === person.userId)?.sharesPrevious ??
              false),
        };
      })
      .sort((a, b) => (a.displayName ?? "").localeCompare(b.displayName ?? ""));
    await useOnePhoneSessionStore.getState().saveContacts(userId, next);
    if (mineRun !== run.current) return;
    setPartners(accepted.map((row) => personOf(row, userId).userId));
    setState("ready");
  }, [social, onePhone, userId]);
  // On arrival, back online, back in the app, and when a request is answered.
  const answered = usePartnerRequests((s) => s.revision);
  useEffect(() => {
    if (online) void refresh();
  }, [online, refresh, answered]);
  useAppForeground(() => void refresh());
  return { contacts, partners, online, state, refresh, stored: mine };
}
