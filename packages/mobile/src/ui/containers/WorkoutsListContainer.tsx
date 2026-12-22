import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { Alert, type ScrollViewInstance } from "react-native";
import { useScrollToTopOnTabPress } from "@/ui/hooks/useScrollToTopOnTabPress";

import { deleteWorkoutCommand } from "@/application/commands/delete-workout.command";
import type { Workout } from "@/domain/models/workout";
import {
  workoutLibrary,
  workoutLine,
} from "@/domain/services/workoutLibrary.service";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useCoachPlans } from "@/ui/hooks/useCoachPlans";
import { useGetHome } from "@/ui/hooks/useGetHome";
import { useMyCoaches } from "@/ui/hooks/useMyCoaches";
import { useStartEmptyWorkout } from "@/ui/hooks/useStartEmptyWorkout";
import { useWorkouts } from "@/ui/hooks/useWorkouts";
import { useWorkoutLibrary } from "@/ui/hooks/useWorkoutLibrary";
import { useWorkoutTotalCapGate } from "@/ui/hooks/useWorkoutTotalCapGate";
import { useLoadoutGate } from "@/ui/hooks/useLoadoutGate";
import { WorkoutsListPresenter } from "@/ui/presenters/WorkoutsListPresenter";
import { readShowTemplateWorkouts } from "@/application/queries/show-template-workouts";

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
  // start-workout entry point. See onStart below.
  const totalCapGate = useWorkoutTotalCapGate();
  const loadoutGate = useLoadoutGate();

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

  // The coaches' programmes name and order what they assigned.
  const { coaches } = useMyCoaches();
  const { plans, refresh: refreshPlans } = useCoachPlans({
    userId,
    coaches,
    enabled: coaches.length > 0,
    home: useGetHome().data,
  });
  const library = useMemo(() => {
    const allowed = (list: Workout[]) =>
      list.filter((w) => loadoutGate.allowed || w.variationKind !== "loadout");
    return workoutLibrary({
      mine: allowed(workouts.mine.workouts),
      assigned: allowed(workouts.assigned.workouts),
      coaches,
      plans,
      userId,
    });
  }, [
    loadoutGate.allowed,
    workouts.mine,
    workouts.assigned,
    coaches,
    plans,
    userId,
  ]);
  const templates = useMemo(
    () =>
      (showTemplateWorkouts ? workouts.default.workouts : []).map(
        (workout) => ({
          workout,
          detail: workoutLine(workout),
        }),
      ),
    [showTemplateWorkouts, workouts.default.workouts],
  );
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

  const onCreate = useCallback(() => {
    // Free-tier (incl. expired/cancelled → reverted) cap: route to the paywall
    // instead of the creator. The backend rejects the create with a 402
    // (assertEntitlement) regardless, but gating here surfaces the upsell at tap
    // time rather than after the optimistic local write fails to sync. Mirrors
    // the `onStart` over-limit gate. `isAtLimit` is false for premium/trainer
    // (limit === null), so they're never blocked.
    if (isAtLimit) {
      onUpgrade();
      return;
    }
    router.push("/(app)/workouts/create" as never);
  }, [isAtLimit, onUpgrade]);

  const onOpen = useCallback((workoutId: string) => {
    router.push(`/(app)/workouts/${workoutId}` as never);
  }, []);

  const onStart = useCallback(
    (workoutId: string) => {
      // Free-tier over-limit lock: route to the resolution screen instead
      // of starting a session. Checked client-side first (the server's
      // `evaluateWorkoutTotalCapLock` 402 backstop only fires once the
      // session actually flushes, which is too late for a good UX here).
      if (totalCapGate.isOverLimit) {
        totalCapGate.onLocked();
        return;
      }
      // Hands off to 05-active-session via the session route's ?workoutId=
      // param (the real session-start entry — no `useStartSession` hook
      // exists; the local active-session machine seeds from the template).
      router.push(`/(app)/session?workoutId=${workoutId}` as never);
    },
    [totalCapGate],
  );

  const onLogPast = useCallback(() => {
    if (totalCapGate.isOverLimit) {
      totalCapGate.onLocked();
      return;
    }
    router.push("/(app)/session?retroactive=true" as never);
  }, [totalCapGate]);

  const confirmDelete = useCallback(
    (workout: Workout) => {
      Alert.alert(
        "Delete Workout",
        `Are you sure you want to delete "${workout.name}"? This action cannot be undone.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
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
    [storage, userId, rereadCache, markWorkoutsChanged],
  );

  // Owner long-press → Edit / Delete context menu (AC 1.6). The presenter
  // only wires this for rows the current user owns, so we can assume
  // ownership here. Delete opens a destructive confirm before committing.
  const onLongPress = useCallback(
    (workout: Workout) => {
      Alert.alert(workout.name, undefined, [
        {
          text: "Edit",
          onPress: () =>
            router.push(`/(app)/workouts/${workout.id}/edit` as never),
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => confirmDelete(workout),
        },
        { text: "Cancel", style: "cancel" },
      ]);
    },
    [confirmDelete],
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
