import { SET_TARGET_LIMITS } from "@persistence/form-limits";
import { t } from "elysia";

/**
 * Reps per set (PER-111, design G part 1).
 *
 * A workout exercise may carry an ordered list of per-set targets, e.g.
 * 10 / 8 / 8. Set n is `setTargets[n - 1]`. There is no weight: a prescription
 * has none (canvas C5). "Same reps for all" is just equal values.
 *
 * Old readers (1.2.0 bundles) only know `targetSets`, `targetRepsMin` and
 * `targetRepsMax`, so whenever set targets are written those columns hold the
 * DERIVED values: the number of sets and the lowest / highest reps.
 */

// Shared with the mobile set editor (@persistence/form-limits, PER-139).
// Pinned at 20 / 100 in `coaching/__tests__/formLimits.test.ts`.
export const MAX_SET_TARGETS = SET_TARGET_LIMITS.maxSets;
export const MAX_SET_TARGET_REPS = SET_TARGET_LIMITS.maxReps;

/**
 * One set's prescription. `reps` is the exact target, or the bottom of a rep
 * range; `repsMax` is the top of the range ("8–10" = `{reps: 8, repsMax: 10}`).
 *
 * Rep ranges per set (staging audit, Dec 2026): `repsMax` is optional and
 * additive. Builds before it send and read `reps` only, so on the wire and
 * in storage a single value is `{reps}` with no `repsMax`. Output never
 * carries a `repsMax` that equals `reps` (see `cloneSetTargets`).
 *
 * Range-aware clients always SEND `repsMax` (equal to `reps` for a single
 * value): a list with no `repsMax` key at all comes from an older build,
 * which triggers `keepStoredRanges` on update.
 */
export interface SetTarget {
  reps: number;
  repsMax?: number | null;
}

/** The top of a set's range (its reps when it is a single value). */
export function topReps(target: SetTarget): number {
  return target.repsMax != null && target.repsMax > target.reps
    ? target.repsMax
    : target.reps;
}

/**
 * Wire schema for `setTargets` on a workout exercise. Optional; `null` means
 * "no per-set targets" (drops stored rows on update). Absent on update means
 * "not sent" — an old bundle — and triggers the preservation rule.
 * `repsMax` below `reps` is refused by `findInvalidRepRangeIndex`.
 */
export const setTargetsInputSchema = t.Optional(
  t.Union([
    t.Array(
      t.Object({
        reps: t.Integer({ minimum: 1, maximum: MAX_SET_TARGET_REPS }),
        repsMax: t.Optional(
          t.Union([
            t.Integer({ minimum: 1, maximum: MAX_SET_TARGET_REPS }),
            t.Null(),
          ]),
        ),
      }),
      { minItems: 1, maxItems: MAX_SET_TARGETS },
    ),
    t.Null(),
  ]),
);

export interface DerivedTargets {
  targetSets: number;
  targetRepsMin: number;
  targetRepsMax: number;
}

/** The old columns' values for a list of set targets (non-empty). */
export function deriveFromSetTargets(
  setTargets: readonly SetTarget[],
): DerivedTargets {
  return {
    targetSets: setTargets.length,
    targetRepsMin: Math.min(...setTargets.map((s) => s.reps)),
    targetRepsMax: Math.max(...setTargets.map(topReps)),
  };
}

/** True when `setTargets` is a non-empty list (the only shape that writes rows). */
export function hasSetTargets(
  setTargets: readonly SetTarget[] | null | undefined,
): setTargets is readonly SetTarget[] {
  return Array.isArray(setTargets) && setTargets.length > 0;
}

/**
 * Copy, keeping only `reps` and a real range top (never trusts extra keys
 * into storage or JSON). `repsMax` is dropped when it is null or not above
 * `reps`, so a single value is always plain `{reps}`.
 */
export function cloneSetTargets(setTargets: readonly SetTarget[]): SetTarget[] {
  return setTargets.map((s) =>
    s.repsMax != null && s.repsMax > s.reps
      ? { reps: s.reps, repsMax: s.repsMax }
      : { reps: s.reps },
  );
}

