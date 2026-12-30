import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { createWorkoutCommand } from "@/application/commands/create-workout.command";
import type { CreateWorkoutInput } from "@/domain/models/workout";
import { showPopUp } from "@/ui/components/foundation";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useLastTimeHints } from "@/ui/hooks/useLastTimeHints";
import { applyServerErrors, messageAt } from "@/shared/form";
import {
  workoutSaveErrors,
  workoutSaveResolver,
} from "@/ui/forms/workoutForms";
import { useWorkoutLibrary } from "@/ui/hooks/useWorkoutLibrary";
import {
  EMPTY_FORM_STATE,
  useWorkoutForm,
  type WorkoutFormState,
} from "@/ui/hooks/useWorkoutForm";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import { WorkoutCreatorPresenter } from "@/ui/presenters/WorkoutCreatorPresenter";
import { toSetTargets } from "@/domain/services/setTargets.service";
import { useLanguage, useT } from "@/ui/hooks/useT";

/**
 * Creator container — owns form state via `useWorkoutForm`, opens the
 * picker, and submits. Two submit paths:
 *
 *   - Default (athlete + coach-library create): optimistic offline
 *     `createWorkoutCommand` (cache write + sync-queue POST).
 *   - Create-and-assign (coach, `?assignClientId=`): DIRECT online
 *     `api.createWorkout` → `api.assignWorkout` so the ad-hoc assignment can
 *     reference the SERVER workout id (the optimistic command only yields a
 *     local id). On partial failure the created workout is kept and the
 *     assign error surfaced (retry via AssignWorkoutSheet).
 *
 * Coach context (`?ctx=coach`, or any assign flow) renders the Visibility
 * tri-state + the owner-visibility toggle (default OFF → `showInOwnerLibrary`
 * false). Athlete create renders Visibility only (a parity fix — create was
 * previously always private) and sends `showInOwnerLibrary` true.
 *
 * Spec: specs/milestones/WORKOUT-AUTHORING-V2/design.md § 8, § 11;
 *       specs/04-workout-management/requirements.md STORY-002/003
 */
