import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getApiBaseUrl } from "@/adapters/api";
import { WORKOUT_TABLES } from "@/adapters/storage";
import { processSyncQueue } from "@/application/commands/sync.command";
import { mergePreservingUnsynced } from "@/application/queries/workouts.query";
import type { Workout } from "@/domain/models/workout";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useCacheRevision } from "@/ui/hooks/useCacheRevision";
import { useExerciseNames } from "@/ui/hooks/useExerciseNames";
import { useT } from "@/ui/hooks/useT";
import { useWorkoutCreateCapGate } from "@/ui/hooks/useWorkoutCreateCapGate";
import { useWorkoutLibrary } from "@/ui/hooks/useWorkoutLibrary";

/**
 * The coach's workout library: every workout they have authored, UNFILTERED
 * (unlike their personal My Workouts, which hides client-authored workouts).
 *
 * Cache-first (S3): a synchronous read from the DEDICATED
 * `cached_coach_workout_library` slot renders immediately (so the library
 * works offline), then every focus refreshes ONLINE + UNFILTERED
 * (`type="mine"`, no `ownerLibraryOnly`) and writes through. The dedicated
 * slot deliberately avoids the shared `useWorkouts`/`cached_workouts` mine
 * cache, which for a trainer holds the owner-visible-filtered set.
 *
 * Shared by the standalone `workouts/library` route
 * (`CoachWorkoutLibraryContainer`) and Library → Workouts on the coach
 * Library tab (PER-215, canvas C5c/C10g).
 *
 * Spec: specs/milestones/WORKOUT-AUTHORING-V2/design.md § 11
 */
export type CoachWorkoutLibrary = {
  readonly workouts: Workout[];
  readonly isLoading: boolean;
  readonly isRefreshing: boolean;
  readonly error: string | null;
  /**
   * A cached library exists on this phone, even an empty one. An empty
   * cache with a failed refresh is "No workouts yet", not "Couldn't load".
   */
  readonly hasCache: boolean;
  readonly onRefresh: () => void;
  readonly onOpen: (workoutId: string) => void;
};

export function useCoachWorkoutLibrary(): CoachWorkoutLibrary {
  const t = useT();
  const { api, auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  // Cache-first: read the dedicated coach-library slot as soon as the session
  // (userId) resolves. `useAuth` seeds userId via an effect, so this lands on
  // the render after mount — matching the `useWorkout` cache pattern.
  const [cacheVersion, setCacheVersion] = useState(0);
  // React to local writes: `createWorkoutCommand` prepends a coach-authored
  // workout to this slice offline, and the focus handler is network-first, so
  // without this the new row waited for a successful GET.
  const storageRevision = useCacheRevision(WORKOUT_TABLES);
  const libraryRevision = useWorkoutLibrary((s) => s.revision);
  const names = useExerciseNames();
  const cached = useMemo(() => {
    void cacheVersion;
    void storageRevision;
    void libraryRevision;
    void names;
    return userId ? storage.getCachedCoachWorkoutLibrary(userId) : null;
  }, [storage, userId, cacheVersion, storageRevision, libraryRevision, names]);

  const [workouts, setWorkouts] = useState<Workout[]>(cached ?? []);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Surface the cached list as soon as it resolves (userId populates / a
  // write-through bumps cacheVersion).
  useEffect(() => {
    if (cached) setWorkouts(cached);
  }, [cached]);

  const inFlightRef = useRef(false);
  const load = useCallback(
    async (isRefresh: boolean) => {
      if (!userId || inFlightRef.current) return;
      inFlightRef.current = true;
      if (isRefresh) setIsRefreshing(true);
      try {
        // Drain the sync queue BEFORE the GET — otherwise a just-created
        // workout's optimistic POST is still queued and this fetch returns
        // the pre-create list, so the new workout appears to vanish until
        // the next focus (mirrors useWorkouts' refresh()).
        try {
          await processSyncQueue(storage, auth, getApiBaseUrl());
        } catch (err) {
          console.error(
            "[CoachWorkoutLibraryContainer] queue flush failed:",
            err,
          );
        }
        const result = await api.getWorkouts({ type: "mine" });
        if (result.ok) {
          // ⚠ Preserve rows the server cannot know about yet — the same guard
          // `refreshWorkouts` applies to `cached_workouts`, and needed here for
          // the same reason: `cacheCoachWorkoutLibrary` REPLACES the whole slice.
          //
          // This slice is where a coach-authored workout (`showInOwnerLibrary:
          // false`) lands when created offline, and it is the ONLY place it
          // lands. The drain above cannot save us: the enqueue already kicked
          // `useSyncWorker`'s flush, so `markMutationInFlight` returns false and
          // this pass skips the create by design (the PR #62 race guard). The GET
          // then returns the pre-create list and the optimistic row is deleted —
          // reappearing on a later focus if the create eventually lands, but gone
          // from the UI *permanently* if it ends `permanently_failed`, blocked or
          // exhausted, while the payload sits unexplained in /sync-failed.
          const merged = mergePreservingUnsynced(
            storage,
            storage.getCachedCoachWorkoutLibrary(userId),
            result.value.workouts,
          );
          storage.cacheCoachWorkoutLibrary(userId, merged);
          setWorkouts(merged);
          setCacheVersion((v) => v + 1);
          setError(null);
        } else {
          // Non-fatal: keep whatever cached list is already on screen.
          // Blank when the error has no words of its own; `t` fills that in below.
          setError(result.error.message);
        }
      } finally {
        inFlightRef.current = false;
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [api, auth, storage, userId],
  );

  // Cache-first refresh: re-read on every focus (also picks up a workout
  // created/edited in the modal stack).
  useFocusEffect(
    useCallback(() => {
      void load(false);
    }, [load]),
  );

  const onOpen = useCallback((workoutId: string) => {
    router.push(`/(app)/workouts/${workoutId}/edit?ctx=coach` as never);
  }, []);
  const onRefresh = useCallback(() => void load(true), [load]);

  return {
    workouts,
    isLoading,
    isRefreshing,
    error: error === "" ? t("somethingWentWrong") : error,
    hasCache: cached !== null,
    onRefresh,
    onOpen,
  };
}

/**
 * "Create workout" in coach context. A coach-authored create counts against
 * the same server-side cap as any other (`assertEntitlement` counts
 * `created_by`, not the screen), so it faces the same gate. Skipping it sent a
 * capped coach into the creator to write a workout the POST would refuse.
 */
export function useCreateCoachWorkout(): () => void {
  const capGate = useWorkoutCreateCapGate();
  return useCallback(() => {
    if (capGate.blockIfAtLimit()) return;
    router.push("/(app)/workouts/create?ctx=coach" as never);
  }, [capGate]);
}
