import { t } from "@persistence/i18n";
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

// Called when a message is shown, so it is in the language in use then.
export const workoutNameRequired = () =>
  t("webCoachTools:workoutBuilder.nameRequired");
export const workoutExercisesRequired = () =>
  t("webCoachTools:workoutBuilder.exercisesRequired");
export const setsOutOfRange = () =>
  t("webCoachTools:workoutBuilder.setsRange", { max: MAX_SETS });
export const repsOutOfRange = () =>
  t("webCoachTools:workoutBuilder.repsRange", { max: MAX_REPS });
export const repRangeInverted = () =>
  t("webCoachTools:workoutBuilder.rangeInverted");

export const workoutLimitMessage = () =>
  t("webCoachTools:workoutBuilder.limit");

export const workoutSchema = Type.Object({
  name: Type.String({ minLength: 1, errorMessage: workoutNameRequired }),
  exercises: Type.Array(
    Type.Object({
      sets: Type.Optional(
        Type.Integer({
          minimum: 1,
          maximum: MAX_SETS,
          errorMessage: setsOutOfRange,
        }),
      ),
      reps: Type.Array(
        Type.Integer({
          minimum: 1,
          maximum: MAX_REPS,
          errorMessage: repsOutOfRange,
        }),
      ),
      /** True when some set's range runs backwards ("10–8"). */
      inverted: Type.Literal(false, { errorMessage: repRangeInverted }),
    }),
    { minItems: 1, errorMessage: workoutExercisesRequired },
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
export const workoutServerFields = (): ServerFieldMap<WorkoutValues> => ({
  name: { field: "name", message: workoutNameRequired() },
  exercises: { field: "exercises.{n}", message: repsOutOfRange() },
});

/** The routes' hand-written 400s, which say it in words. */
export function workoutServerField(
  message: string,
): { field: "name" | "exercises"; message: string } | null {
  if (/name/i.test(message)) {
    return { field: "name", message: workoutNameRequired() };
  }
  if (/targetReps|setTargets|exercise/i.test(message)) {
    return { field: "exercises", message: repsOutOfRange() };
  }
  return null;
}