export function WorkoutCreatorContainer() {
  const t = useT();
  const language = useLanguage();
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  // Signal every mounted workout consumer (Home carousel + Train list hold
  // independent snapshots) that the library changed. See useWorkoutLibrary.
  const markWorkoutsChanged = useWorkoutLibrary((s) => s.markChanged);
  const userId = session?.userId ?? null;

  const params = useLocalSearchParams<{
    ctx?: string;
    assignClientId?: string;
    assignClientName?: string;
  }>();
  const assignClientId = params.assignClientId ?? null;
  const isCoachContext = params.ctx === "coach" || assignClientId !== null;

  const generateId = useCallback(
    () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    [],
  );

  // Coach authoring defaults the workout OUT of the coach's personal library.
  const initialFormState = useMemo<WorkoutFormState>(
    () => ({ ...EMPTY_FORM_STATE, showInOwnerLibrary: !isCoachContext }),
    [isCoachContext],
  );
  const form = useWorkoutForm(initialFormState, generateId);
  // Save is a react-hook-form (PER-139, the PER-147 pattern): the plan in
  // the reducer is its context, checked by the workout save schema.
  const saveForm = useForm<Record<string, never>>({
    resolver: workoutSaveResolver,
    context: form.state,
  });
  // Last time's weights are the signed-in user's own lifts, so they're
  // hidden while a coach builds for a client (`?ctx=coach`, create-and-assign):
  // the phone has no client-scoped source.
  const lastTimeHints = useLastTimeHints(
    form.state.exercises.map((ex) => ex.exercise_id),
    !isCoachContext,
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pickerVisible, setPickerVisible] = useState(false);
  // Synchronous re-entry guard for the async create-and-assign path: the Save
  // button's `disabled` only applies after a re-render, so a sub-frame double
  // tap could otherwise fire two create+assign round-trips.
  const submitInFlightRef = useRef(false);
  const leaveAfterSave = useLeaveAfterSave();

  const onAddExercise = useCallback(() => setPickerVisible(true), []);
  const onClosePicker = useCallback(() => setPickerVisible(false), []);

  const onAddExercises = useCallback(
    (exercises: any[]) => {
      form.addExercises(exercises);
      setPickerVisible(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form.addExercises],
  );
  const onAddSuperset = useCallback(
    (exercises: any[]) => {
      form.addSuperset(exercises);
      setPickerVisible(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form.addSuperset],
  );

  const save = useCallback(() => {
    if (!userId) {
      setSubmitError(t("train:workoutErrors.signInToSave"));
      return;
    }

    const input = toCreateWorkoutInput(form.state);

    // Coach create-and-assign — direct online so we get the server workout id.
    if (assignClientId) {
      if (submitInFlightRef.current) return;
      submitInFlightRef.current = true;
      setIsSubmitting(true);
      void (async () => {
        try {
          const created = await api.createWorkout(input);
          if (!created.ok) {
            // The server has the final say: a name it refuses goes on the
            // name field; anything else shows the banner as before.
            if (
              !applyServerErrors(created.error, saveForm.setError, {
                name: { field: "name" as never },
              })
            ) {
              setSubmitError(
                created.error.message ?? t("train:workoutErrors.createFailed"),
              );
            }
            return;
          }
          // This path is online-only and writes NOTHING to the local cache, so
          // the coach's own library had no way to learn about the workout until
          // its next successful network GET. Cache the server row (it already
          // carries a real id) and signal the library, so it appears the moment
          // the coach lands back on the list.
          //
          // Both writes are needed. The detail row warms `useWorkout(id)`, but
          // `CoachWorkoutLibraryContainer` reads `cached_coach_workout_library`
          // and `getWorkoutsQuery` reads the `cached_workouts` slices — so
          // caching detail alone left `markWorkoutsChanged()` re-reading a slice
          // nobody had written, and the workout still waited on the network GET
          // that this write exists to pre-empt.
          storage.cacheWorkoutDetail(userId, created.value);
          storage.cacheCoachWorkoutLibrary(userId, [
            created.value,
            ...(storage.getCachedCoachWorkoutLibrary(userId) ?? []).filter(
              (w) => w.id !== created.value.id,
            ),
          ]);
          markWorkoutsChanged();
          const assigned = await api.assignWorkout(assignClientId, {
            workoutId: created.value.id,
          });
          if (!assigned.ok) {
            // Workout was created — keep it; surface the assign failure so the
            // coach can retry from the assign sheet rather than losing work.
            showPopUp(
              t("train:workoutErrors.assignFailedTitle"),
              t("train:workoutErrors.assignFailedBody"),
            );
            leaveAfterSave(() => router.back());
            return;
          }
          leaveAfterSave(() => router.back());
        } finally {
          submitInFlightRef.current = false;
          setIsSubmitting(false);
        }
      })();
      return;
    }

    // Default optimistic offline create.
    setIsSubmitting(true);
    try {
      const result = createWorkoutCommand(
        { storage, userId, generateId },
        input,
      );
      if (!result.ok) {
        const firstFieldMessage =
          Object.values(result.error.fields)[0] ??
          t("train:workoutErrors.saveFailed");
        setSubmitError(firstFieldMessage);
        return;
      }
      markWorkoutsChanged();
      router.back();
    } finally {
      setIsSubmitting(false);
    }
  }, [
    api,
    storage,
    userId,
    generateId,
    assignClientId,
    form.state,
    markWorkoutsChanged,
    saveForm.setError,
    t,
    leaveAfterSave,
  ]);

  const onSubmit = useCallback(() => {
    setHasAttemptedSubmit(true);
    setSubmitError(null);
    void saveForm.handleSubmit(save)();
  }, [saveForm, save]);

  // The schema's messages for what's on screen now, plus a server refusal.
  const schemaErrors = useMemo(() => {
    void language; // the messages are read in the language on screen
    return workoutSaveErrors(form.state);
  }, [form.state, language]);
  const serverName = messageAt(saveForm.formState.errors, "name");
  const saveErrors =
    serverName && saveForm.formState.errors.name?.type === "server"
      ? { ...schemaErrors, name: schemaErrors.name ?? serverName }
      : schemaErrors;

  const onCancel = useCallback(() => {
    if (!form.isDirty) {
      router.back();
      return;
    }
    showPopUp(
      t("train:workoutForm.discard.title"),
      t("train:workoutForm.discard.body"),
      [
        {
          text: t("train:workoutForm.discard.keep"),
          style: "cancel",
          look: "choice",
        },
        {
          text: t("train:workoutForm.discard.confirm"),
          style: "destructive",
          onPress: () => router.back(),
        },
      ],
    );
  }, [form.isDirty, t]);

  return (
    <WorkoutCreatorPresenter
      formState={form.state}
      isSubmitting={isSubmitting}
      hasAttemptedSubmit={hasAttemptedSubmit}
      submitError={submitError}
      pickerVisible={pickerVisible}
      isCoachContext={isCoachContext}
      onSetName={form.setName}
      onSetDescription={form.setDescription}
      onSetVisibility={form.setVisibility}
      onSetShowInOwnerLibrary={form.setShowInOwnerLibrary}
      onAddExerciseTap={onAddExercise}
      onClosePicker={onClosePicker}
      onAddExercises={onAddExercises}
      onAddSuperset={onAddSuperset}
      onRemoveExercise={form.removeExercise}
      onExerciseConfigChange={form.setExerciseField}
      onSetRange={form.setSetRange}
      onAddSet={form.addSet}
      onRemoveSet={form.removeSet}
      onSameRepsForAll={form.sameRepsForAll}
      lastTimeHints={lastTimeHints}
      saveErrors={saveErrors}
      onMoveExercise={form.moveExercise}
      onReorderExercise={form.reorderExercise}
      onSubmit={onSubmit}
      onCancel={onCancel}
    />
  );
}

function toCreateWorkoutInput(state: WorkoutFormState): CreateWorkoutInput {
  return {
    name: state.name.trim(),
    description:
      state.description.trim().length === 0 ? null : state.description.trim(),
    visibility: state.visibility,
    // Deliberately omitted — the server derives it from the exercise plan.
    // Sending a value here is what pinned every workout to "30 min".
    showInOwnerLibrary: state.showInOwnerLibrary,
    exercises: state.exercises.map((ex) => ({
      exerciseId: ex.exercise_id,
      sortOrder: ex.sort_order,
      supersetGroup: ex.superset_group ?? null,
      targetSets: ex.target_sets,
      targetRepsMin: ex.target_reps_min,
      targetRepsMax: ex.target_reps_max,
      restSeconds: ex.rest_seconds,
      // Per-set reps (PER-139); the old columns above are derived from them.
      ...(ex.set_reps ? { setTargets: toSetTargets(ex.set_reps) } : {}),
    })),
  };
}
