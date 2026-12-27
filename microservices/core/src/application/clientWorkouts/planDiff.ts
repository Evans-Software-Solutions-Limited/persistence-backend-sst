import type { PlannedExercise } from "@persistence/db";
import { cloneSetTargets, hasSetTargets } from "../workouts/shared/setTargets";

/** What differs between two versions of a workout (PER-262), pure. */

export type ChangedField =
  | "sets"
  | "reps"
  | "duration"
  | "rest"
  | "notes"
  | "superset";

export type WorkoutChange =
  | {
      kind: "swapped";
      fromExerciseId: string;
      fromName: string;
      toExerciseId: string;
      toName: string;
    }
  | { kind: "added" | "removed"; exerciseId: string; name: string }
  | {
      kind: "edited";
      exerciseId: string;
      name: string;
      fields: ChangedField[];
    }
  | { kind: "reordered" };

/** The part of an exercise a comparison needs. */
export type ComparedExercise = Omit<
  PlannedExercise,
  "sortOrder" | "setTargets"
> & { setTargets?: PlannedExercise["setTargets"] };

/** Each set's target reps, whichever way the exercise stores them. */
function repsKey(e: ComparedExercise): string {
  return JSON.stringify(
    hasSetTargets(e.setTargets)
      ? cloneSetTargets(e.setTargets)
      : [e.targetRepsMin, e.targetRepsMax],
  );
}

/** Superset numbers are only labels: what counts is who shares one. */
function supersetPartners(list: readonly ComparedExercise[]): string[] {
  return list.map((e, i) =>
    e.supersetGroup === null
      ? ""
      : list
          .flatMap((o, j) =>
            j !== i && o.supersetGroup === e.supersetGroup
              ? [o.exerciseId]
              : [],
          )
          .sort()
          .join(","),
  );
}

/**
 * Exercises are matched by id, a repeated one in order. One that left and one
 * that arrived after the same neighbour are a swap.
 */
export function diffPlans(
  before: readonly ComparedExercise[],
  after: readonly ComparedExercise[],
  nameOf: (exerciseId: string) => string,
): WorkoutChange[] {
  const waiting = new Map<string, number[]>();
  before.forEach((e, i) =>
    waiting.set(e.exerciseId, [...(waiting.get(e.exerciseId) ?? []), i]),
  );
  /** For each exercise after, where it was before. */
  const source = after.map(
    (e) => waiting.get(e.exerciseId)?.shift() ?? null,
  ) as (number | null)[];
  const kept = new Set(source.filter((i) => i !== null));

  /** Which kept exercise comes just before, by its place in `before`. */
  const removedAfter = new Map<number, number[]>();
  let neighbour = -1;
  before.forEach((_, i) => {
    if (kept.has(i)) neighbour = i;
    else
      removedAfter.set(neighbour, [...(removedAfter.get(neighbour) ?? []), i]);
  });
  const swapped = new Set<number>();
  neighbour = -1;
  after.forEach((_, j) => {
    const from = source[j]!;
    if (from !== null) {
      neighbour = from;
      return;
    }
    const gone = removedAfter.get(neighbour)?.shift();
    if (gone === undefined) return;
    source[j] = gone;
    swapped.add(j);
  });

  const changes: WorkoutChange[] = [];
  const partnersBefore = supersetPartners(before);
  const partnersAfter = supersetPartners(after);
  // A superset partner that was swapped is still the same superset.
  const renamed = new Map(
    [...swapped].map((j) => [
      before[source[j]!]!.exerciseId,
      after[j]!.exerciseId,
    ]),
  );
  const carried = (partners: string) =>
    partners
      .split(",")
      .map((id) => renamed.get(id) ?? id)
      .sort()
      .join(",");

  after.forEach((e, j) => {
    const from = source[j]!;
    if (from === null) {
      changes.push({
        kind: "added",
        exerciseId: e.exerciseId,
        name: nameOf(e.exerciseId),
      });
      return;
    }
    const was = before[from]!;
    if (swapped.has(j))
      changes.push({
        kind: "swapped",
        fromExerciseId: was.exerciseId,
        fromName: nameOf(was.exerciseId),
        toExerciseId: e.exerciseId,
        toName: nameOf(e.exerciseId),
      });
    const fields: ChangedField[] = [];
    if (was.targetSets !== e.targetSets) fields.push("sets");
    if (repsKey(was) !== repsKey(e)) fields.push("reps");
    if (was.targetDurationSeconds !== e.targetDurationSeconds)
      fields.push("duration");
    if (was.restSeconds !== e.restSeconds) fields.push("rest");
    if ((was.notes?.trim() || null) !== (e.notes?.trim() || null))
      fields.push("notes");
    if (carried(partnersBefore[from]!) !== partnersAfter[j])
      fields.push("superset");
    if (fields.length > 0)
      changes.push({
        kind: "edited",
        exerciseId: e.exerciseId,
        name: nameOf(e.exerciseId),
        fields,
      });
  });

  for (const i of [...removedAfter.values()].flat().sort((a, b) => a - b))
    changes.push({
      kind: "removed",
      exerciseId: before[i]!.exerciseId,
      name: nameOf(before[i]!.exerciseId),
    });

  const order = source.filter((i) => i !== null);
  if (order.some((place, i) => i > 0 && place < order[i - 1]!))
    changes.push({ kind: "reordered" });
  return changes;
}

/** The exercises to do that are new or different, for "Changed by Ellie". */
export function changedExerciseIds(
  changes: readonly WorkoutChange[],
): string[] {
  const ids = changes.flatMap((c) =>
    c.kind === "swapped"
      ? [c.toExerciseId]
      : c.kind === "added" || c.kind === "edited"
        ? [c.exerciseId]
        : [],
  );
  return [...new Set(ids)];
}
