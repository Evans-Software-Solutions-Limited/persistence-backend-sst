import { and, desc, eq, gte, isNotNull, lte } from "drizzle-orm";
import { bodyMeasurements } from "@persistence/db";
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
 * - An answer equal to what "Filled for you" showed (the latest weigh-in from
 *   the 7 days before the phone opened the form, to 0.1 in the question's
 *   unit) is that weigh-in coming back, so it isn't saved again. The phone
 *   can open the form any time after it was sent, and an offline submit can
 *   arrive days later, so the window runs from 7 days before the request was
 *   sent up to now (Inspector Brad, #590).
 */

const LB_PER_KG = 2.2046226218;
const DAY_MS = 24 * 60 * 60 * 1000;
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

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The form's first answered weight question, as kg, or null. */
export function formWeightAnswer(
  questions: readonly Question[],
  answers: Record<string, unknown>,
): { kg: number; answer: number; unit: WeightUnit } | null {
  for (const q of questions) {
    if (q.type !== "number" || q.prefill !== "weight") continue;
    const answer = answers[q.id];
    if (typeof answer !== "number" || !Number.isFinite(answer)) continue;
    const unit = weightUnitOf(q);
    if (!unit) continue;
    const kg =
      Math.round((unit === "kg" ? answer : answer / LB_PER_KG) * 100) / 100;
    if (kg <= 0 || kg > MAX_WEIGHT_KG) continue;
    return { kg, answer, unit };
  }
  return null;
}

/**
 * Save the form's weight answer to Body, in the caller's transaction.
 * Returns true when a weigh-in was written.
 */
export async function syncFormWeightToBody(
  tx: Tx,
  clientId: string,
  questions: readonly Question[],
  answers: Record<string, unknown>,
  now: Date,
  sentAt: Date,
): Promise<boolean> {
  const weight = formWeightAnswer(questions, answers);
  if (!weight) return false;
  const opened = Math.min(sentAt.getTime(), now.getTime());
  const latest = await tx
    .select({ weightKg: bodyMeasurements.weightKg })
    .from(bodyMeasurements)
    .where(
      and(
        eq(bodyMeasurements.userId, clientId),
        isNotNull(bodyMeasurements.weightKg),
        gte(bodyMeasurements.measuredAt, new Date(opened - 7 * DAY_MS)),
        lte(bodyMeasurements.measuredAt, now),
      ),
    )
    .orderBy(desc(bodyMeasurements.measuredAt))
    .limit(1);
  const prior = latest[0] ? Number(latest[0].weightKg) : null;
  if (prior !== null && Number.isFinite(prior)) {
    const shown = round1(weight.unit === "kg" ? prior : prior * LB_PER_KG);
    if (shown === round1(weight.answer)) return false;
  }
  await new MeasurementRepository().create(
    clientId,
    { weightKg: weight.kg.toFixed(2), measuredAt: now },
    tx,
  );
  return true;
}
