import { useCallback, useEffect, useMemo } from "react";
import { randomUUID } from "expo-crypto";
import type { StoragePort } from "@/domain/ports/storage.port";
import type { WorkoutSession } from "@/domain/models/session";
import {
  toSentWorkout,
  type OnePhoneLive,
  type OnePhoneSentWorkout,
} from "@/domain/services/onePhoneSession";
import { sendOnePhoneWorkouts } from "@/application/onePhone/sendOnePhoneWorkouts";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { useAdapters } from "./useAdapters";
import { useAppForeground } from "./useAppForeground";
import { useOnlineStatus } from "./useOnlineStatus";

/** How often unsent halves are looked at while the app is open. A refused one rests longer. */
export const ONE_PHONE_RETRY_MS = 60_000;

/** The one-phone session on top of this workout, if there is one. */
export function useOnePhoneLive(
  userId: string | null,
  localSessionId: string | undefined,
): { live: OnePhoneLive | null; ready: boolean } {
  const owner = useOnePhoneSessionStore((s) => s.userId);
  const ready = useOnePhoneSessionStore((s) => s.ready);
  const live = useOnePhoneSessionStore((s) => s.live);
  useEffect(() => {
    if (userId) void useOnePhoneSessionStore.getState().load(userId);
  }, [userId]);
  const mine = !!userId && owner === userId && ready;
  return {
    ready: mine,
    live: mine && live?.localSessionId === localSessionId ? live : null,
  };
}

/**
 * Whether the open workout is a one-phone workout, read now rather than at the
 * last render. False until this account's record has been read.
 */
export function isOnePhoneWorkout(
  userId: string,
  open: Pick<WorkoutSession, "id"> | null,
): boolean {
  const { userId: owner, live } = useOnePhoneSessionStore.getState();
  return !!open && owner === userId && live?.localSessionId === open.id;
}

/** The partners a finished workout was logged for, by when it started. */
export function useOnePhoneSent(
  userId: string | null,
  workout: Pick<WorkoutSession, "id" | "startedAt"> | null,
): OnePhoneSentWorkout | null {
  const owner = useOnePhoneSessionStore((s) => s.userId);
  const sent = useOnePhoneSessionStore((s) => s.sent);
  useEffect(() => {
    if (userId) void useOnePhoneSessionStore.getState().load(userId);
  }, [userId]);
  return useMemo(() => {
    if (!workout || !userId || owner !== userId) return null;
    // The sync gives a workout a new id, so its start is what lasts.
    const start = Date.parse(workout.startedAt);
    return (
      sent.find(
        (w) =>
          w.localSessionId === workout.id || Date.parse(w.startedAt) === start,
      ) ?? null
    );
  }, [sent, owner, userId, workout]);
}

/**
 * Squares the live session with the athlete's own workout after a restart.
 * Killed after their workout was saved: the partners' halves still go. Their
 * workout discarded: the halves go with it.
 */
export async function recoverOnePhone(
  userId: string,
  storage: Pick<StoragePort, "getActiveSession">,
): Promise<void> {
  const store = useOnePhoneSessionStore.getState();
  await store.load(userId);
  const { live, userId: owner } = useOnePhoneSessionStore.getState();
  if (!live || owner !== userId) return;
  const open = storage.getActiveSession(userId)?.id === live.localSessionId;
  if (open && live.finishingAt)
    await store.update(userId, live.localSessionId, (l) => ({
      ...l,
      finishingAt: undefined,
    }));
  else if (!open)
    await store.finish(
      userId,
      live.localSessionId,
      live.finishingAt
        ? toSentWorkout(
            live,
            { startedAt: live.startedAt, completedAt: live.finishingAt },
            randomUUID,
          )
        : null,
    );
}

/**
 * Sends partners' halves: on launch, on each return to the app, when the
 * connection comes back, right after a workout finishes, and every minute
 * while any is left; one the server refused waits its own time. Mount one per signed-in account.
 */
export function useOnePhoneSender(userId: string) {
  const { api, auth, storage } = useAdapters();
  const onePhone = api.onePhone;
  const online = useOnlineStatus();
  const unsent = useOnePhoneSessionStore((s) =>
    s.userId === userId
      ? s.sent.reduce(
          (n, w) => n + w.partners.filter((p) => p.status === "unsent").length,
          0,
        )
      : 0,
  );
  const send = useCallback(() => {
    if (!onePhone) return;
    void sendOnePhoneWorkouts({
      userId,
      api: onePhone,
      isCurrent: async () => {
        const session = await auth.getSession().catch(() => null);
        return !!session?.ok && session.value?.userId === userId;
      },
    });
  }, [onePhone, auth, userId]);
  useEffect(() => {
    void recoverOnePhone(userId, storage);
  }, [userId, storage]);
  const foreground = useAppForeground();
  const trying = foreground && online && unsent > 0;
  useEffect(() => {
    if (!trying) return;
    send();
    const timer = setInterval(send, ONE_PHONE_RETRY_MS);
    return () => clearInterval(timer);
  }, [trying, send]);
}
