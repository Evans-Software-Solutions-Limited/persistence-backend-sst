import { MeasurementRepository } from "../../repositories/measurementRepository";
import type { Question } from "./questions";

/**
 * PER-154 (coach C4d "Synced to Body"): a form's weight answer is also saved
 * to the athlete's Body measurements.
 *
 * - A weight question is a number question with `prefill: "weight"`. A number
 *   question that only happens to be about weight isn't synced.
 * - It runs inside `submitResponse`'s transaction, after the response row is
 *   inserted. An `Idempotency-Key` replay returns before that point and any
 *   other resubmit is a 409, so one response makes at most one weigh-in,
 *   however often the phone's offline queue replays it.
 * - The answer is in the question's unit: kg (or no unit) or lb. Any other
 *   unit isn't synced, the same rule the phone's "Filled for you" uses.
 * - An answer the phone filled in and the athlete kept unchanged ("Filled
 *   for you", C4f) is the latest weigh-in coming back, so it isn't saved
 *   again. Only the phone knows that: it lists those question ids in the
 *   submit's `prefilled`. The server used to guess from recent weigh-ins,
 *   but it can't know when the phone opened the form, so a long-open form
 *   could drop a real weigh-in (Inspector Brad, #590). A phone without
 *   "Filled for you" never sends `prefilled`, and every weight it sends is
 *   typed, so it's saved.
 */

const LB_PER_KG = 2.2046226218;
/** `body_measurements.weight_kg` is numeric(5, 2). */
const MAX_WEIGHT_KG = 999.99;

type WeightUnit = "kg" | "lb";
/** The submit transaction, typed as the measurement write path takes it. */
type Tx = NonNullable<Parameters<MeasurementRepository["create"]>[2]>;

export function weightUnitOf(q: Question): WeightUnit | null {
  const unit = (q.unit ?? "").trim().toLowerCase();
  if (["", "kg", "kgs", "kilo", "kilos", "kilograms"].includes(unit)) {
    return "kg";
  }
  if (["lb", "lbs", "pound", "pounds"].includes(unit)) return "lb";
  return null;
}

/** The form's first answered weight question, as kg, or null. */
export function formWeightAnswer(
  questions: readonly Question[],
  answers: Record<string, unknown>,
): { questionId: string; kg: number; answer: number; unit: WeightUnit } | null {
  for (const q of questions) {
    if (q.type !== "number" || q.prefill !== "weight") continue;
    const answer = answers[q.id];
    if (typeof answer !== "number" || !Number.isFinite(answer)) continue;
    const unit = weightUnitOf(q);
    if (!unit) continue;
    const kg =
      Math.round((unit === "kg" ? answer : answer / LB_PER_KG) * 100) / 100;
    if (kg <= 0 || kg > MAX_WEIGHT_KG) continue;
    return { questionId: q.id, kg, answer, unit };
  }
  return null;
}

/**
 * Save the form's first answered weight question that the phone doesn't list
 * as an unchanged "Filled for you" answer (`prefilled`) to Body, in the
 * caller's transaction.
 * Returns true when a weigh-in was written.
 */
export async function syncFormWeightToBody(
  tx: Tx,
  clientId: string,
  questions: readonly Question[],
  answers: Record<string, unknown>,
  prefilled: readonly string[],
  now: Date,
): Promise<boolean> {
  // Kept questions are left out before picking, so a kept first weight
  // question doesn't hide a changed second one (Inspector Brad, #590).
  const weight = formWeightAnswer(
    questions.filter((q) => !prefilled.includes(q.id)),
    answers,
  );
  if (!weight) return false;
  await new MeasurementRepository().create(
    clientId,
    { weightKg: weight.kg.toFixed(2), measuredAt: now },
    tx,
  );
  return true;
}
