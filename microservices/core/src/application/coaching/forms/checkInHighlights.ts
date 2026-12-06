import { and, desc, eq, isNotNull, lte } from "drizzle-orm";
import { bodyMeasurements, coachClientSettings } from "@persistence/db";
import type { DbOrTx } from "../../repositories/personalRecordsRepository";
import type { SharingAreas } from "../../relationships/sharingAreas";
import { formWeightAnswer } from "./formBodySync";
import { SCALE_MAX, type Question } from "./questions";

/**
 * PER-200 (canvas K1a): the facts line on a check-in's Today row, "82.4 kg
 * (+0.4) · 4 of 4 sessions · energy 4/5".
 *
 * The highlights are worked out when the athlete sends a recurring check-in
 * and stored on its `check_in_completed` event payload (`highlights`). Each
 * fact follows its area ("facts follow their area", Brad, 6 Dec):
 *
 *  - `weightKg` and `weightChangeKg` read Weight and body (`body`). The
 *    weight is the question `syncFormWeightToBody` saves (the first typed
 *    one), else a kept "Filled for you" answer. Either way it is the latest
 *    weigh-in, so the change is that weigh-in (as stored, 2 decimals) less
 *    the one before it. Nothing matches on value: the phone rounds a
 *    prefill to 1 decimal (Inspector Brad, #643).
 *  - `sessions` reads Workouts and records (`workouts`): the answer to the
 *    "sessions done" question, against the coach's sessions-per-week target
 *    when the coach tracks training.
 *  - `scale` is a plain check-in answer (a 1–5 scale whose prompt names
 *    energy, mood and so on). The full answers stay visible to the coach, so
 *    it reads no area.
 *
 * An area that is off when the check-in is sent is never stored, and
 * `gateHighlights` drops it again on every read, so switching an area off
 * later hides it from the facts line at once.
 */

export interface CheckInHighlights {
  weightKg?: number;
  /** Only with `weightKg`; absent when there is no earlier weigh-in. */
  weightChangeKg?: number;
  sessions?: { done: number; target: number | null };
  scale?: { label: string; value: number; max: number };
}

/** Scale prompts the facts line can name, in the order they're preferred. */
export const SCALE_LABELS = [
  "energy",
  "mood",
  "stress",
  "motivation",
  "hunger",
  "soreness",
  "recovery",
] as const;

function scaleLabel(prompt: string): string | null {
  const words: string[] = prompt.toLowerCase().match(/[a-z]+/g) ?? [];
  return SCALE_LABELS.find((l) => words.includes(l)) ?? null;
}

