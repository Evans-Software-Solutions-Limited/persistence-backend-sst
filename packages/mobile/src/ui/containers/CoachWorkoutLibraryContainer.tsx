import { router } from "expo-router";
import { useCallback, useEffect } from "react";
import { useUserMode } from "@/state/user-mode";
import {
  useCoachWorkoutLibrary,
  useCreateCoachWorkout,
} from "@/ui/hooks/useCoachWorkoutLibrary";
import { CoachWorkoutLibraryPresenter } from "@/ui/presenters/coach/CoachWorkoutLibraryPresenter";

/**
 * Coach Workout library container. Coach-gated (a non-coach who deep-links
 * here is bounced to the tabs index, mirroring `ProgramEditorContainer`).
 *
 * The data (cache-first read of `cached_coach_workout_library`, focus
 * refresh, write-through) lives in `useCoachWorkoutLibrary`, which Library →
 * Workouts on the coach Library tab shares (PER-215).
 *
 * `embedded` (specs/24-coach-authoring § B.3): when rendered as the Workouts
 * body of `<CoachLibraryHubContainer>`, the presenter drops its own
 * SafeAreaView top edge + back-button header (the hub owns that chrome).
 * Standalone (the `app/(app)/workouts/library.tsx` route, still deep-link
 * reachable) keeps the header + back unchanged.
 *
 * Spec: specs/milestones/WORKOUT-AUTHORING-V2/design.md § 11
 */
export function CoachWorkoutLibraryContainer({
  embedded = false,
}: { embedded?: boolean } = {}) {
  const mode = useUserMode((s) => s.mode);
  const library = useCoachWorkoutLibrary();
  const onCreate = useCreateCoachWorkout();

  // Coach-only surface.
  useEffect(() => {
    if (mode !== "coach") {
      router.replace("/(app)/(tabs)");
    }
  }, [mode]);

  const onBack = useCallback(() => router.back(), []);

  return (
    <CoachWorkoutLibraryPresenter
      workouts={library.workouts}
      isLoading={library.isLoading}
      isRefreshing={library.isRefreshing}
      error={library.error}
      onBack={onBack}
      onCreate={onCreate}
      onOpen={library.onOpen}
      onRefresh={library.onRefresh}
      embedded={embedded}
    />
  );
}
