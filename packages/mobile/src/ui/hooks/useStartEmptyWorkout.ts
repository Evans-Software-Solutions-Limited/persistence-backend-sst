import { useCallback } from "react";
import { router } from "expo-router";
import { useWorkoutTotalCapGate } from "@/ui/hooks/useWorkoutTotalCapGate";

/**
 * useStartEmptyWorkout — the one way to start an empty workout (PER-69).
 *
 * Returns `startEmptyWorkout()`. It opens the active workout screen with no
 * `workoutId`, where `ActiveSessionContainer` creates a session with no
 * exercises and the athlete adds them as they train. Like every other start,
 * it opens the workout already in progress if there is one, never a second.
 *
 * Behind the same free-tier over-limit lock as every other start: the server
 * refuses to record any workout for a locked account
 * (`evaluateWorkoutTotalCapLock`), so letting one start would lose it.
 */
export function useStartEmptyWorkout(): () => void {
  const { isOverLimit, onLocked } = useWorkoutTotalCapGate();
  return useCallback(() => {
    if (isOverLimit) {
      onLocked();
      return;
    }
    router.push("/(app)/session" as never);
  }, [isOverLimit, onLocked]);
}
