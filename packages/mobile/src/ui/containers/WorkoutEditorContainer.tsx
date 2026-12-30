import { t as translate } from "@persistence/i18n";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { updateWorkoutCommand } from "@/application/commands/update-workout.command";
import type {
  UpdateWorkoutInput,
  Workout,
  WorkoutExercise,
} from "@/domain/models/workout";
import { showPopUp } from "@/ui/components/foundation";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useLastTimeHints } from "@/ui/hooks/useLastTimeHints";
import {
  setRangesOf,
  toSetTargets,
} from "@/domain/services/setTargets.service";
import {
  workoutSaveErrors,
  workoutSaveResolver,
} from "@/ui/forms/workoutForms";
import { useWorkoutLibrary } from "@/ui/hooks/useWorkoutLibrary";
import { useWorkout } from "@/ui/hooks/useWorkout";
import {
  EMPTY_FORM_STATE,
  sameSetReps,
  useWorkoutForm,
  type WorkoutFormExercise,
  type WorkoutFormState,
} from "@/ui/hooks/useWorkoutForm";
import { WorkoutEditorPresenter } from "@/ui/presenters/WorkoutEditorPresenter";
import { useLoadoutGate } from "@/ui/hooks/useLoadoutGate";
import { AdaptiveSuiteRouteGuard } from "@/ui/components/subscription/AdaptiveSuiteRouteGuard";
import { useLanguage, useT } from "@/ui/hooks/useT";

/**
 * Editor container — async-loads the workout via `useWorkout(id)`,
 * resets the form once on first hydrate, then drives the same form
 * reducer the creator uses. Submit maps the snake_case form state
 * onto the V2 camelCase `UpdateWorkoutInput` and dispatches via
 * `updateWorkoutCommand`. `exercises` is full-replacement per backend PATCH
 * semantics, but is sent ONLY when the plan actually changed — see
 * `toUpdateWorkoutInput` for why a rename must not carry it. The optimistic cache update inside the
 * command propagates the change to the list + popover before the
 * sync queue flushes the PATCH.
 *
 * Spec: specs/04-workout-management/requirements.md STORY-004 ACs
 *       4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7; STORY-006 AC 6.5
 */
