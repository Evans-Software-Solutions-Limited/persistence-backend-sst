import { useCallback, useEffect, useMemo } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import { useCoachLibraryTab } from "@/state/coach-library-tab";
import {
  groupLibrary,
  type LibrarySectionKey,
} from "@/domain/services/coachForms.service";
import {
  useCoachFormConflicts,
  useCoachFormSchedules,
  useCoachFormStats,
  useCoachFormsLibrary,
} from "@/ui/hooks/useCoachForms";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import {
  useCoachWorkoutLibrary,
  useCreateCoachWorkout,
} from "@/ui/hooks/useCoachWorkoutLibrary";
import { CoachLibraryHubContainer } from "@/ui/containers/CoachLibraryHubContainer";
import { CoachResourcesLibraryContainer } from "@/ui/containers/coachResources/CoachResourcesLibraryContainer";
import { CoachMealPlansLibraryContainer } from "@/ui/containers/coachMealPlans/CoachMealPlansLibraryContainer";
import {
  CoachLibraryPresenter,
  isLibrarySegment,
} from "@/ui/presenters/coachForms/CoachLibraryPresenter";
import { FormsLibraryPresenter } from "@/ui/presenters/coachForms/FormsLibraryPresenter";
import { WorkoutsLibraryPresenter } from "@/ui/presenters/coachForms/WorkoutsLibraryPresenter";

/** Which trigger the send sheet starts on after "+ Add" in a C10g section. */
export const SECTION_TRIGGER: Partial<Record<LibrarySectionKey, string>> = {
  on_join: "on_join",
  repeating: "weekly",
};

/** C10g — the Forms segment's body. */
export function CoachFormsLibraryContainer() {
  const router = useRouter();
  const library = useCoachFormsLibrary();
  const schedules = useCoachFormSchedules();
  const stats = useCoachFormStats();
  const { conflicts } = useCoachFormConflicts();
  const online = useOnlineStatus();

  const sections = useMemo(
    () =>
      groupLibrary(
        library.data?.forms ?? [],
        schedules.data ?? [],
        stats.data,
        conflicts,
      ),
    [library.data, schedules.data, stats.data, conflicts],
  );

  const onRefresh = useCallback(() => {
    void library.refresh();
    void schedules.refresh();
    void stats.refresh();
  }, [library, schedules, stats]);

  return (
    <FormsLibraryPresenter
      sections={sections}
      isLoading={library.data === null && library.error === null}
      isRefreshing={library.isRefreshing}
      offline={!online}
      onRefresh={onRefresh}
      onOpen={(formId) =>
        router.push({
          pathname: "/(app)/coach-forms/[id]",
          params: { id: formId },
        } as never)
      }
      onAdd={(section) => {
        const trigger = SECTION_TRIGGER[section];
        router.push({
          pathname: "/(app)/coach-forms/edit",
          params: trigger ? { trigger } : {},
        } as never);
      }}
    />
  );
}

/**
 * PER-215 — the Workouts segment's body (canvas C5c row style): every
 * workout the coach has built, cache-first so it works offline (the
 * `cached_coach_workout_library` slot the standalone workout library uses).
 */
export function CoachWorkoutsLibraryContainer() {
  const library = useCoachWorkoutLibrary();
  const onCreate = useCreateCoachWorkout();
  const online = useOnlineStatus();
  return (
    <WorkoutsLibraryPresenter
      workouts={library.workouts}
      isLoading={library.isLoading}
      isRefreshing={library.isRefreshing}
      error={library.error}
      hasCache={library.hasCache}
      offline={!online}
      onRefresh={library.onRefresh}
      onOpen={library.onOpen}
      onCreate={onCreate}
    />
  );
}

/**
 * PER-129 K shell — the coach Library tab. Forms is live (C10g), Workouts
 * lists the coach's workouts (PER-215), Programmes is the existing
 * programmes hub, Meals and Resources are their libraries.
 * `?segment=` (e.g. the old Programs tab's redirect) picks the segment.
 */
export function CoachLibraryContainer() {
  const router = useRouter();
  const { segment: param } = useLocalSearchParams<{ segment?: string }>();
  const segment = useCoachLibraryTab((s) => s.segment);
  const setSegment = useCoachLibraryTab((s) => s.setSegment);
  const onNewWorkout = useCreateCoachWorkout();

  useEffect(() => {
    if (isLibrarySegment(param)) setSegment(param);
  }, [param, setSegment]);

  return (
    <CoachLibraryPresenter
      segment={segment}
      onSegment={setSegment}
      onNewForm={() => router.push("/(app)/coach-forms/edit" as never)}
      onNewWorkout={onNewWorkout}
    >
      {segment === "forms" ? (
        <CoachFormsLibraryContainer />
      ) : segment === "workouts" ? (
        <CoachWorkoutsLibraryContainer />
      ) : segment === "programmes" ? (
        <CoachLibraryHubContainer embedded />
      ) : segment === "resources" ? (
        <CoachResourcesLibraryContainer />
      ) : (
        <CoachMealPlansLibraryContainer />
      )}
    </CoachLibraryPresenter>
  );
}
