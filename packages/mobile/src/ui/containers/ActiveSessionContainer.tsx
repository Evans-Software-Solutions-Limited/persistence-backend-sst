import { showPopUp } from "@/ui/components/foundation";
import { useDiscardWorkout } from "@/ui/hooks/useDiscardWorkout";
import { useTogetherEndNavigation } from "@/ui/hooks/useTogetherEndNavigation";
import { discardTogetherSession } from "@/application/commands/session/discard-together-session.command";
import { useTogetherGate } from "@/ui/hooks/useTogetherGate";
/**
 * ActiveSessionContainer — owns session state + mutations for the
 * `/(app)/session` modal screen. (M3, Stories 002 + 004 + 005 + 009.)
 *
 * On mount:
 *   - If `?sessionId=` is present, resume from SQLite (no work — the
 *     screen renders whatever's cached).
 *   - If `?workoutId=` is present and no active session exists, kick
 *     off `StartSessionCommand({ workout })`. If `getWorkout(id)` is
 *     still loading the screen waits with a spinner.
 *   - If neither is present, kick off `StartSessionCommand({})` for
 *     a Quick Start session.
 *
 * Mutations wrap their corresponding command and call `rereadCache`
 * (NOT `refresh` — sets only flush on session complete; M2 learning #4).
 * `useFocusEffect(rereadCache)` picks up substitution / add-exercise
 * mutations made inside the picker modal (M2 learning #5).
 *
 * Spec: specs/05-active-session/requirements.md STORY-001..005, 009
 *       specs/milestones/M3-active-session/EXECUTION_PLAN.md § 2 Commit 7
 */

import { refreshTogetherOwnPrevious } from "@/adapters/together/ownPrevious";
import { randomUUID } from "expo-crypto";
import {
  adoptSharedPlan,
  sharedExerciseName,
} from "@/adapters/together/adoptSharedPlan";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  addSupersetSetCommand,
  cancelSessionCommand,
  logSetCommand,
  removeExerciseCommand,
  reorderSessionExercisesCommand,
  removeSupersetSetCommand,
  setExerciseNotesCommand,
  startSessionCommand,
} from "@/application/commands/session";
import { ExerciseNotesPopover } from "@/ui/components/session/ExerciseNotesPopover";
import { renumberSets } from "@/domain/services/sessionService";
import type { Exercise } from "@/domain/models/exercise";
import type { ExerciseSet } from "@/domain/models/session";
import { OnePhoneLoggingContainer } from "@/ui/containers/onePhone/OnePhoneLoggingContainer";
import { useOnePhoneLive } from "@/ui/hooks/useOnePhoneSession";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { TogetherLobbyContainer } from "@/ui/containers/TogetherLobbyContainer";
import { TogetherFinishChoicePresenter } from "@/ui/presenters/TogetherFinishChoicePresenter";
import { ActiveSessionPresenter } from "@/ui/presenters/ActiveSessionPresenter";
import { EndConfirmDialogPresenter } from "@/ui/presenters/EndConfirmDialogPresenter";
import {
  activeWorkoutElapsedSeconds,
  formatWorkoutElapsed,
  pointerFromSession,
  useActiveWorkout,
} from "@/state/active-workout";
import { useActiveSession } from "@/ui/hooks/useActiveSession";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCacheRevision } from "@/ui/hooks/useCacheRevision";
import { RECENT_SETS_TABLES } from "@/adapters/storage/tables";
import { ownPerson } from "@/ui/hooks/useOwnPerson";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useRestTimer } from "@/ui/hooks/useRestTimer";
import { useWorkout } from "@/ui/hooks/useWorkout";
import { AddExercisePopover } from "@/ui/components/workouts/AddExercisePopover";
import { AddExerciseToSupersetPopover } from "@/ui/components/workouts/AddExerciseToSupersetPopover";
import { SwapExercisePopover } from "@/ui/components/workouts/SwapExercisePopover";
import {
  applyPickerSelection,
  resolvePickerExercise,
  resolveSubstituteSourceRef,
  type ActiveSessionPickerMode,
  type PickerExerciseRow,
} from "@/ui/containers/active-session-picker";
import { buildTemplateMap } from "@/ui/containers/active-session-template";
import { useLoadoutGate } from "@/ui/hooks/useLoadoutGate";
import { AdaptiveSuiteRouteGuard } from "@/ui/components/subscription/AdaptiveSuiteRouteGuard";
import { isIsoDateString } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import {
  captureTogetherFinishFailure,
  captureTogetherFinishStop,
} from "@/lib/sentry";
import { format, isAfter, isValid, parse, set } from "date-fns";

// Default rest seconds when the workout template doesn't carry one.
// FRONTEND_BRIEF "Out of scope" notes M6 ships the configurator; M3
// just consumes a sensible default here.
const DEFAULT_REST_SECONDS = 90;

export function retrospectiveCompletedAtForDay(
  day: string,
  now = new Date(),
): string | null {
  if (!isIsoDateString(day) || day > format(now, "yyyy-MM-dd")) return null;
  const completed = set(parse(day, "yyyy-MM-dd", now), {
    hours: 12,
    minutes: 0,
    seconds: 0,
    milliseconds: 0,
  });
  if (!isValid(completed)) return null;
  // A same-day retrospective workout selected before local noon should
  // complete now, rather than being rejected as a future instant.
  if (isAfter(completed, now)) return now.toISOString();
  return completed.toISOString();
}

