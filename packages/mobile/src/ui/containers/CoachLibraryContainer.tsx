import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import { useCoachLibraryTab } from "@/state/coach-library-tab";
import {
  groupLibrary,
  type LibrarySectionKey,
} from "@/domain/services/coachForms.service";
import {
  normaliseLibraryQuery,
  searchLibrary,
} from "@/domain/services/coachLibrarySearch.service";
import {
  useCoachFormConflicts,
  useCoachFormSchedules,
  useCoachFormStats,
  useCoachFormsLibrary,
} from "@/ui/hooks/useCoachForms";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useGetPrograms } from "@/ui/hooks/useGetPrograms";
import { useCoachResourceLibrary } from "@/ui/hooks/useCoachResources";
import {
  useCoachWorkoutLibrary,
  useCreateCoachWorkout,
} from "@/ui/hooks/useCoachWorkoutLibrary";
import { ProgramsListContainer } from "@/ui/containers/ProgramsListContainer";
import { ExerciseListContainer } from "@/ui/containers/ExerciseListContainer";
import { CoachResourcesLibraryContainer } from "@/ui/containers/coachResources/CoachResourcesLibraryContainer";
import { CoachMealPlansLibraryContainer } from "@/ui/containers/coachMealPlans/CoachMealPlansLibraryContainer";
import {
  CoachLibraryPresenter,
  isLibrarySegment,
  type LibrarySegment,
} from "@/ui/presenters/coachForms/CoachLibraryPresenter";
import { FormsLibraryPresenter } from "@/ui/presenters/coachForms/FormsLibraryPresenter";
import { WorkoutsLibraryPresenter } from "@/ui/presenters/coachForms/WorkoutsLibraryPresenter";
import { LibrarySearchPresenter } from "@/ui/presenters/coachForms/LibrarySearchPresenter";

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
 * PER-198 — the library-wide search's results (canvas C5c). Mounted only
 * while there is a query, so the reads below start when the coach searches.
 * Each read is cache-first: whatever is on the phone is searched at once,
 * offline too, and a refresh updates the results when it lands.
 */
export function CoachLibrarySearchContainer(p: {
  query: string;
  onOpenResource: (title: string) => void;
}) {
  const router = useRouter();
  const online = useOnlineStatus();
  const programmes = useGetPrograms();
  const workouts = useCoachWorkoutLibrary();
  const forms = useCoachFormsLibrary();
  const resources = useCoachResourceLibrary();

  const results = useMemo(
    () =>
      searchLibrary(
        {
          programmes: programmes.data,
          workouts: workouts.workouts,
          forms: forms.data?.forms ?? null,
          resources: resources.data,
        },
        p.query,
      ),
    [programmes.data, workouts.workouts, forms.data, resources.data, p.query],
  );

  return (
    <LibrarySearchPresenter
      query={p.query}
      results={results}
      offline={!online}
      onOpenProgramme={(id) => router.push(`/(app)/programs/${id}` as never)}
      onOpenWorkout={workouts.onOpen}
      onOpenForm={(id) =>
        router.push({
          pathname: "/(app)/coach-forms/[id]",
          params: { id },
        } as never)
      }
      onOpenResource={p.onOpenResource}
    />
  );
}

/**
 * PER-129 K shell — the coach Library tab. Forms is live (C10g), Workouts
 * lists the coach's workouts (PER-215), Programmes and Exercises are their
 * lists, Meals and Resources are their libraries. PER-198 (C5c): tabs only,
 * no embedded hub, and a library-wide search above the tabs; while it has
 * a query, its results replace the tab's body.
 * `?segment=` (e.g. the old Programs tab's redirect) picks the segment.
 */
export function CoachLibraryContainer() {
  const router = useRouter();
  const { segment: param } = useLocalSearchParams<{ segment?: string }>();
  const segment = useCoachLibraryTab((s) => s.segment);
  const setSegment = useCoachLibraryTab((s) => s.setSegment);
  const onNewWorkout = useCreateCoachWorkout();
  const [query, setQuery] = useState("");
  // A resource result opens Resources, already searched for that resource.
  const [resourcesQuery, setResourcesQuery] = useState("");

  useEffect(() => {
    if (isLibrarySegment(param)) setSegment(param);
  }, [param, setSegment]);

  const searching = normaliseLibraryQuery(query) !== "";

  const onSegment = useCallback(
    (next: LibrarySegment) => {
      // Choosing a tab leaves the search and shows that tab.
      setQuery("");
      setResourcesQuery("");
      setSegment(next);
    },
    [setSegment],
  );

  const onOpenResource = useCallback(
    (title: string) => {
      setQuery("");
      setResourcesQuery(title);
      setSegment("resources");
    },
    [setSegment],
  );

  return (
    <CoachLibraryPresenter
      segment={segment}
      onSegment={onSegment}
      onNewForm={() => router.push("/(app)/coach-forms/edit" as never)}
      onNewWorkout={onNewWorkout}
      onNewProgramme={() => router.push("/(app)/programs/create" as never)}
      onNewExercise={() => router.push("/(app)/exercises/create" as never)}
      query={query}
      onQuery={setQuery}
    >
      {searching ? (
        <CoachLibrarySearchContainer
          query={query}
          onOpenResource={onOpenResource}
        />
      ) : segment === "forms" ? (
        <CoachFormsLibraryContainer />
      ) : segment === "workouts" ? (
        <CoachWorkoutsLibraryContainer />
      ) : segment === "programmes" ? (
        <ProgramsListContainer />
      ) : segment === "exercises" ? (
        <ExerciseListContainer />
      ) : segment === "resources" ? (
        <CoachResourcesLibraryContainer initialQuery={resourcesQuery} />
      ) : (
        <CoachMealPlansLibraryContainer />
      )}
    </CoachLibraryPresenter>
  );
}
