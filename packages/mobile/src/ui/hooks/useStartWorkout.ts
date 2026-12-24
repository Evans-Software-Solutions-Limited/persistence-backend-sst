import { useCallback } from "react";
import { router } from "expo-router";
import { useWorkoutTotalCapGate } from "@/ui/hooks/useWorkoutTotalCapGate";

/**
 * useStartWorkout: starts a saved workout from a list (Train › Library, and
 * P's quick actions).
 *
 * Free-tier over-limit lock: goes to the resolution screen instead of
 * starting a session. Checked here first, because the server's
 * `evaluateWorkoutTotalCapLock` 402 only fires once the session flushes,
 * which is too late. Otherwise it hands off to the session route, which seeds
 * the workout from `?workoutId=` and opens the one in progress if there is one.
 */
export function useStartWorkout(): (workoutId: string) => void {
  const { isOverLimit, onLocked } = useWorkoutTotalCapGate();
  return useCallback(
    (workoutId: string) => {
      if (isOverLimit) {
        onLocked();
        return;
      }
      router.push(`/(app)/session?workoutId=${workoutId}` as never);
    },
    [isOverLimit, onLocked],
  );
}