export function ActiveSessionContainer() {
  const t = useT();
  const togetherGate = useTogetherGate();
  const { storage, api, auth, netInfo, togetherLobby, togetherCloud } =
    useAdapters();
  const params = useLocalSearchParams<{
    workoutId?: string;
    sessionId?: string;
    // M18 coach Start-live — present only when a coach opens a client's session
    // from the Client Detail "Upcoming sessions" card. Seeds the trainer banner
    // + on-behalf record routing (carried on the useActiveWorkout pointer).
    clientId?: string;
    clientName?: string;
    clientInitials?: string;
    retroactive?: string;
    togetherAudience?: string;
    togetherConnection?: string;
    togetherAccountId?: string;
  }>();
  const requestedWorkoutId = params.workoutId ?? null;

  const { session, userId, authLoading, rereadCache } = useActiveSession();
  useTogetherEndNavigation(userId, storage, togetherLobby, togetherCloud);
  const historyKey = session
    ? `${session.id}:${session.startedAt}:${session.exercises
        .filter((e) => !e.skipped)
        .map((e) => e.exerciseId)
        .join(",")}`
    : undefined;
  const historyOwner = useRef({ userId, sessionId: historyKey });
  historyOwner.current = { userId, sessionId: historyKey };
  useEffect(
    () => () => {
      historyOwner.current = { userId: null, sessionId: undefined };
    },
    [],
  );
  const profile = useProfilePage().payload?.profile;
  const weightUnit = profile?.weightUnit ?? "kg";
  const preferredUnits = weightUnit === "lb" ? "imperial" : "metric";

  // Coach on-behalf context for the trainer banner (STORY-004). Sourced from
  // the UI-state slice; undefined until M8 (`10-trainer-features`) seeds it via
  // the on-behalf start flow → no banner for athletes today.
  const withClient = useActiveWorkout((s) => s.active?.withClient);
  const pointerRetroactive = useActiveWorkout((s) => s.active?.retroactive);
  const retroactive =
    pointerRetroactive === true || params.retroactive === "true";

  useEffect(() => {
    // A new route begins with null auth while the local session loads. That
    // temporary state must not erase the deliberate detail-page host request.
    if (
      !authLoading &&
      params.togetherAudience &&
      (params.togetherAccountId !== userId ||
        withClient ||
        retroactive ||
        params.clientId ||
        (togetherGate.state !== "pending" && !togetherGate.allowed))
    ) {
      router.setParams({
        togetherAudience: undefined,
        togetherConnection: undefined,
        togetherAccountId: undefined,
      });
    }
  }, [
    togetherGate.state,
    togetherGate.allowed,
    authLoading,
    params.togetherAudience,
    params.togetherAccountId,
    params.clientId,
    userId,
    withClient,
    retroactive,
  ]);

  // Stable id factory — empty deps, M2 learning #7.
  const generateId = useCallback(
    () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    [],
  );

  // Drain SQLite mutations on focus so picker-modal substitutions /
  // adds surface immediately (M2 learning #5).
  useFocusEffect(
    useCallback(() => {
      rereadCache();
    }, [rereadCache]),
  );

  // Workout-from-template loader. Resolution order:
  //   1. `session.workoutId` once the session is staged — keeps the
  //      template loaded for the lifetime of the session so per-set
  //      lookups (rest seconds, etc.) stay sourced from the template.
  //   2. `requestedWorkoutId` from the route param pre-start (the
  //      session hasn't been seeded yet). Once the start flow runs
  //      and the session lands, (1) takes over.
  //   3. `null` for Quick Start / unparented Quick Start sessions —
  //      no template, no rest-seconds source, callers fall back to
  //      DEFAULT_REST_SECONDS.
  // A previous version flipped workoutId → null as soon as `session`
  // was truthy, which silently emptied `detail.workout` and made
  // every per-exercise restSeconds lookup fall through to default,
  // ignoring the template value.
  const workoutId = session?.workoutId ?? requestedWorkoutId ?? null;
  const detail = useWorkout(workoutId);
  const loadoutGate = useLoadoutGate();
  const isLoadoutSession =
    session?.templateVariationKind === "loadout" ||
    detail.workout?.variationKind === "loadout";
  const startAttemptedRef = useRef(false);

  useEffect(() => {
    if (!userId) return;
    if (session) {
      startAttemptedRef.current = true;
      return;
    }
    if (startAttemptedRef.current) return;

    if (workoutId) {
      // Wait for the workout payload before starting; we need the
      // exercise list to seed the session.
      if (!detail.workout) return;
      // A retained Loadout template remains paid data even when its parent was
      // deleted. Do not hydrate a new local session from it while entitlement is
      // pending or denied.
      if (
        detail.workout.variationKind === "loadout" &&
        (!loadoutGate.isResolved || !loadoutGate.allowed)
      ) {
        return;
      }
      startAttemptedRef.current = true;
      // Coach Start-live (M18): the on-behalf client context (from the route
      // params) is stamped onto the SESSION so it persists in SQLite — the
      // existence authority — and survives a force-quit → rehydrate. It must
      // NOT live only on the AsyncStorage pointer (Inspector Brad).
      const clientRef = params.clientId
        ? {
            id: params.clientId,
            name: params.clientName ?? "",
            initials: params.clientInitials ?? "",
          }
        : null;
      const result = startSessionCommand(
        { storage, generateId, userId },
        {
          workout: detail.workout,
          withClient: clientRef,
          retrospective: retroactive,
        },
      );
      // Seed the UI pointer for an immediate trainer banner + on-behalf finalize
      // routing. pointerFromSession recovers withClient from the (just-created)
      // session, so this stays in lockstep with what's persisted. The
      // `result.ok` guard is type-narrowing + defensive — the outer
      // `if (session) return` already subsumes the existing-session case.
      if (clientRef && result.ok) {
        useActiveWorkout.getState().start(pointerFromSession(result.value));
      }
      // ACTIVE_SESSION_EXISTS is otherwise handled by the resume prompt
      // (commit 9). For a direct route, we silently fall through — the existing
      // session is already in cache and the next rereadCache picks it up.
      rereadCache();
      return;
    }

    // Quick Start.
    startAttemptedRef.current = true;
    startSessionCommand(
      { storage, generateId, userId },
      { retrospective: retroactive },
    );
    rereadCache();
  }, [
    userId,
    session,
    workoutId,
    detail.workout,
    loadoutGate.isResolved,
    loadoutGate.allowed,
    storage,
    generateId,
    rereadCache,
    params.clientId,
    params.clientName,
    params.clientInitials,
    retroactive,
  ]);

  const updateSessionMetadata = useCallback(
    (
      patch: Partial<
        Pick<
          import("@/domain/models/session").WorkoutSession,
          | "activityEnvironment"
          | "locationName"
          | "retrospectiveCompletedAt"
          | "retrospectiveDurationSeconds"
        >
      >,
    ) => {
      if (!session || !userId) return;
      try {
        const fresh = storage.getActiveSession(userId);
        if (!fresh || fresh.id !== session.id || fresh.userId !== userId)
          throw new Error("workout-changed");
        // Rebase only the explicitly edited metadata, never the render's sets.
        storage.cacheActiveSession(userId, { ...fresh, ...patch });
        rereadCache();
      } catch {
        showPopUp(
          t("train:session.alert.changeTitle"),
          t("train:session.alert.changeBody"),
        );
        rereadCache();
      }
    },
    [rereadCache, session, storage, userId, t],
  );

  const onRetrospectiveDateChange = useCallback(
    (day: string) => {
      const completedAt = retrospectiveCompletedAtForDay(day);
      if (!completedAt) return;
      updateSessionMetadata({
        retrospectiveCompletedAt: completedAt,
      });
    },
    [updateSessionMetadata],
  );

  // Rest timer is owned at the container level so the screen surface
  // can render the overlay regardless of which exercise card the user
  // is on. `userId` is guarded — useRestTimer can't run without one.
  const restTimer = useRestTimer({ userId: userId ?? "anonymous" });

  // Cross-session "Previous" hint per (sessionExerciseId, setNumber),
  // sourced from the local recent-sets cache (1A.4). Mirrors legacy
  // `user_history.recent_sets`. Empty map for exercises the user has
  // never logged before — SetLogger renders an em-dash in that case.
  //
  // `recentSetsRevision` folds the change bus into the deps: on a fresh
  // install the server backfill (`hydrateRecentSetsCommand`) upserts
  // `recent_sets` asynchronously, AFTER this screen has mounted and read an
  // empty cache. Subscribing here re-runs the read when that write lands, so
  // the PREV hints appear without needing a screen re-focus. Without it the
  // whole first post-install workout showed blank hints even though the
  // history was safe on the server (the original "restore Previous hints" fix
  // regressed exactly here).
  const recentSetsRevision = useCacheRevision(RECENT_SETS_TABLES);
  const previousSetsByExercise = useMemo(() => {
    const map: Record<
      string,
      Record<number, { weightKg: number; reps: number }>
    > = {};
    if (!session || !userId) return map;
    const exerciseIds = session.exercises.map((ex) => ex.exerciseId);
    if (exerciseIds.length === 0) return map;
    const recent = storage.getRecentSetsByExercise(userId, exerciseIds);
    for (const ex of session.exercises) {
      map[ex.id] = recent[ex.exerciseId] ?? {};
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recentSetsRevision is the cache-invalidation key for getRecentSetsByExercise, not a value read inside.
  }, [session, userId, storage, recentSetsRevision]);

  // Per-exercise template metadata threaded from the workout template.
  // Drives the legacy "{N} sets × {min}-{max} reps" caption + thumbnail
  // + START NS REST button label. Quick-Start sessions land outside the
  // map and the presenter falls back to a default rest seconds.
  const onePhone = useOnePhoneLive(userId ?? null, session?.id);
  const templateByExercise = useMemo(() => {
    const categoryByExerciseId = new Map(
      storage
        .getCachedExercises()
        .map((exercise) => [exercise.id, exercise.category] as const),
    );
    return buildTemplateMap({
      sessionExercises: session?.exercises ?? [],
      workout: detail.workout,
      defaultRestSeconds: DEFAULT_REST_SECONDS,
      categoryByExerciseId,
    });
  }, [session, detail.workout, storage]);

  const onStartRest = useCallback(
    (sessionExerciseId: string) => {
      if (!session) return;
      const exercise = session.exercises.find(
        (ex) => ex.id === sessionExerciseId,
      );
      if (!exercise) return;
      const template = templateByExercise[sessionExerciseId];
      const restSeconds = template?.restSeconds ?? DEFAULT_REST_SECONDS;
      const fresh = userId ? storage.getActiveSession(userId) : null;
      if (fresh?.together && userId) {
        try {
          storage.cacheActiveSession(userId, {
            ...fresh,
            restEndsAt: new Date(Date.now() + restSeconds * 1000).toISOString(),
          });
          rereadCache();
        } catch {
          showPopUp(
            t("train:session.alert.restTitle"),
            t("train:session.alert.restBody"),
          );
          return;
        }
      }
      restTimer.start(restSeconds, exercise.exerciseName);
    },
    [session, templateByExercise, restTimer, userId, storage, rereadCache, t],
  );

  // -- Mutation wiring --------------------------------------------------

  const onLogSet = useCallback(
    (sessionExerciseId: string) => {
      if (!userId) return;
      logSetCommand({ storage, generateId, userId }, { sessionExerciseId });
      // Match the update / remove paths below: any active-session
      // mutation invalidates the dashboard so the workouts-this-month
      // tile + recent-activity update immediately on the next focus.
      // Without this, logging a set didn't flip the dashboard cache
      // and Home would show pre-session counts until the next manual
      // refresh.
      storage.invalidateDashboard(userId);
      rereadCache();
    },
    [userId, storage, generateId, rereadCache],
  );

  const onLogSupersetSet = useCallback(
    (sessionExerciseIds: readonly string[]) => {
      if (!userId) return;
      addSupersetSetCommand(
        { storage, generateId, userId },
        { sessionExerciseIds },
      );
      storage.invalidateDashboard(userId);
      rereadCache();
    },
    [userId, storage, generateId, rereadCache],
  );

  const onRemoveSupersetSet = useCallback(
    (sessionExerciseIds: readonly string[], setNumber: number) => {
      if (!userId) return;
      removeSupersetSetCommand(
        { storage, userId },
        { sessionExerciseIds, setNumber },
      );
      rereadCache();
    },
    [userId, storage, rereadCache],
  );

  const onUpdateSet = useCallback(
    (
      sessionExerciseId: string,
      setId: string,
      patch: Partial<Pick<ExerciseSet, "weightKg" | "reps" | "rpe">>,
    ) => {
      if (!userId) return;
      const current = storage.getActiveSession(userId);
      if (!current) return;
      const next = {
        ...current,
        exercises: current.exercises.map((ex) =>
          ex.id === sessionExerciseId
            ? {
                ...ex,
                sets: ex.sets.map((s) =>
                  s.id === setId ? { ...s, ...patch } : s,
                ),
              }
            : ex,
        ),
      };
      storage.cacheActiveSession(userId, next);
      storage.invalidateDashboard(userId);
      rereadCache();
    },
    [userId, storage, rereadCache],
  );

  const onRemoveSet = useCallback(
    (sessionExerciseId: string, setId: string) => {
      if (!userId) return;
      const current = storage.getActiveSession(userId);
      if (!current) return;
      // Filter the removed set out, then renumber the survivors so
      // `setNumber` stays a contiguous 1..n. Without renumbering the
      // next addSetToExercise would emit a duplicate setNumber (e.g.
      // [1,2,3] → remove 2 → [1,3] → add → [1,3,3]) which corrupts
      // the bulk-record flush wire shape.
      const filtered = {
        ...current,
        exercises: current.exercises.map((ex) =>
          ex.id === sessionExerciseId
            ? { ...ex, sets: ex.sets.filter((s) => s.id !== setId) }
            : ex,
        ),
      };
      const next = renumberSets(filtered, sessionExerciseId);
      storage.cacheActiveSession(userId, next);
      storage.invalidateDashboard(userId);
      rereadCache();
    },
    [userId, storage, rereadCache],
  );

  const [pickerMode, setPickerMode] = useState<ActiveSessionPickerMode>(null);

  // The notes popover serves two flavours:
  //   - { kind: "exercise" } — single exercise's notes (legacy
  //     "Exercise Notes" title, writes to that one row).
  //   - { kind: "superset" } — opened from a SET N row inside an
  //     ActiveSupersetRow. Title is "Superset Set N"; the saved note
  //     is written to every peer in the group (legacy parity — per-set
  //     notes are cosmetic, the storage is shared per superset).
  // Lifted to the container so a single ExerciseNotesPopover instance
  // serves both flavours and there's no second popover competing in
  // the modal stack.
  type NotesTarget =
    | { kind: "exercise"; sessionExerciseId: string }
    | {
        kind: "superset";
        sessionExerciseIds: readonly string[];
        setNumber: number;
      };
  const [notesTarget, setNotesTarget] = useState<NotesTarget | null>(null);

  const onSubstitute = useCallback((sessionExerciseId: string) => {
    setPickerMode({
      kind: "substitute",
      oldSessionExerciseId: sessionExerciseId,
    });
  }, []);

  // The row being substituted, which is all the ranked-substitutes endpoint
  // needs (spec-21 T-2.7 — it derives the muscles and five further signals
  // itself, server-side and visibility-scoped). Logic lives in
  // `active-session-picker.ts` so the substitute / no-source / no-cache
  // branches stay unit-testable without rendering.
  const substituteSource = useMemo(
    () =>
      resolveSubstituteSourceRef(pickerMode, session?.exercises ?? [], storage),
    [pickerMode, session, storage],
  );

  const onOpenNotes = useCallback((sessionExerciseId: string) => {
    setNotesTarget({ kind: "exercise", sessionExerciseId });
  }, []);

  const onOpenSupersetNotes = useCallback(
    (sessionExerciseIds: readonly string[], setNumber: number) => {
      setNotesTarget({ kind: "superset", sessionExerciseIds, setNumber });
    },
    [],
  );

  const onCloseNotes = useCallback(() => setNotesTarget(null), []);

  const onSaveNotes = useCallback(
    (notes: string) => {
      if (!userId || !notesTarget) {
        setNotesTarget(null);
        return;
      }
      if (notesTarget.kind === "exercise") {
        setExerciseNotesCommand(
          { storage, userId },
          { sessionExerciseId: notesTarget.sessionExerciseId, notes },
        );
      } else {
        // Superset: write the note to every peer (legacy shares notes
        // across the group; the popover title is just cosmetic).
        for (const id of notesTarget.sessionExerciseIds) {
          setExerciseNotesCommand(
            { storage, userId },
            { sessionExerciseId: id, notes },
          );
        }
      }
      rereadCache();
      setNotesTarget(null);
    },
    [userId, notesTarget, storage, rereadCache],
  );

  const onRemoveExercise = useCallback(
    (sessionExerciseId: string) => {
      if (!userId) return;
      showPopUp(
        t("train:session.alert.removeTitle"),
        t("train:session.alert.removeBody"),
        [
          { text: t("cancel"), style: "cancel" },
          {
            text: t("train:session.alert.remove"),
            style: "destructive",
            onPress: () => {
              removeExerciseCommand({ storage, userId }, { sessionExerciseId });
              rereadCache();
            },
          },
        ],
      );
    },
    [userId, storage, rereadCache, t],
  );

  const onMoveExercise = useCallback(
    (sessionExerciseId: string, direction: -1 | 1) => {
      if (!userId) return;
      reorderSessionExercisesCommand(
        { storage, userId },
        { sessionExerciseId, direction },
      );
      rereadCache();
    },
    [storage, userId, rereadCache],
  );

  const onReorderExercise = useCallback(
    (sessionExerciseId: string, toPosition: number) => {
      if (!userId) return;
      reorderSessionExercisesCommand(
        { storage, userId },
        { sessionExerciseId, toPosition },
      );
      rereadCache();
    },
    [storage, userId, rereadCache],
  );

  const onAddExercise = useCallback(() => {
    setPickerMode({ kind: "add" });
  }, []);

  const onAddExerciseToSuperset = useCallback((supersetGroup: number) => {
    setPickerMode({ kind: "add-to-superset", supersetGroup });
  }, []);

  const onClosePicker = useCallback(() => setPickerMode(null), []);

  // Resolve a legacy picker row → canonical Exercise via the cached
  // exercise library. Logic lives in `active-session-picker.ts` so
  // the cache-miss / cache-hit branches are unit-tested without
  // mounting the AddExercisePopover modal tree.
  const resolveExercise = useCallback(
    (row: PickerExerciseRow): Exercise | null =>
      resolvePickerExercise(storage, api, row),
    [storage, api],
  );

  const onPickerAddExercises = useCallback(
    (rows: PickerExerciseRow[]) => {
      if (!userId) {
        setPickerMode(null);
        return;
      }
      applyPickerSelection({
        rows,
        mode: pickerMode,
        resolveExercise,
        storage,
        generateId,
        userId,
        onAfter: rereadCache,
      });
      setPickerMode(null);
    },
    [userId, pickerMode, resolveExercise, storage, generateId, rereadCache],
  );

  // "Superset" CTA on the multi-select picker — group every picked row
  // under a fresh supersetGroup number rather than treating them as
  // independent plain adds. Routes through `applyPickerSelection` with
  // an explicit `create-superset` mode so the dispatcher reads the
  // session and allocates `max(existing supersetGroups) + 1` atomically
  // with the addExerciseCommand calls that follow. Substitute mode
  // doesn't surface this CTA (the popover's superset button is gated
  // on hasAtLeastTwo selections), so we don't need a guard here.
  const onPickerAddSuperset = useCallback(
    (rows: PickerExerciseRow[]) => {
      if (!userId) {
        setPickerMode(null);
        return;
      }
      applyPickerSelection({
        rows,
        mode: { kind: "create-superset" },
        resolveExercise,
        storage,
        generateId,
        userId,
        onAfter: rereadCache,
      });
      setPickerMode(null);
    },
    [userId, resolveExercise, storage, generateId, rereadCache],
  );

  const onTapExercise = useCallback((exerciseId: string) => {
    // Stacked navigation — exercise detail pushes on top, session
    // sits underneath, back returns here. M2 learning #11.
    router.push(`/(app)/exercises/${exerciseId}` as never);
  }, []);

  const onMinimize = useCallback(() => {
    // Dismiss the session modal (STORY-002 AC 2.4 / STORY-006). The session is
    // NOT cancelled: it stays live in SQLite (the existence authority), the P
    // in the tab bar carries its clock, and Open in the quick actions panel
    // re-pushes this screen with the in-progress sets intact.
    router.dismiss();
  }, []);

  const confirmDiscardWorkout = useDiscardWorkout(userId, session?.id);
  const [finishChoice, setFinishChoice] = useState<{
    userId: string;
    localSessionId: string;
  } | null>(null);
  const canFinishForAll = useCallback(() => {
    if (!userId || !session?.together) return false;
    const fresh = storage.getActiveSession(userId);
    if (fresh?.id !== session.id) return false;
    if (fresh.together?.transport === "cloud") {
      const snapshot = togetherCloud?.getSnapshot().snapshot;
      return (
        snapshot?.sessionId === fresh.together.sessionId &&
        snapshot.state === "active" &&
        snapshot.sharingActive &&
        snapshot.hostId === userId
      );
    }
    const status = togetherLobby?.workout?.status(userId, session.id);
    const lobby = togetherLobby?.getSnapshot();
    return (
      !!status &&
      status.sessionId === fresh.together?.sessionId &&
      (status.sharing === "active" || status.sharing === "reconnecting") &&
      lobby?.role === "host" &&
      lobby.members.some((member) => member.userId === userId && member.host) &&
      !togetherLobby?.shared
        ?.getSnapshot()
        .closures.some(
          (closure) =>
            closure.mode === "finish_all" || closure.userId === userId,
        )
    );
  }, [userId, session, storage, togetherCloud, togetherLobby]);
  const chooseFinish = useCallback(
    (mode: "finish_all" | "save_own") => {
      const choice = finishChoice;
      setFinishChoice(null);
      if (
        !choice ||
        choice.userId !== userId ||
        storage.getActiveSession(choice.userId)?.id !== choice.localSessionId
      ) {
        // Nothing is shown for this, so it is at least reported.
        captureTogetherFinishStop("choice-not-current", {
          mode,
          hadChoice: !!choice,
          sameAccount: !!choice && choice.userId === userId,
          transport: session?.together?.transport ?? "nearby",
          togetherSessionId: session?.together?.sessionId,
        });
        return;
      }
      if (mode === "finish_all" && !canFinishForAll()) {
        captureTogetherFinishStop("finish-all-not-allowed", {
          mode,
          transport: session?.together?.transport ?? "nearby",
          togetherSessionId: session?.together?.sessionId,
        });
        showPopUp(
          t("train:session.alert.changedTitle"),
          t("train:session.alert.changedBody"),
        );
        return;
      }
      router.push({
        pathname: "/(app)/session/rate",
        params: { localSessionId: choice.localSessionId, mode },
      } as never);
    },
    [finishChoice, userId, storage, canFinishForAll, t, session],
  );

  const onFinish = useCallback(() => {
    // Tap Complete → rating screen captures 1-10 difficulty + notes
    // → submit fires completeSessionCommand → replaces with summary.
    // Matches legacy ActiveWorkoutModal flow:
    //   handleCompleteWorkout → setCurrentView('rating')
    //   handleRatingSubmit    → recordWorkout → setCurrentView('summary')
    //
    // Legacy parity gate: `ActiveWorkoutModal.handleCompleteWorkout`
    // (persistence-mobile lines 535-557) refuses to advance to the
    // rating screen if no set has both weight and reps logged. Same
    // "set has data → set is logged" predicate the bulk-record
    // payload uses to filter non-empty sets at finalize time. Without
    // this gate the user can tap Complete on an empty session, Submit
    // on rating, and record a 0-set workout to the server.
    if (!session) return;
    const hasLoggedSet = session.exercises.some((ex) => {
      const category = templateByExercise[ex.id]?.category;
      return ex.sets.some((set) =>
        category === "cardio"
          ? set.durationSeconds != null && set.durationSeconds > 0
          : category === "plyometric"
            ? set.reps != null && set.reps > 0
            : set.weightKg != null && set.reps != null,
      );
    });
    if (!hasLoggedSet) {
      showPopUp(
        t("train:session.alert.noSetTitle"),
        t("train:session.alert.noSetBody"),
        [{ text: t("train:session.alert.ok"), style: "default" }],
      );
      return;
    }
    if (session.together && userId) {
      if (canFinishForAll())
        setFinishChoice({ userId, localSessionId: session.id });
      else
        router.push({
          pathname: "/(app)/session/rate",
          params: { localSessionId: session.id, mode: "save_own" },
        } as never);
      return;
    }
    router.push("/(app)/session/rate" as never);
  }, [session, templateByExercise, userId, canFinishForAll, t]);

  // 05.4: the header "End" pill opens the styled <EndConfirmDialogPresenter>
  // (replacing the legacy system alert). Confirming fires cancelSessionCommand
  // (queues the bulk-record cancellation flush) and dismisses the modal stack.
  const [endConfirmVisible, setEndConfirmVisible] = useState(false);

  const onDiscard = useCallback(() => {
    setEndConfirmVisible(true);
  }, []);

  const onConfirmEnd = useCallback(() => {
    setEndConfirmVisible(false);
    if (!userId) return;
    // Coach Start-live: a discarded client session records (cancelled) on the
    // client's behalf so the write stays scoped to the client + audited.
    const onBehalfClientId =
      useActiveWorkout.getState().active?.withClient?.id ?? null;
    const result = cancelSessionCommand(
      { storage, userId },
      { onBehalfClientId },
    );
    if (!result.ok && result.error.kind === "together_completion_pending") {
      try {
        discardTogetherSession({
          storage,
          userId: userId,
          localSessionId: session!.id,
          workout: togetherLobby?.workout,
          cloud: togetherCloud,
        });
        void togetherLobby
          ?.cancel()
          .catch((error: unknown) =>
            captureTogetherFinishFailure(error, "end-cancel"),
          );
      } catch (error) {
        captureTogetherFinishFailure(error, "end");
        showPopUp(
          t("train:session.alert.closeTitle"),
          t("train:session.alert.closeBody"),
        );
        return;
      }
    }
    // Clear the UI-state slice too (Bug fix, Inspector Brad 🟡) — match the
    // overlay's end path. Without this, slice.active + the AsyncStorage pointer
    // dangle until the next launch's orphan reconciliation; and a stale
    // withClient/retroactive (read at lines 81-82) could leak into a future
    // session once M8 wires start() to populate them.
    void useActiveWorkout.getState().end();
    // Partners' sets logged on this phone go with the workout (PER-254).
    if (session)
      void useOnePhoneSessionStore.getState().drop(userId, session.id);
    router.dismissAll();
  }, [userId, storage, session, togetherLobby, togetherCloud, t]);

  // Existing-exercise ids gate every picker (Add, Add-to-Superset,
  // Swap) — Brad's rule after the in-place swap fix landed: no
  // duplicates anywhere in the active session. The picker disables
  // these rows in the list so the user can't pick them; the
  // duplicate-guard inside `addExerciseToSession` /
  // `substituteExercise` defends the same invariant under cache-
  // reread races.
  // Substituted rows (legacy stale-row carryover from pre-2026-05
  // sessions) are skipped — they no longer represent an active
  // exercise and the user might legitimately want to re-add what
  // they swapped away from.
  const existingExerciseIds = useMemo(() => {
    if (!session) return [];
    return session.exercises
      .filter((ex) => !ex.isSubstituted)
      .map((ex) => ex.exerciseId);
  }, [session]);

  // Loading / error gates --------------------------------------------------

  if (!userId) {
    return null;
  }
  if (isLoadoutSession && (!loadoutGate.isResolved || !loadoutGate.allowed)) {
    return (
      <AdaptiveSuiteRouteGuard
        allowed={loadoutGate.allowed}
        isResolved={loadoutGate.isResolved}
        fallback={
          detail.workout?.parentWorkoutId
            ? (`/(app)/workouts/${detail.workout.parentWorkoutId}` as never)
            : "/(app)/(tabs)/train"
        }
      >
        <></>
      </AdaptiveSuiteRouteGuard>
    );
  }
  if (!session) {
    // Either start command is in-flight (workout payload still loading)
    // or it's a no-op. Render the empty presenter shell rather than a
    // blank screen.
    return null;
  }

  const clearTogetherRest = () => {
    const fresh = userId ? storage.getActiveSession(userId) : null;
    if (fresh?.together && userId) {
      try {
        storage.cacheActiveSession(userId, { ...fresh, restEndsAt: null });
        rereadCache();
      } catch {
        showPopUp(
          t("train:session.alert.restTitle"),
          t("train:session.alert.restStopBody"),
        );
        return false;
      }
    }
    return true;
  };
  const renderPresenter = (
    togetherRow?: ReactNode,
    partnerView?: ReactNode,
  ) => (
    <ActiveSessionPresenter
      togetherRow={togetherRow}
      partnerView={partnerView}
      finishWithPartner={!!onePhone.live}
      sessionName={session.name}
      startedAt={session.startedAt}
      exercises={session.exercises}
      previousSetsByExercise={previousSetsByExercise}
      weightUnit={weightUnit}
      preferredUnits={preferredUnits}
      templateByExercise={templateByExercise}
      restTimer={{
        isActive: restTimer.isActive,
        remainingSeconds: restTimer.remainingSeconds,
        totalSeconds: restTimer.totalSeconds,
        progress: restTimer.progress,
        onSkip: () => {
          if (clearTogetherRest()) restTimer.skip();
        },
        onDismiss: () => {
          if (clearTogetherRest()) restTimer.dismiss();
        },
      }}
      onLogSet={onLogSet}
      onLogSupersetSet={onLogSupersetSet}
      onRemoveSupersetSet={onRemoveSupersetSet}
      onUpdateSet={onUpdateSet}
      onRemoveSet={onRemoveSet}
      onOpenNotes={onOpenNotes}
      onOpenSupersetNotes={onOpenSupersetNotes}
      onSubstitute={onSubstitute}
      onRemoveExercise={onRemoveExercise}
      onMoveExercise={onMoveExercise}
      onReorderExercise={onReorderExercise}
      onTapExercise={onTapExercise}
      onAddExercise={onAddExercise}
      onAddExerciseToSuperset={onAddExerciseToSuperset}
      onStartRest={onStartRest}
      withClient={withClient}
      retroactive={retroactive}
      activityEnvironment={session.activityEnvironment ?? null}
      locationName={session.locationName ?? ""}
      retrospectiveCompletedAt={session.retrospectiveCompletedAt ?? null}
      retrospectiveDurationSeconds={
        session.retrospectiveDurationSeconds ?? 3600
      }
      onActivityEnvironmentChange={(activityEnvironment) =>
        updateSessionMetadata({ activityEnvironment })
      }
      onLocationNameChange={(locationName) =>
        updateSessionMetadata({ locationName })
      }
      onRetrospectiveDateChange={onRetrospectiveDateChange}
      onRetrospectiveDurationChange={(retrospectiveDurationSeconds) =>
        updateSessionMetadata({ retrospectiveDurationSeconds })
      }
      onMinimize={onMinimize}
      onDiscard={onDiscard}
      onFinish={onFinish}
    />
  );

  return (
    <>
      {onePhone.live && userId ? (
        <OnePhoneLoggingContainer
          userId={userId}
          live={onePhone.live}
          session={session}
          targets={templateByExercise}
          weightUnit={weightUnit}
        >
          {renderPresenter}
        </OnePhoneLoggingContainer>
      ) : togetherLobby &&
        !withClient &&
        !retroactive &&
        (togetherGate.allowed || !!session.together) ? (
        <TogetherLobbyContainer
          lobby={togetherLobby}
          weightUnit={weightUnit}
          allowNewSharing={togetherGate.allowed}
          initialHostAudience={
            togetherGate.allowed &&
            !params.clientId &&
            params.togetherAccountId === userId &&
            (params.togetherAudience === "invite-only" ||
              params.togetherAudience === "open" ||
              params.togetherAudience === "friends")
              ? params.togetherAudience
              : undefined
          }
          initialHostConnection={
            params.togetherConnection === "online" ? "online" : "local"
          }
          onConsumeHostIntent={() =>
            router.setParams({
              togetherAudience: undefined,
              togetherConnection: undefined,
              togetherAccountId: undefined,
            })
          }
          cloud={togetherCloud}
          accountId={userId}
          workoutName={session.name}
          displayName={ownPerson(profile).name || undefined}
          avatarUrl={ownPerson(profile).avatarUrl}
          exerciseNames={Object.fromEntries(
            session.exercises.map((e) => [e.exerciseId, e.exerciseName]),
          )}
          localSessionId={session.id}
          getWorkout={() => storage.getActiveSession(userId)}
          onDiscardWorkout={confirmDiscardWorkout}
          onRestorePersonal={(draft) => {
            if (draft.userId !== userId) throw new Error("account-changed");
            storage.cacheActiveSession(userId, draft);
            rereadCache();
          }}
          onAdoptPlan={(plan, mode) => {
            const fresh = storage.getActiveSession(userId);
            if (!fresh || fresh.id !== session.id)
              throw new Error("workout-changed");
            storage.cacheActiveSession(
              userId,
              adoptSharedPlan(fresh, plan, mode, {
                randomUUID,
                exerciseName: (id) =>
                  sharedExerciseName(
                    id,
                    storage.getCachedExercises(),
                    togetherLobby.shared?.getSnapshot().exerciseDefinitions,
                  ),
              }),
            );
            rereadCache();
          }}
          refreshPrevious={(isCurrent) =>
            refreshTogetherOwnPrevious({
              storage,
              api,
              auth,
              netInfo,
              userId,
              exerciseIds: session.exercises
                .filter((e) => !e.skipped)
                .map((e) => e.exerciseId),
              before: session.startedAt,
              isCurrent: () =>
                isCurrent() &&
                historyOwner.current.userId === userId &&
                historyOwner.current.sessionId === historyKey,
            })
          }
          getPrevious={() =>
            (
              storage.getPreviousForTogether?.(
                userId,
                session.exercises
                  .filter((e) => !e.skipped)
                  .map((e) => e.exerciseId),
                session.startedAt,
              ) ?? []
            ).map((row) => ({ ...row, recordedAt: Date.parse(row.recordedAt) }))
          }
        >
          {renderPresenter}
        </TogetherLobbyContainer>
      ) : (
        renderPresenter()
      )}

      {/* Picker routing — three single-purpose popovers, mounted by
          mode so the Modal stack only ever has one active:
            - `substitute` → SwapExercisePopover (single-select +
              "Swap" footer + muscle-filter chrome). Legacy parity
              with persistence-mobile/components/workouts/SwapExercisePopover.
            - `add-to-superset` → AddExerciseToSupersetPopover
              (single-select + "Add" footer, no Create CTA).
            - `add` / `create-superset` → AddExercisePopover (multi-
              select + Add/Superset footer). */}
      <AddExercisePopover
        visible={
          pickerMode != null &&
          pickerMode.kind !== "add-to-superset" &&
          pickerMode.kind !== "substitute"
        }
        onClose={onClosePicker}
        onAddExercises={onPickerAddExercises}
        onAddSuperset={onPickerAddSuperset}
        existingExerciseIds={existingExerciseIds}
      />
      <AddExerciseToSupersetPopover
        visible={pickerMode?.kind === "add-to-superset"}
        onClose={onClosePicker}
        onAddExercise={onPickerAddExercises}
        existingExerciseIds={existingExerciseIds}
      />
      <SwapExercisePopover
        visible={pickerMode?.kind === "substitute"}
        onClose={onClosePicker}
        onSwap={onPickerAddExercises}
        existingExerciseIds={existingExerciseIds}
        forExerciseId={substituteSource?.id ?? null}
        {...(substituteSource?.name
          ? { exerciseName: substituteSource.name }
          : {})}
      />

      <ExerciseNotesPopover
        visible={notesTarget != null}
        exerciseName={
          notesTarget == null
            ? ""
            : notesTarget.kind === "exercise"
              ? (session.exercises.find(
                  (ex) => ex.id === notesTarget.sessionExerciseId,
                )?.exerciseName ?? "")
              : t("train:session.superset.notesTitle", {
                  number: notesTarget.setNumber,
                })
        }
        initialNotes={
          notesTarget == null
            ? ""
            : notesTarget.kind === "exercise"
              ? (session.exercises.find(
                  (ex) => ex.id === notesTarget.sessionExerciseId,
                )?.notes ?? "")
              : (notesTarget.sessionExerciseIds
                  .map(
                    (id) => session.exercises.find((ex) => ex.id === id)?.notes,
                  )
                  .find((n) => n != null && n.trim().length > 0) ?? "")
        }
        onSave={onSaveNotes}
        onCancel={onCloseNotes}
      />

      <TogetherFinishChoicePresenter
        visible={
          !!finishChoice &&
          finishChoice.userId === userId &&
          finishChoice.localSessionId === session.id
        }
        onCancel={() => setFinishChoice(null)}
        onFinishAll={() => chooseFinish("finish_all")}
        onFinishOwn={() => chooseFinish("save_own")}
      />
      {endConfirmVisible && (
        <EndConfirmDialogPresenter
          elapsed={formatWorkoutElapsed(
            activeWorkoutElapsedSeconds(session.startedAt),
          )}
          onKeepGoing={() => setEndConfirmVisible(false)}
          onEnd={onConfirmEnd}
        />
      )}
    </>
  );
}