/** The answers' own highlights, before any read: weight, sessions, scale. */
export function answerHighlights(
  questions: readonly Question[],
  answers: Record<string, unknown>,
  prefilled: readonly string[] = [],
): {
  weightKg: number | null;
  /** True when the weight is a kept "Filled for you" answer. */
  weightKept: boolean;
  sessionsDone: number | null;
  scale: CheckInHighlights["scale"] | null;
} {
  // The same pick as `syncFormWeightToBody`: kept questions are left out,
  // so the weight shown is the weight saved. Only with no typed weight is a
  // kept one used; it is the latest weigh-in coming back.
  const typed = formWeightAnswer(
    questions.filter((q) => !prefilled.includes(q.id)),
    answers,
  );
  const kept = typed
    ? null
    : formWeightAnswer(
        questions.filter((q) => prefilled.includes(q.id)),
        answers,
      );
  const weight = typed ?? kept;
  let sessionsDone: number | null = null;
  let scale: CheckInHighlights["scale"] | null = null;
  for (const q of questions) {
    if (!Object.hasOwn(answers, q.id)) continue;
    const value = answers[q.id];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    if (
      sessionsDone === null &&
      q.type === "number" &&
      q.prefill === "sessions_done" &&
      Number.isInteger(value) &&
      value >= 0
    ) {
      sessionsDone = value;
    }
    if (scale === null && q.type === "scale") {
      const label = scaleLabel(q.prompt);
      if (label) scale = { label, value, max: SCALE_MAX };
    }
  }
  return {
    weightKg: weight?.kg ?? null,
    weightKept: kept !== null,
    sessionsDone,
    scale,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * How far a kept prefill can sit from the weigh-in it came from: the phone
 * rounds to 1 decimal (0.05 kg, or 0.05 lb ≈ 0.023 kg), with room to spare.
 */
export const PREFILL_ROUNDING_KG = 0.06;

/**
 * How this check-in's weight relates to Body: `synced` (saved by this
 * submit, so it is the latest weigh-in), `kept` (a "Filled for you" answer
 * left unchanged) or `other`.
 */
type WeightSource = "synced" | "kept" | "other";

/**
 * The change this check-in's weight shows. null with nothing to compare.
 *  - synced: the latest weigh-in (this one) less the one before it.
 *  - kept: the same stored pair, but only while the latest weigh-in is
 *    within rounding of the answer. A newer weigh-in that landed after the
 *    phone filled the form in isn't this weight, so the answer is compared
 *    with it instead (Inspector Brad, #643 round 3).
 *  - other: the answer less the latest weigh-in.
 */
async function weightChangeKg(
  db: DbOrTx,
  clientId: string,
  weightKg: number,
  source: WeightSource,
  now: Date,
): Promise<number | null> {
  const rows = await db
    .select({ kg: bodyMeasurements.weightKg })
    .from(bodyMeasurements)
    .where(
      and(
        eq(bodyMeasurements.userId, clientId),
        isNotNull(bodyMeasurements.weightKg),
        lte(bodyMeasurements.measuredAt, now),
      ),
    )
    .orderBy(desc(bodyMeasurements.measuredAt))
    .limit(2);
  const kgs = rows.map((r) => Number(r.kg));
  const isLatest =
    source === "synced" ||
    (source === "kept" &&
      kgs[0] !== undefined &&
      Math.abs(kgs[0] - weightKg) <= PREFILL_ROUNDING_KG);
  const [base, prev] = isLatest ? [kgs[0], kgs[1]] : [weightKg, kgs[0]];
  return base === undefined || prev === undefined ? null : round1(base - prev);
}

async function sessionsTarget(
  db: DbOrTx,
  relationshipId: string,
): Promise<number | null> {
  const rows = await db
    .select({
      track: coachClientSettings.trackTraining,
      perWeek: coachClientSettings.sessionsPerWeek,
    })
    .from(coachClientSettings)
    .where(eq(coachClientSettings.relationshipId, relationshipId))
    .limit(1);
  const row = rows[0];
  return row?.track && row.perWeek ? row.perWeek : null;
}

/**
 * The highlights to store on a check-in's event, read inside the submit's
 * transaction (after the weight answer is synced to Body). null when there
 * are none.
 */
export async function checkInHighlights(
  db: DbOrTx,
  input: {
    clientId: string;
    relationshipId: string;
    questions: readonly Question[];
    answers: Record<string, unknown>;
    /** Question ids the phone filled in and the athlete kept. */
    prefilled: readonly string[];
    /** True when `syncFormWeightToBody` saved this check-in's weight. */
    weighedIn: boolean;
    sharing: SharingAreas;
    now: Date;
  },
): Promise<CheckInHighlights | null> {
  const found = answerHighlights(
    input.questions,
    input.answers,
    input.prefilled,
  );
  const out: CheckInHighlights = {};
  if (found.weightKg !== null && input.sharing.body) {
    out.weightKg = found.weightKg;
    const change = await weightChangeKg(
      db,
      input.clientId,
      found.weightKg,
      input.weighedIn ? "synced" : found.weightKept ? "kept" : "other",
      input.now,
    );
    if (change !== null) out.weightChangeKg = change;
  }
  if (found.sessionsDone !== null && input.sharing.workouts) {
    out.sessions = {
      done: found.sessionsDone,
      target: await sessionsTarget(db, input.relationshipId),
    };
  }
  if (found.scale) out.scale = found.scale;
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * An event payload with its highlights narrowed to what the client shares
 * now: weight leaves with Weight and body, sessions with Workouts. `sharing`
 * null (no relationship) drops both. Returns the same object when nothing
 * changes.
 */
export function gateHighlights(
  payload: Record<string, unknown>,
  sharing: SharingAreas | null,
): Record<string, unknown> {
  const h = payload.highlights;
  if (!h || typeof h !== "object" || Array.isArray(h)) return payload;
  const body = sharing?.body === true;
  const workouts = sharing?.workouts === true;
  const has = (k: string) => Object.hasOwn(h, k);
  const dropWeight = !body && (has("weightKg") || has("weightChangeKg"));
  const dropSessions = !workouts && has("sessions");
  if (!dropWeight && !dropSessions) return payload;
  const kept: Record<string, unknown> = { ...(h as Record<string, unknown>) };
  if (dropWeight) {
    delete kept.weightKg;
    delete kept.weightChangeKg;
  }
  if (dropSessions) delete kept.sessions;
  const { highlights: _h, ...others } = payload;
  return Object.keys(kept).length > 0
    ? { ...others, highlights: kept }
    : others;
}
