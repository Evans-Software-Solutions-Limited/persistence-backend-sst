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
 *    change is against the weigh-in before this check-in's weight.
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
): {
  weightKg: number | null;
  sessionsDone: number | null;
  scale: CheckInHighlights["scale"] | null;
} {
  const weight = formWeightAnswer(questions, answers);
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
  return { weightKg: weight?.kg ?? null, sessionsDone, scale };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The weigh-in before this check-in's weight: the latest weigh-ins at or
 * before `now`, skipping the one this weight is (the synced weigh-in, or the
 * latest one coming back as "Filled for you").
 */
async function previousWeightKg(
  db: DbOrTx,
  clientId: string,
  weightKg: number,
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
  const own = kgs.findIndex((kg) => Math.abs(kg - weightKg) < 0.005);
  const prev = own === 0 ? kgs[1] : kgs[0];
  return prev === undefined ? null : prev;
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
    sharing: SharingAreas;
    now: Date;
  },
): Promise<CheckInHighlights | null> {
  const found = answerHighlights(input.questions, input.answers);
  const out: CheckInHighlights = {};
  if (found.weightKg !== null && input.sharing.body) {
    out.weightKg = found.weightKg;
    const prev = await previousWeightKg(
      db,
      input.clientId,
      found.weightKg,
      input.now,
    );
    if (prev !== null) out.weightChangeKg = round1(found.weightKg - prev);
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
