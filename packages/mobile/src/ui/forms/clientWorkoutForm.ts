import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import type { UseFormSetError } from "react-hook-form";
import { schemaResolver } from "@/shared/form";
import { MAX_SETS, MAX_SET_REPS } from "@/domain/services/setTargets.service";
import type { DraftExercise } from "@/domain/services/clientWorkoutDraft.service";
import type {
  ClientWorkoutError,
  WorkoutChangeScope,
} from "@/domain/models/clientWorkout";

/**
 * PER-262 (C14b–C14e): a client's workout while their coach changes it, as one
 * react-hook-form: the exercises, who gets the change and the client's other
 * workouts to swap too. The limits are the API contract's.
 */

export type ClientWorkoutValues = {
  exercises: DraftExercise[];
  scope: WorkoutChangeScope;
  /** `fromExerciseId:workoutId`, ticked under the save choices. */
  alsoSwap: string[];
};

export const NOTE_MAX = 2000;
export const EXERCISES_MAX = 100;

const repsRange = () => t("coach:quickEdit.repsRange");
const reps = Type.Integer({
  minimum: 1,
  maximum: MAX_SET_REPS,
  errorMessage: repsRange,
});

export const clientWorkoutSchema = Type.Object({
  exercises: Type.Array(
    Type.Object({
      key: Type.String(),
      exerciseId: Type.String({
        minLength: 1,
        errorMessage: () => t("coach:quickEdit.pickExercise"),
      }),
      name: Type.String(),
      sets: Type.Array(Type.Object({ min: reps, max: reps }), {
        minItems: 1,
        maxItems: MAX_SETS,
        errorMessage: () => t("coach:quickEdit.setsRange"),
      }),
      durationSeconds: Type.Union([Type.Integer(), Type.Null()]),
      restSeconds: Type.Union([Type.Integer({ minimum: 0 }), Type.Null()]),
      note: Type.String({ maxLength: NOTE_MAX }),
    }),
    { minItems: 1, maxItems: EXERCISES_MAX },
  ),
  scope: Type.Union([
    Type.Literal("client"),
    Type.Literal("next"),
    Type.Literal("everyone"),
  ]),
  alsoSwap: Type.Array(Type.String()),
});

export const clientWorkoutResolver =
  schemaResolver<ClientWorkoutValues>(clientWorkoutSchema);

/**
 * A 422 that names an exercise goes on that exercise. False when it names
 * none, so the caller shows its own line.
 */
export function applyWorkoutErrors(
  error: ClientWorkoutError,
  exercises: readonly DraftExercise[],
  setError: UseFormSetError<ClientWorkoutValues>,
): boolean {
  if (error.status !== 422) return false;
  const at =
    error.serverCode === "invalid_reps_range" && error.index !== undefined
      ? [error.index].filter((i) => exercises[i] !== undefined)
      : error.serverCode === "exercise_not_found"
        ? exercises.flatMap((e, i) =>
            error.exerciseIds?.includes(e.exerciseId) ? [i] : [],
          )
        : [];
  const message =
    error.serverCode === "exercise_not_found"
      ? t("coach:quickEdit.pickExercise")
      : repsRange();
  for (const i of at)
    setError(`exercises.${i}.exerciseId`, { type: "server", message });
  return at.length > 0;
}