export function WorkoutEditorContainer() {
  const t = useT();
  const language = useLanguage();
  const { id: workoutIdParam, ctx } = useLocalSearchParams<{
    id: string;
    ctx?: string;
  }>();
  const workoutId = workoutIdParam ?? null;
  const isCoachContext = ctx === "coach";

  const { storage } = useAdapters();
  const { session } = useAuth();
  const markWorkoutsChanged = useWorkoutLibrary((s) => s.markChanged);
  const userId = session?.userId ?? null;

  const detail = useWorkout(workoutId);
  const loadoutGate = useLoadoutGate();
  // Stable identity — see WorkoutCreatorContainer for the cascade
  // rationale. Without this, every render rebuilds the form handle
  // and every downstream callback.
  const generateId = useCallback(
    () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    [],
  );
  const form = useWorkoutForm(EMPTY_FORM_STATE, generateId);
  // Save is a react-hook-form (PER-139, the PER-147 pattern): the plan in
  // the reducer is its context, checked by the workout save schema.
  const saveForm = useForm<Record<string, never>>({
    resolver: workoutSaveResolver,
    context: form.state,
  });
  const saveErrors = useMemo(() => {
    void language; // the messages are read in the language on screen
    return workoutSaveErrors(form.state);
  }, [form.state, language]);
  // Last time's weights are the signed-in user's own lifts, so they're
  // hidden while a coach builds for a client (`?ctx=coach`, create-and-assign):
  // the phone has no client-scoped source.
  const lastTimeHints = useLastTimeHints(
    form.state.exercises.map((ex) => ex.exercise_id),
    !isCoachContext,
  );
  // The loaded plan starts collapsed ("3 sets · 12, 10, 10"); exercises
  // added while editing start open.
  const [collapsedByDefault, setCollapsedByDefault] = useState<
    ReadonlySet<string>
  >(() => new Set());

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pickerVisible, setPickerVisible] = useState(false);

  // Hydrate the form once when the cached workout first appears. Any
  // subsequent `detail.workout` change (e.g. a background refresh)
  // would clobber in-flight edits, so guard with a ref keyed on
  // `(userId, workoutId)`.
  const hydratedForRef = useRef<string | null>(null);
  // The plan as LOADED, so submit can tell a real plan edit from a rename.
  const hydratedExercisesRef = useRef<WorkoutFormExercise[]>([]);
  useEffect(() => {
    if (!detail.workout || !userId || !workoutId) return;
    const key = `${userId}::${workoutId}`;
    if (hydratedForRef.current === key) return;
    hydratedForRef.current = key;
    const hydrated = toFormState(detail.workout);
    hydratedExercisesRef.current = hydrated.exercises;
    setCollapsedByDefault(new Set(hydrated.exercises.map((ex) => ex.id)));
    form.reset(hydrated);
    // Depend on form.reset directly — `form` itself rebuilds every
    // render but its method refs are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.workout, userId, workoutId, form.reset]);

  const onAddExerciseTap = useCallback(() => setPickerVisible(true), []);
  const onClosePicker = useCallback(() => setPickerVisible(false), []);

  const onAddExercises = useCallback(
    (exercises: any[]) => {
      form.addExercises(exercises);
      setPickerVisible(false);
    },
    // Method refs on `form` are stable; the `form` object rebuilds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form.addExercises],
  );
  const onAddSuperset = useCallback(
    (exercises: any[]) => {
      form.addSuperset(exercises);
      setPickerVisible(false);
    },
    // Same as onAddExercises — method ref is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form.addSuperset],
  );

  const save = useCallback(() => {
    if (!workoutId) return;
    if (!userId) {
      setSubmitError(t("train:workoutErrors.signInToSaveChanges"));
      return;
    }

    setIsSubmitting(true);
    try {
      const input = toUpdateWorkoutInput(
        form.state,
        isCoachContext,
        planChanged(hydratedExercisesRef.current, form.state.exercises),
      );
      const result = updateWorkoutCommand(
        { storage, userId, generateId },
        workoutId,
        input,
      );
      if (!result.ok) {
        const firstFieldMessage =
          Object.values(result.error.fields)[0] ??
          t("train:workoutErrors.saveChangesFailed");
        setSubmitError(firstFieldMessage);
        return;
      }
      markWorkoutsChanged();
      router.back();
    } finally {
      setIsSubmitting(false);
    }
  }, [
    storage,
    userId,
    workoutId,
    generateId,
    isCoachContext,
    form.state,
    markWorkoutsChanged,
    t,
  ]);

  const onSubmit = useCallback(() => {
    if (!workoutId) return;
    setHasAttemptedSubmit(true);
    setSubmitError(null);
    void saveForm.handleSubmit(save)();
  }, [workoutId, saveForm, save]);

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

  const onGoBackFromError = useCallback(() => router.back(), []);

  if (
    detail.workout?.variationKind === "loadout" &&
    (!loadoutGate.isResolved || !loadoutGate.allowed)
  ) {
    return (
      <AdaptiveSuiteRouteGuard
        allowed={loadoutGate.allowed}
        isResolved={loadoutGate.isResolved}
        fallback={
          detail.workout.parentWorkoutId
            ? (`/(app)/workouts/${detail.workout.parentWorkoutId}` as never)
            : "/(app)/(tabs)/train"
        }
      >
        <></>
      </AdaptiveSuiteRouteGuard>
    );
  }

  return (
    <WorkoutEditorPresenter
      formState={form.state}
      isSubmitting={isSubmitting}
      hasAttemptedSubmit={hasAttemptedSubmit}
      submitError={submitError}
      pickerVisible={pickerVisible}
      isLoading={detail.isLoading && detail.workout === null}
      // Only surface the error screen when there's no cached workout
      // to edit — a refresh failure with a populated cache (e.g.
      // airplane mode) should fall through to the form so the user
      // can keep editing offline. STORY-008 AC 8.4.
      loadError={detail.workout === null ? detail.error : null}
      isCoachContext={isCoachContext}
      onSetName={form.setName}
      onSetDescription={form.setDescription}
      onSetVisibility={form.setVisibility}
      onSetShowInOwnerLibrary={form.setShowInOwnerLibrary}
      onAddExerciseTap={onAddExerciseTap}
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
      collapsedByDefault={collapsedByDefault}
      saveErrors={saveErrors}
      onMoveExercise={form.moveExercise}
      onReorderExercise={form.reorderExercise}
      onSubmit={onSubmit}
      onCancel={onCancel}
      onGoBackFromError={onGoBackFromError}
    />
  );
}

function toFormState(workout: Workout): WorkoutFormState {
  return {
    name: workout.name,
    description: workout.description ?? "",
    visibility: workout.visibility,
    showInOwnerLibrary: workout.showInOwnerLibrary,
    exercises: workout.exercises.map(toFormExercise),
  };
}

function toFormExercise(ex: WorkoutExercise): WorkoutFormExercise {
  return {
    id: ex.id,
    exercise_id: ex.exerciseId,
    exercise_name:
      ex.exercise?.name ?? translate("train:workout.exerciseFallback"),
    sort_order: ex.sortOrder,
    target_sets: ex.targetSets ?? 3,
    target_reps_min: ex.targetRepsMin,
    target_reps_max: ex.targetRepsMax,
    rest_seconds: ex.restSeconds ?? 60,
    superset_group: ex.supersetGroup,
    // Per-set reps (PER-139). None = the old range, left exactly as saved.
    set_reps: setRangesOf(ex),
  };
}

/**
 * Did the exercise plan actually change? Compares only the fields the PATCH
 * carries — a re-render or a rename must read as unchanged.
 */
function planChanged(
  before: readonly WorkoutFormExercise[],
  after: readonly WorkoutFormExercise[],
): boolean {
  if (before.length !== after.length) return true;
  return after.some((ex, i) => {
    const prev = before[i];
    return (
      ex.exercise_id !== prev.exercise_id ||
      ex.sort_order !== prev.sort_order ||
      (ex.superset_group ?? null) !== (prev.superset_group ?? null) ||
      ex.target_sets !== prev.target_sets ||
      ex.target_reps_min !== prev.target_reps_min ||
      ex.target_reps_max !== prev.target_reps_max ||
      ex.rest_seconds !== prev.rest_seconds ||
      !sameSetReps(ex.set_reps, prev.set_reps)
    );
  });
}

function toUpdateWorkoutInput(
  state: WorkoutFormState,
  isCoachContext: boolean,
  includeExercises: boolean,
): UpdateWorkoutInput {
  return {
    name: state.name.trim(),
    description:
      state.description.trim().length === 0 ? null : state.description.trim(),
    visibility: state.visibility,
    // Only coaches can flip owner-visibility; athlete edits leave it untouched
    // (undefined => backend PATCH doesn't clobber the flag).
    ...(isCoachContext ? { showInOwnerLibrary: state.showInOwnerLibrary } : {}),
    // `exercises` is sent ONLY when the plan actually changed, and the duration
    // is always omitted so the server re-derives from whatever it receives.
    //
    // Sending the plan unconditionally would make every save — a rename
    // included — re-derive the duration. That matters because the V2 heuristic
    // and the still-live legacy app's (`max(15, 2n + totalSets)`) disagree, so
    // a rename in V2 would rewrite a legacy-authored duration and the next
    // legacy edit would write it back: a value that flips between clients. The
    // backfill migration takes care to leave legacy values alone, and this
    // keeps the edit path honouring the same rule.
    ...(includeExercises
      ? {
          exercises: state.exercises.map((ex) => ({
            exerciseId: ex.exercise_id,
            sortOrder: ex.sort_order,
            supersetGroup: ex.superset_group ?? null,
            targetSets: ex.target_sets,
            targetRepsMin: ex.target_reps_min,
            targetRepsMax: ex.target_reps_max,
            restSeconds: ex.rest_seconds,
            // Per-set reps (PER-139). An exercise still on the old range is
            // sent without `setTargets`, so the server's keep-the-stored-rows
            // rule applies, as for a 1.2.0 phone.
            ...(ex.set_reps ? { setTargets: toSetTargets(ex.set_reps) } : {}),
          })),
        }
      : {}),
  };
}