/** True when some set's `repsMax` is below its `reps` (refused with 400). */
export function hasInvertedSetRange(
  setTargets: readonly SetTarget[] | null | undefined,
): boolean {
  return (
    Array.isArray(setTargets) &&
    setTargets.some((s) => s.repsMax != null && s.repsMax < s.reps)
  );
}

/** True when the list was sent by a range-aware build (any `repsMax` key). */
export function sentByRangeAwareClient(
  setTargets: readonly SetTarget[],
): boolean {
  return setTargets.some((s) => s.repsMax !== undefined);
}

/**
 * The preservation rule's match test: do these old-column values equal the
 * ones worked out from the stored per-set rows? An old bundle that only
 * renamed the workout sends the derived values back unchanged, so this holds;
 * one that changed the prescription doesn't, and the rows are dropped.
 */
export function matchesDerived(
  values: {
    targetSets: number | null;
    targetRepsMin: number;
    targetRepsMax: number;
  },
  setTargets: readonly SetTarget[],
): boolean {
  const derived = deriveFromSetTargets(setTargets);
  return (
    values.targetSets === derived.targetSets &&
    values.targetRepsMin === derived.targetRepsMin &&
    values.targetRepsMax === derived.targetRepsMax
  );
}

/** A stored row as the preservation rule needs it. */
export interface StoredSetTargetRow {
  exerciseId: string;
  sortOrder: number;
  setTargets: SetTarget[];
}

/**
 * Index stored per-set rows by `exercise_id` + `sort_order` (the design's
 * "same exercise and position"). Queued so a workout that repeats an exercise
 * at one sort order keeps each row's targets in order.
 */
export function indexStoredSetTargets(
  rows: readonly StoredSetTargetRow[],
): Map<string, SetTarget[][]> {
  const byPosition = new Map<string, SetTarget[][]>();
  for (const row of rows) {
    if (row.setTargets.length === 0) continue;
    const key = positionKey(row.exerciseId, row.sortOrder);
    const list = byPosition.get(key) ?? [];
    list.push(row.setTargets);
    byPosition.set(key, list);
  }
  return byPosition;
}

export function positionKey(exerciseId: string, sortOrder: number): string {
  return `${exerciseId}:${sortOrder}`;
}

/**
 * Rep ranges per set, older builds: a build from before ranges re-sends
 * every exercise's per-set list as `{reps}` only. When that list has the
 * same length and the same reps as the stored one at the same position, the
 * user didn't touch it, so the stored ranges are kept. Any change to the
 * reps (or set count) means the older build's values apply as sent.
 *
 * Consumes the matched entry, like `preservedSetTargets`.
 */
export function keepStoredRanges(
  stored: Map<string, SetTarget[][]>,
  incoming: { exerciseId: string; sortOrder: number },
  sent: readonly SetTarget[],
): SetTarget[] {
  const queue = stored.get(
    positionKey(incoming.exerciseId, incoming.sortOrder),
  );
  const candidate = queue?.shift();
  if (
    candidate &&
    candidate.length === sent.length &&
    candidate.every((s, i) => s.reps === sent[i]!.reps)
  ) {
    return cloneSetTargets(candidate);
  }
  return cloneSetTargets(sent);
}

/**
 * Design G's rule for an exercise sent WITHOUT `setTargets` (an old bundle):
 * keep the stored per-set rows when the exercise matches (same exercise and
 * position) and its sets and rep range equal the values derived from those
 * rows. Otherwise the range applies, exactly as today.
 *
 * Consumes the matched entry so a repeated exercise can't reuse it.
 */
export function preservedSetTargets(
  stored: Map<string, SetTarget[][]>,
  incoming: {
    exerciseId: string;
    sortOrder: number;
    targetSets: number | null;
    targetRepsMin: number;
    targetRepsMax: number;
  },
): SetTarget[] | null {
  const queue = stored.get(
    positionKey(incoming.exerciseId, incoming.sortOrder),
  );
  const candidate = queue?.[0];
  if (!queue || !candidate) return null;
  queue.shift();
  return matchesDerived(incoming, candidate)
    ? cloneSetTargets(candidate)
    : null;
}
