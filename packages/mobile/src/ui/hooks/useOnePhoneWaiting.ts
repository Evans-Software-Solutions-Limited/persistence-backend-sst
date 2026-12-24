import { useCallback, useMemo } from "react";
import { useOnePhoneWaitingStore } from "@/state/one-phone-waiting";
import type { WaitingWorkout } from "@/domain/ports/onePhone.port";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useNow } from "./useNow";

const NONE: WaitingWorkout[] = [];

/** This account's waiting workouts, soonest to go first, without any whose time has run out. */
export function useOnePhoneWaiting() {
  const userId = useAuth().session?.userId ?? null;
  const owner = useOnePhoneWaitingStore((s) => s.userId);
  const items = useOnePhoneWaitingStore((s) => s.items);
  const now = useNow();
  const waiting = useMemo(
    () =>
      userId !== null && owner === userId
        ? items.filter((item) => Date.parse(item.expiresAt) > now)
        : NONE,
    [items, owner, userId, now],
  );
  return { waiting, now };
}

/** Reads this account's list again; does nothing signed out. */
export function useRefreshOnePhoneWaiting(): () => void {
  const onePhone = useAdapters().api.onePhone;
  const userId = useAuth().session?.userId ?? null;
  return useCallback(() => {
    if (userId && onePhone)
      void useOnePhoneWaitingStore
        .getState()
        .load(userId, onePhone)
        .catch(() => undefined);
  }, [userId, onePhone]);
}

/** The number on the Together section tab and the Train tab (canvas P4, P5). */
export function useOnePhoneWaitingCount(): number {
  return useOnePhoneWaiting().waiting.length;
}
