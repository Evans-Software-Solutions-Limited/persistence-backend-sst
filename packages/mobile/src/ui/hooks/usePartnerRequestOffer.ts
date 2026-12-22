import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import type {
  SocialRelationship,
  TogetherSocialApi,
} from "@/domain/ports/togetherSocial.port";
import { usePartnerRequests } from "@/state/partner-requests";
import { useAdapters } from "./useAdapters";
import { useAppForeground } from "./useAppForeground";

/** How often the requests are read while this person's own QR is on screen. */
export const PARTNER_REQUEST_POLL_MS = 4_000;
const seenKey = (userId: string) =>
  `together.partner-request.seen.v1:${userId}`;
const SEEN_MAX = 100;
const JUST_NOW_MS = 5 * 60_000;
const MAX_PAGES = 10;
/** The request was answered elsewhere, withdrawn, or the two can't interact. */
const GONE = ["NOT_FOUND", "INVALID_STATE", "FORBIDDEN"];

export interface PartnerRequestOffer {
  requestId: string;
  name: string;
  avatarUrl: string | null;
  /** Sent in the last few minutes: "Just now" on the sheet. */
  justNow: boolean;
}

/** Every pending request this account received, newest first; null if unreadable. */
async function received(
  social: TogetherSocialApi,
  userId: string,
): Promise<SocialRelationship[] | null> {
  const rows: SocialRelationship[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await social.requests(cursor);
    if (!result.ok) return null;
    rows.push(...result.value.data);
    if (!result.value.nextCursor) break;
    cursor = result.value.nextCursor;
  }
  return rows
    .filter((row) => row.status === "pending" && row.initiatedBy !== userId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

async function readSeen(userId: string): Promise<string[]> {
  try {
    const parsed: unknown = JSON.parse(
      (await AsyncStorage.getItem(seenKey(userId))) ?? "[]",
    );
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

/**
 * The partner request to offer now (canvas P0). It is read on launch, on each
 * return to the foreground, when a request push arrives, and every few seconds
 * while this person's own QR is showing. Each request is offered once: "Not
 * now" leaves it in Training partners. Mount one per signed-in account.
 */
export function usePartnerRequestOffer(userId: string) {
  const { api, notifications } = useAdapters();
  const social = api.togetherSocial;
  const [offer, setOffer] = useState<PartnerRequestOffer | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(true);
  const reading = useRef(false);
  const again = useRef(false);
  const answering = useRef(false);
  const seen = useRef<string[] | null>(null);
  /** One key per request, kept over retries, so Accept lands once. */
  const keys = useRef(new Map<string, string>());

  const check = useCallback(async () => {
    if (!social) return;
    if (reading.current) {
      again.current = true;
      return;
    }
    reading.current = true;
    try {
      do {
        again.current = false;
        seen.current ??= await readSeen(userId);
        const rows = await received(social, userId);
        if (!mounted.current || answering.current || !rows) continue;
        const next = rows.find((row) => !seen.current!.includes(row.id));
        setOffer((current) =>
          current && rows.some((row) => row.id === current.requestId)
            ? current
            : next
              ? {
                  requestId: next.id,
                  name: next.person?.displayName?.trim() || "Training partner",
                  avatarUrl: next.person?.avatarUrl ?? null,
                  justNow:
                    Date.now() - Date.parse(next.createdAt) < JUST_NOW_MS,
                }
              : null,
        );
      } while (again.current && mounted.current);
    } catch {
      // Offline: the next poll, foreground or push reads it.
    } finally {
      reading.current = false;
    }
  }, [social, userId]);

  useEffect(() => {
    mounted.current = true;
    void check();
    return () => {
      mounted.current = false;
    };
  }, [check]);

  const foreground = useAppForeground(() => void check());
  const ownQrVisible = usePartnerRequests((s) => s.ownQrVisible);
  const polling = ownQrVisible && foreground;
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(() => {
      // A slow read is never overlapped, and never queued behind itself.
      if (!reading.current) void check();
    }, PARTNER_REQUEST_POLL_MS);
    return () => clearInterval(timer);
  }, [polling, check]);

  useEffect(
    () =>
      notifications.addNotificationReceivedListener((info) => {
        if (info?.type === "friend_request") void check();
      }),
    [notifications, check],
  );

  const close = useCallback(
    (requestId: string) => {
      const ids = [...(seen.current ?? []), requestId].slice(-SEEN_MAX);
      seen.current = ids;
      void AsyncStorage.setItem(seenKey(userId), JSON.stringify(ids)).catch(
        () => undefined,
      );
      setFailed(false);
      setOffer(null);
    },
    [userId],
  );

  const dismiss = useCallback(() => {
    if (offer && !answering.current) close(offer.requestId);
  }, [offer, close]);

  const accept = useCallback(async () => {
    if (!offer || !social || answering.current) return;
    const { requestId } = offer;
    answering.current = true;
    setBusy(true);
    setFailed(false);
    const key = keys.current.get(requestId) ?? randomUUID();
    keys.current.set(requestId, key);
    try {
      const result = await social.decide(key, requestId, "accept");
      if (!mounted.current) return;
      const code = result.ok
        ? undefined
        : (result.error as { togetherCode?: string }).togetherCode;
      if (result.ok || (code && GONE.includes(code))) {
        close(requestId);
        usePartnerRequests.getState().answered();
      } else setFailed(true);
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      answering.current = false;
      if (mounted.current) setBusy(false);
    }
  }, [offer, social, close]);

  return { offer, busy, failed, accept, dismiss, check };
}
