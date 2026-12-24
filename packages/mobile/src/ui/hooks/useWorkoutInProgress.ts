import { useEffect, useRef } from "react";
import { useSegments } from "expo-router";
import { provideWorkoutInProgress } from "@/state/workout-in-progress";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";

/**
 * Answers `AppUpdateGate` when it asks whether a workout is open (PER-164).
 * Mounted once under the providers.
 *
 * The workout storage is the authority: it answers for your own, one-phone,
 * Together and coach-run workouts alike. The `useActiveWorkout` pointer doesn't,
 * as most workouts start without setting it. A finished workout still being
 * saved on its rating screen counts too; its summary doesn't.
 */
export function useWorkoutInProgress(): void {
  const { storage } = useAdapters();
  const userId = useAuth().session?.userId ?? null;
  const segments = useSegments() as readonly string[];
  const read = () =>
    (segments[1] === "session" && segments[2] !== "summary") ||
    (userId !== null && storage.getActiveSession(userId) !== null);
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => provideWorkoutInProgress(() => latest.current()), []);
}
