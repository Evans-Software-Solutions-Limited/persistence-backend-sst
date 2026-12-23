/**
 * Reps per set (PER-139, design G part 1) — pure helpers shared by the set
 * editor, the workout page and the active workout.
 *
 * A workout exercise either carries `setTargets` (10 / 8 / 8, or per-set
 * ranges 8–10 / 10–12 / 12) or only the old prescription (`targetSets` ×
 * `targetRepsMin`–`targetRepsMax`). Every reader falls back to the old
 * prescription when `setTargets` is missing, so existing workouts look
 * exactly as they did.
 */

import { t } from "@persistence/i18n";
import { SET_TARGET_LIMITS } from "@persistence/form-limits";
import type {
  SetTarget,
  WorkoutExercise,
  WorkoutExerciseInput,
} from "@/domain/models/workout";
import type { RecentSetEntry } from "@/domain/ports/storage.port";
import { plainNumber, weightInUnit, type WeightUnit } from "@/shared/utils";

/** Sets and reps the API accepts (`@persistence/form-limits`). */
export const MAX_SETS = SET_TARGET_LIMITS.maxSets;
export const MAX_SET_REPS = SET_TARGET_LIMITS.maxReps;

/** What a newly added exercise starts with: 3 sets of 10. */
export const DEFAULT_SET_COUNT = 3;
export const DEFAULT_SET_REPS = 10;

/**
 * One set's reps as the editors hold them: `min === max` is an exact number
 * ("10"), otherwise a range ("8–10").
 */
export type SetRepRange = { min: number; max: number };

/** A wire set target as a range (`repsMax` missing = exact reps). */
export function rangeOfTarget(target: SetTarget): SetRepRange {
  const max =
    target.repsMax != null && target.repsMax > target.reps
      ? target.repsMax
      : target.reps;
  return { min: target.reps, max };
}

/**
 * The wire shape for a list of per-set ranges. `repsMax` is ALWAYS sent
 * (equal to `reps` for an exact number): that is how the server tells this
 * build from one before ranges, which sends `{reps}` only.
 */
export function toSetTargets(ranges: readonly SetRepRange[]): SetTarget[] {
  return ranges.map((r) => ({ reps: r.min, repsMax: r.max }));
}

/**
 * A copy for the local cache, in the server's read shape: `repsMax` only
 * when it is above `reps`.
 */
export function cloneSetTargets(targets: readonly SetTarget[]): SetTarget[] {
  return targets.map((t) => {
    const r = rangeOfTarget(t);
    return r.max > r.min ? { reps: r.min, repsMax: r.max } : { reps: r.min };
  });
}

/** The per-set ranges, or null when the exercise only has the old range. */
export function setRangesOf(ex: {
  setTargets?: readonly SetTarget[] | null;
}): SetRepRange[] | null {
  const list = ex.setTargets;
  if (!Array.isArray(list) || list.length === 0) return null;
  return list.map(rangeOfTarget);
}

/** "8–10" / "10" for each set, or null when the exercise has no per-set targets. */
export function setTargetLabels(ex: {
  setTargets?: readonly SetTarget[] | null;
}): string[] | null {
  const ranges = setRangesOf(ex);
  return ranges ? ranges.map((r) => rangeLabel(r.min, r.max)) : null;
}

export type DerivedPrescription = {
  targetSets: number;
  targetRepsMin: number;
  targetRepsMax: number;
};

/**
 * The old columns' values for a list of per-set ranges (count, lowest
 * bottom, highest top) — what the server writes too, so 1.2.0 phones read
 * "3 × 8–12".
 */
export function deriveFromSetRanges(
  ranges: readonly SetRepRange[],
): DerivedPrescription {
  return {
    targetSets: ranges.length,
    targetRepsMin: Math.min(...ranges.map((r) => r.min)),
    targetRepsMax: Math.max(...ranges.map((r) => r.max)),
  };
}

/** Keep a value inside 1…max. */
export function clampReps(reps: number): number {
  return Math.min(MAX_SET_REPS, Math.max(1, Math.round(reps)));
}

/** "3 sets" / "1 set". */
export function setCountLabel(count: number): string {
  return t("train:count.sets", { count });
}

/** "8–12" or "10" — a range as a reps value. */
export function rangeLabel(min: number, max: number): string {
  return min === max ? `${min}` : `${min}–${max}`;
}

/**
 * The collapsed exercise line (canvas C5f): "3 sets · 12, 10, 10", or with
 * ranges "3 sets · 8–10, 10–12, 12". An exercise with only the old range
 * reads "3 sets · 8–12 reps".
 */
