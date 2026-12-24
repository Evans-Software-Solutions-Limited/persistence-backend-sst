import { sameTypedNumber } from "@/shared/utils/typed-number";
import { Type } from "@sinclair/typebox";
import type {
  OnePhoneRatings,
  SentWorkout,
} from "@/domain/ports/onePhone.port";
import type { TogetherRecoveryExecution } from "@/domain/ports/togetherOfflineApi.port";
import { schemaAccepts, schemaResolver } from "@/shared/form";
import {
  exceedsSetWeightMax,
  weightInputToKg,
  weightToInputText,
  type WeightUnit,
} from "@/shared/utils/units";
import { t } from "@persistence/i18n";

/**
 * PER-254 (P6): the workout a partner logged for me, as a form. Every set's
 * reps and weight as typed, in my weight unit, plus my effort. The bounds are
 * the accept route's; the server keeps the final say.
 */
export interface ReviewSet {
  setId: string;
  completed: boolean;
  reps: string;
  weight: string;
}
export interface ReviewValues {
  exercises: { planExerciseId: string; sets: ReviewSet[] }[];
  /** 1 to 10, or null when no effort was given. */
  effort: number | null;
}

export const repsRule = () => t("together:review.rule.reps");
export const weightRule = () => t("together:review.rule.weight");
export const weightMax = () => t("together:review.rule.heavy");

const reps = Type.String({
  pattern: "^\\s*(\\d{1,4}|10000)\\s*$",
  errorMessage: repsRule,
});
const weight = Type.String({
  pattern: "^\\s*(\\d+([.,]\\d*)?|[.,]\\d+)?\\s*$",
  errorMessage: weightRule,
});
const schema = Type.Object({
  exercises: Type.Array(
    Type.Object({
      planExerciseId: Type.String(),
      sets: Type.Array(
        Type.Object({
          setId: Type.String(),
          completed: Type.Boolean(),
          reps,
          weight,
        }),
      ),
    }),
  ),
  effort: Type.Union([Type.Integer({ minimum: 1, maximum: 10 }), Type.Null()]),
});

/** A blank weight is a bodyweight set: 0, as the logging screen saves it. */
const kilograms = (text: string, unit: WeightUnit) =>
  weightInputToKg(text, unit) ?? 0;

function tooHeavy(unit: WeightUnit) {
  return (values: ReviewValues) => {
    const out: Record<string, string> = {};
    values.exercises.forEach((e, i) =>
      e.sets.forEach((s, j) => {
        if (exceedsSetWeightMax(kilograms(s.weight, unit)))
          out[`exercises.${i}.sets.${j}.weight`] = weightMax();
      }),
    );
    return out;
  };
}
export const reviewResolver = (unit: WeightUnit) =>
  schemaResolver<ReviewValues>(schema, { refine: tooHeavy(unit) as never });
export const reviewAccepts = (values: ReviewValues, unit: WeightUnit) =>
  schemaAccepts(schema, values, tooHeavy(unit) as never);

type Content = NonNullable<SentWorkout["workout"]>;

/** The one 1-10 effort: both fields carry it, as the rating screen saves it. */
export const effortOf = (ratings: OnePhoneRatings) =>
  ratings.difficultyRanking ?? ratings.overallRpe;

/** The form as sent: only the sets the partner logged, in plan order. */
export function reviewValues(workout: Content, unit: WeightUnit): ReviewValues {
  const order = new Map(
    workout.plan.exercises.map((e) => [e.planExerciseId, e.order]),
  );
  return {
    exercises: workout.execution.exercises
      .filter((e) => !e.skipped && e.sets.some((s) => s.completed))
      .sort(
        (a, b) =>
          (order.get(a.planExerciseId) ?? 0) -
          (order.get(b.planExerciseId) ?? 0),
      )
      .map((e) => ({
        planExerciseId: e.planExerciseId,
        sets: e.sets
          .filter((s) => s.completed)
          .map((s) => ({
            setId: s.setId,
            completed: true,
            reps: String(s.reps),
            weight: weightToInputText(s.weightKg, unit),
          })),
      })),
    effort: effortOf(workout.ratings),
  };
}

/** The same form with each weight's text passed through `text`. */
export const mapWeights = (
  values: ReviewValues,
  text: (weight: string) => string,
): ReviewValues => ({
  ...values,
  exercises: values.exercises.map((e) => ({
    ...e,
    sets: e.sets.map((s) => ({ ...s, weight: text(s.weight) })),
  })),
});

/**
 * What accept sends: the workout as logged, with only the cells that were
 * retyped changed. An untouched weight keeps its exact kilograms, so showing
 * it in pounds never moves it.
 */
export function reviewedExecution(
  workout: Content,
  values: ReviewValues,
  unit: WeightUnit,
): TogetherRecoveryExecution {
  const typed = new Map(
    values.exercises.flatMap((e) =>
      e.sets.map((s) => [`${e.planExerciseId}:${s.setId}`, s] as const),
    ),
  );
  return {
    exercises: workout.execution.exercises.map((e) => ({
      planExerciseId: e.planExerciseId,
      ...(e.substituteExerciseId === undefined
        ? {}
        : { substituteExerciseId: e.substituteExerciseId }),
      skipped: e.skipped,
      sets: e.sets.map((s) => {
        const cell = typed.get(`${e.planExerciseId}:${s.setId}`);
        if (!cell) return s;
        return {
          ...s,
          reps: Number(cell.reps.trim()),
          weightKg: sameTypedNumber(
            cell.weight,
            weightToInputText(s.weightKg, unit),
          )
            ? s.weightKg
            : Math.round(kilograms(cell.weight, unit) * 100) / 100,
        };
      }),
    })),
  };
}

/** Kilograms lifted over the shown sets, as typed so far. */
export function reviewVolumeKg(values: ReviewValues, unit: WeightUnit): number {
  return values.exercises.reduce(
    (total, e) =>
      total +
      e.sets.reduce((sum, s) => {
        const count = Number(s.reps.trim());
        return Number.isFinite(count)
          ? sum + count * kilograms(s.weight, unit)
          : sum;
      }, 0),
    0,
  );
}
