import { Type } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import {
  installFormMessages,
  schemaResolver,
  type ServerFieldMap,
} from "@/lib/form";
import { MAX_REPS, MAX_SETS, type WorkoutValues } from "./workoutBuilder";

/**
 * The workout builder's Save (C12f, S9) on react-hook-form with TypeBox,
 * the same rules and copy as the iPhone builder (`workoutForms.ts`): a name,
 * at least one exercise, 1–20 sets and 1–100 reps a set (the shared
 * `SET_TARGET_LIMITS`). The server keeps the final say.
 */

export const WORKOUT_NAME_REQUIRED = "Workout name is required";
export const WORKOUT_EXERCISES_REQUIRED = "Please add at least one exercise";
export const SETS_OUT_OF_RANGE = `Use 1 to ${MAX_SETS} sets.`;
export const REPS_OUT_OF_RANGE = `Reps must be between 1 and ${MAX_REPS}.`;
export const REP_RANGE_INVERTED =
  "A rep range's first number can't be above its second.";

export const workoutSchema = Type.Object({
  name: Type.String({ minLength: 1, errorMessage: WORKOUT_NAME_REQUIRED }),
  exercises: Type.Array(
    Type.Object({
      sets: Type.Optional(
        Type.Integer({
          minimum: 1,
          maximum: MAX_SETS,
          errorMessage: SETS_OUT_OF_RANGE,
        }),
      ),
      reps: Type.Array(
        Type.Integer({
          minimum: 1,
          maximum: MAX_REPS,
          errorMessage: REPS_OUT_OF_RANGE,
        }),
      ),
      /** True when some set's range runs backwards ("10–8"). */
      inverted: Type.Literal(false, { errorMessage: REP_RANGE_INVERTED }),
    }),
    { minItems: 1, errorMessage: WORKOUT_EXERCISES_REQUIRED },
  ),
});

/**
 * What Save checks: the trimmed name and each exercise's per-set reps —
 * every bottom and top within 1–100, and no top below its bottom.
 */
export function prepareWorkout(v: WorkoutValues) {
  return {
    name: v.name.trim(),
    exercises: v.exercises.map((ex) =>
      ex.reps
        ? {
            sets: ex.reps.length,
            reps: ex.reps.flatMap((r) => [r.min, r.max]),
            inverted: ex.reps.some((r) => r.max < r.min),
          }
        : { reps: [], inverted: false },
    ),
  };
}

export const workoutResolver = schemaResolver<WorkoutValues>(workoutSchema, {
  prepare: prepareWorkout,
});

export interface WorkoutErrors {
  name?: string;
  exercises?: string;
  /** By the exercise's index. */
  byExercise: Record<number, string>;
}

/**
 * The schema's messages for the current values, read while rendering so an
 * inline error clears as soon as it's fixed (Save runs the resolver).
 */
export function workoutErrors(v: WorkoutValues): WorkoutErrors {
  installFormMessages();
  const out: WorkoutErrors = { byExercise: {} };
  for (const e of Value.Errors(workoutSchema, prepareWorkout(v))) {
    const [field, index] = e.path.split("/").filter(Boolean);
    if (field === "name") out.name ??= e.message;
    else if (index === undefined) out.exercises ??= e.message;
    else out.byExercise[Number(index)] ??= e.message;
  }
  return out;
}

/** Elysia's 422 schema check → the builder's fields. */
export const WORKOUT_SERVER_FIELDS: ServerFieldMap<WorkoutValues> = {
  name: { field: "name", message: WORKOUT_NAME_REQUIRED },
  exercises: { field: "exercises.{n}", message: REPS_OUT_OF_RANGE },
};

/** The routes' hand-written 400s, which say it in words. */
export function workoutServerField(
  message: string,
): { field: "name" | "exercises"; message: string } | null {
  if (/name/i.test(message)) {
    return { field: "name", message: WORKOUT_NAME_REQUIRED };
  }
  if (/targetReps|setTargets|exercise/i.test(message)) {
    return { field: "exercises", message: REPS_OUT_OF_RANGE };
  }
  return null;
}