export function prescriptionSummary(p: {
  setRanges: readonly SetRepRange[] | null;
  targetSets: number;
  targetRepsMin: number;
  targetRepsMax: number;
}): string {
  if (p.setRanges && p.setRanges.length > 0) {
    return t("train:session.targets.summary", {
      sets: setCountLabel(p.setRanges.length),
      reps: p.setRanges.map((r) => rangeLabel(r.min, r.max)).join(", "),
    });
  }
  return t("train:session.targets.summaryReps", {
    sets: setCountLabel(p.targetSets),
    reps: rangeLabel(p.targetRepsMin, p.targetRepsMax),
  });
}

/**
 * Optimistic mirror of the server's rule for an update whose exercise has no
 * `setTargets` (the field wasn't sent): keep the stored per-set reps when the
 * same exercise sits at the same position and the old columns still equal
 * the values derived from them. `null` drops them; a list replaces them.
 *
 * Returns the per-set targets the cached copy should show, or undefined.
 */
export function setTargetsAfterUpdate(
  input: readonly WorkoutExerciseInput[],
  cached: readonly WorkoutExercise[],
): (SetTarget[] | undefined)[] {
  const queues = new Map<string, SetTarget[][]>();
  for (const ex of cached) {
    if (!ex.setTargets || ex.setTargets.length === 0) continue;
    const key = `${ex.exerciseId}:${ex.sortOrder}`;
    const list = queues.get(key) ?? [];
    list.push(ex.setTargets);
    queues.set(key, list);
  }
  return input.map((ex) => {
    if (ex.setTargets === null) return undefined;
    if (ex.setTargets !== undefined) {
      return ex.setTargets.length > 0
        ? cloneSetTargets(ex.setTargets)
        : undefined;
    }
    const candidate = queues.get(`${ex.exerciseId}:${ex.sortOrder}`)?.shift();
    if (!candidate) return undefined;
    const derived = deriveFromSetRanges(candidate.map(rangeOfTarget));
    return ex.targetSets === derived.targetSets &&
      ex.targetRepsMin === derived.targetRepsMin &&
      ex.targetRepsMax === derived.targetRepsMax
      ? cloneSetTargets(candidate)
      : undefined;
  });
}

/**
 * One session's sets per exercise, for the "Last time" hint. `recent_sets`
 * is upserted per set number and never pruned, so after 5 sets one day and
 * 3 the next, sets 4–5 still hold the older session. Keep only the rows
 * with the newest `recordedAt` for each exercise (rows of one session share
 * its completion time). The active workout's per-row Previous column reads
 * the cache as before and is unaffected.
 */
export function latestSessionSets(
  rows: readonly RecentSetEntry[],
): Record<string, Record<number, { weightKg: number; reps: number }>> {
  const newest = new Map<string, number>();
  for (const row of rows) {
    const at = Date.parse(row.recordedAt);
    if (!Number.isFinite(at)) continue;
    const seen = newest.get(row.exerciseId);
    if (seen === undefined || at > seen) newest.set(row.exerciseId, at);
  }
  const out: Record<
    string,
    Record<number, { weightKg: number; reps: number }>
  > = {};
  for (const row of rows) {
    if (Date.parse(row.recordedAt) !== newest.get(row.exerciseId)) continue;
    (out[row.exerciseId] ??= {})[row.setNumber] = {
      weightKg: row.weightKg,
      reps: row.reps,
    };
  }
  return out;
}

/** Weight shown in the user's unit, without trailing zeros: "92.5 kg". */
function weightText(kg: number, unit: WeightUnit): string {
  const value = weightInUnit(kg, unit);
  return `${plainNumber(Number(value.toFixed(1)))} ${unit}`;
}

/**
 * Last time's weights, as a hint under the exercise in the set editor:
 * "Last time 92.5 kg × 8, 6, 6, 5". A hint only — the prescription never
 * carries a weight. Null when the exercise has never been logged.
 */
export function lastTimeHint(
  recent: Readonly<Record<number, { weightKg: number; reps: number }>>,
  unit: WeightUnit,
): string | null {
  const sets = Object.keys(recent)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b)
    .map((n) => recent[n]!);
  if (sets.length === 0) return null;
  const reps = sets.map((s) => s.reps);
  const weights = sets.map((s) => s.weightKg);
  if (weights.every((w) => w <= 0)) {
    return t("train:session.targets.lastReps", { reps: reps.join(", ") });
  }
  if (weights.every((w) => w === weights[0])) {
    return t("train:session.targets.lastWeight", {
      weight: weightText(weights[0]!, unit),
      reps: reps.join(", "),
    });
  }
  return t("train:session.targets.lastSets", {
    sets: sets
      .map((s) => `${weightText(s.weightKg, unit)} × ${s.reps}`)
      .join(", "),
  });
}
