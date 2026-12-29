import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { type ScrollViewInstance } from "react-native";
import { showPopUp } from "@/ui/components/foundation";
import { useScrollToTopOnTabPress } from "@/ui/hooks/useScrollToTopOnTabPress";

import { deleteWorkoutCommand } from "@/application/commands/delete-workout.command";
import type { Workout } from "@/domain/models/workout";
import { workoutLine } from "@/domain/services/workoutLibrary.service";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useLibraryWorkouts } from "@/ui/hooks/useLibraryWorkouts";
import { useStartEmptyWorkout } from "@/ui/hooks/useStartEmptyWorkout";
import { useStartWorkout } from "@/ui/hooks/useStartWorkout";
import { useWorkouts } from "@/ui/hooks/useWorkouts";
import { useWorkoutLibrary } from "@/ui/hooks/useWorkoutLibrary";
import { useWorkoutTotalCapGate } from "@/ui/hooks/useWorkoutTotalCapGate";
import { WorkoutsListPresenter } from "@/ui/presenters/WorkoutsListPresenter";
import { readShowTemplateWorkouts } from "@/application/queries/show-template-workouts";
import { useLanguage, useT } from "@/ui/hooks/useT";

/**
 * Train > Workouts segment container. Owns data fetching (useWorkouts),
 * splits the lists into Assigned, My workouts and Templates (PER-247, canvas
 * T4), and holds the navigation and mutation handlers.
 * Renders as a headerless body under <TrainHubContainer>.
 *
 * Spec: specs/04-workout-management/design.md § <WorkoutsListPresenter>
 *       (revised 2026-06-01 to the prototype-hubs.jsx composition)
 */
export function WorkoutsListContainer() {
  const t = useT();
  const language = useLanguage();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const workouts = useWorkouts();
  const [showTemplateWorkouts, setShowTemplateWorkouts] = useState(() => {
    if (!userId) return true;
    return readShowTemplateWorkouts(storage, userId);
  });
  const markWorkoutsChanged = useWorkoutLibrary((s) => s.markChanged);
  // Free-tier "3 workouts TOTAL, over-limit lock" — client-side gate on the
  // log-past entry point; `useStartWorkout` has the same one.
  const totalCapGate = useWorkoutTotalCapGate();

  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTopOnTabPress(scrollRef);

  // Re-read the cache on focus so workouts created/edited in the modal
  // stack (`/workouts/create`, `/workouts/[id]/edit`) appear without a
  // manual pull-to-refresh.
  const rereadCache = workouts.rereadCache;
  useFocusEffect(
    useCallback(() => {
      rereadCache();
      if (userId) {
        setShowTemplateWorkouts(readShowTemplateWorkouts(storage, userId));
      }
    }, [rereadCache, storage, userId]),
  );

  const { library, refreshPlans } = useLibraryWorkouts(workouts);
  const templates = useMemo(() => {
    void language;
    return (showTemplateWorkouts ? workouts.default.workouts : []).map(
      (workout) => ({
        workout,
        detail: workoutLine(workout),
      }),
    );
  }, [showTemplateWorkouts, workouts.default.workouts, language]);
  const quota = workouts.mine.quota;

  const used = quota?.used ?? 0;
  const limit = quota?.limit ?? null;
  const isAtLimit = limit !== null && used >= limit;

  const workoutsRefresh = workouts.refresh;
  const onRefresh = useCallback(() => {
    void workoutsRefresh();
    refreshPlans();
  }, [workoutsRefresh, refreshPlans]);
  const onStartEmpty = useStartEmptyWorkout();

  const onUpgrade = useCallback(() => {
    router.push("/(auth)/subscription-selection" as never);
  }, []);

  // Create is disabled at the free-tier cap, where the limit card has Upgrade.
  // The backend refuses the create (402) there too.
  const onCreate = useCallback(() => {
    router.push("/(app)/workouts/create" as never);
  }, []);

  const onOpen = useCallback((workoutId: string) => {
    router.push(`/(app)/workouts/${workoutId}` as never);
  }, []);

  const onStart = useStartWorkout();

  const onLogPast = useCallback(() => {
    if (totalCapGate.isOverLimit) {
      totalCapGate.onLocked();
      return;
    }
    router.push("/(app)/session?retroactive=true" as never);
  }, [totalCapGate]);

  const confirmDelete = useCallback(
    (workout: Workout) => {
      showPopUp(
        t("train:workout.delete.title"),
        t("train:workout.delete.body", { name: workout.name }),
        [
          { text: t("cancel"), style: "cancel" },
          {
            text: t("delete"),
            style: "destructive",
            onPress: () => {
              // `userId` is guaranteed non-null here: confirmDelete is only
              // reached via the owner long-press menu, which the presenter
              // wires only when currentUserId (=== userId) owns the workout.
              // Synchronous command: optimistic local removal + a DELETE
              // intent on the sync queue. rereadCache (not refresh) so the
              // still-pending DELETE doesn't race the server.
              deleteWorkoutCommand(
                { storage, userId: userId as string },
                workout.id,
              );
              markWorkoutsChanged();
              rereadCache();
            },
          },
        ],
      );
    },
    [storage, userId, rereadCache, markWorkoutsChanged, t],
  );

  // Owner long-press → Edit / Delete context menu (AC 1.6). The presenter
  // only wires this for rows the current user owns, so we can assume
  // ownership here. Delete opens a destructive confirm before committing.
  const onLongPress = useCallback(
    (workout: Workout) => {
      showPopUp(workout.name, undefined, [
        {
          text: t("train:workout.edit"),
          onPress: () =>
            router.push(`/(app)/workouts/${workout.id}/edit` as never),
        },
        {
          text: t("delete"),
          style: "destructive",
          onPress: () => confirmDelete(workout),
        },
        { text: t("cancel"), style: "cancel" },
      ]);
    },
    [confirmDelete, t],
  );

  const isInitialLoading =
    workouts.isRefreshing &&
    library.assigned.length === 0 &&
    library.mine.length === 0 &&
    templates.length === 0;

  return (
    <WorkoutsListPresenter
      scrollRef={scrollRef}
      isInitialLoading={isInitialLoading}
      error={workouts.error}
      isRefreshing={workouts.isRefreshing}
      assigned={library.assigned}
      assignedFrom={library.assignedFrom}
      mine={library.mine}
      templates={templates}
      userWorkoutLimit={limit ?? undefined}
      isAtLimit={isAtLimit}
      currentUserId={userId ?? undefined}
      onStartEmpty={onStartEmpty}
      onCreate={onCreate}
      onLogPast={onLogPast}
      onUpgrade={onUpgrade}
      onOpen={onOpen}
      onStart={onStart}
      onLongPress={onLongPress}
      onRetry={onRefresh}
      onRefresh={onRefresh}
    />
  );
}
