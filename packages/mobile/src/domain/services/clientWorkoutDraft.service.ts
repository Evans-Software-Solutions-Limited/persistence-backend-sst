import { t } from "@persistence/i18n";
import type {
  Workout,
  WorkoutExercise,
  WorkoutExerciseInput,
} from "@/domain/models/workout";
import type { ClientWorkoutChange } from "@/domain/models/clientWorkout";
import { restLabel, toExerciseInput } from "./coachQuickEdit.service";
import {
  DEFAULT_SET_COUNT,
  DEFAULT_SET_REPS,
  MAX_SET_REPS,
  MAX_SETS,
  deriveFromSetRanges,
  rangeLabel,
  setRangesOf,
  toSetTargets,
  type SetRepRange,
} from "./setTargets.service";

/**
 * PER-262 (canvas C14b, C14c): the workout a coach is changing, held as one
 * draft until Save. Nothing is sent per exercise; the save sends the whole
 * list. Pure.
 */

/** One exercise as the coach edits it. */
export type DraftExercise = {
  /** The workout row it started as, or `new-<n>` for an added one. */
  key: string;
  exerciseId: string;
  name: string;
  /** Reps per set; a range keeps its spread when stepped. */
  sets: SetRepRange[];
  /** Set for a timed exercise: every set runs this long. */
  durationSeconds: number | null;
  restSeconds: number | null;
  /** The coach's note for the client; empty for none. */
  note: string;
  /** Added exercises joined as a superset; a stored one keeps its own group. */
  supersetGroup?: number | null;
};

export const REST_STEP_SECONDS = 15;
/** The longest rest the stepper reaches. */
export const REST_MAX_SECONDS = 600;
export const DURATION_STEP_SECONDS = 5;
export const DURATION_MAX_SECONDS = 3600;
/** A newly added exercise's rest. */
export const NEW_EXERCISE_REST = 90;

const inOrder = (exercises: readonly WorkoutExercise[]) =>
  [...exercises].sort((a, b) => a.sortOrder - b.sortOrder);

/** The planned reps, set by set, whatever way the workout stores them. */
export function plannedSets(
  we: Pick<
    WorkoutExercise,
    "setTargets" | "targetSets" | "targetRepsMin" | "targetRepsMax"
  >,
): SetRepRange[] {
  const own = setRangesOf(we);
  if (own) return own;
  const count = Math.min(Math.max(we.targetSets ?? 1, 1), MAX_SETS);
  const min = Math.min(Math.max(we.targetRepsMin, 1), MAX_SET_REPS);
  const max = Math.min(Math.max(we.targetRepsMax, min), MAX_SET_REPS);
  return Array.from({ length: count }, () => ({ min, max }));
}

function draftExercise(we: WorkoutExercise): DraftExercise {
  return {
    key: we.id,
    exerciseId: we.exerciseId,
    name: we.exercise?.name ?? t("coach:quickEdit.exercise"),
    sets: plannedSets(we),
    durationSeconds: setRangesOf(we) ? null : we.targetDurationSeconds,
    restSeconds: we.restSeconds,
    note: we.notes ?? "",
  };
}

export function draftOf(workout: Pick<Workout, "exercises">): DraftExercise[] {
  return inOrder(workout.exercises).map(draftExercise);
}

/** An exercise the coach adds: three sets of ten, 1:30 rest. */
export function addedExercise(
  draft: readonly DraftExercise[],
  picked: { id: string; name: string },
  supersetGroup: number | null = null,
): DraftExercise {
  const used = draft
    .map((d) => /^new-(\d+)$/.exec(d.key)?.[1])
    .map((n) => Number(n ?? 0));
  return {
    key: `new-${Math.max(0, ...used) + 1}`,
    exerciseId: picked.id,
    name: picked.name,
    sets: Array.from({ length: DEFAULT_SET_COUNT }, () => ({
      min: DEFAULT_SET_REPS,
      max: DEFAULT_SET_REPS,
    })),
    durationSeconds: null,
    restSeconds: NEW_EXERCISE_REST,
    note: "",
    supersetGroup,
  };
}

/** A group number no exercise in the workout has. */
export function nextSupersetGroup(
  workout: Pick<Workout, "exercises">,
  draft: readonly DraftExercise[],
): number {
  return (
    Math.max(
      0,
      ...workout.exercises.map((we) => we.supersetGroup ?? 0),
      ...draft.map((d) => d.supersetGroup ?? 0),
    ) + 1
  );
}

/**
 * One press of a set's stepper. Both ends of a range move together. A timed
 * exercise has one time for all its sets, so they move together too.
 */
export function stepSet(
  exercise: DraftExercise,
  set: number,
  delta: number,
): DraftExercise {
  const current = exercise.sets[set];
  if (!current) return exercise;
  if (exercise.durationSeconds !== null) {
    const durationSeconds =
      exercise.durationSeconds + delta * DURATION_STEP_SECONDS;
    return durationSeconds < DURATION_STEP_SECONDS ||
      durationSeconds > DURATION_MAX_SECONDS
      ? exercise
      : { ...exercise, durationSeconds };
  }
  const min = current.min + delta;
  const max = current.max + delta;
  if (min < 1 || max > MAX_SET_REPS) return exercise;
  return {
    ...exercise,
    sets: exercise.sets.map((s, i) => (i === set ? { min, max } : s)),
  };
}

/** "Add set" repeats the last set. */
export function addDraftSet(exercise: DraftExercise): DraftExercise {
  const last = exercise.sets[exercise.sets.length - 1];
  if (!last || exercise.sets.length >= MAX_SETS) return exercise;
  return { ...exercise, sets: [...exercise.sets, { ...last }] };
}

/** "Remove set" takes the last one off; an exercise keeps at least one. */
export function removeDraftSet(exercise: DraftExercise): DraftExercise {
  if (exercise.sets.length < 2) return exercise;
  return { ...exercise, sets: exercise.sets.slice(0, -1) };
}

export function stepRest(
  exercise: DraftExercise,
  delta: number,
): DraftExercise {
  const next = (exercise.restSeconds ?? 0) + delta * REST_STEP_SECONDS;
  return {
    ...exercise,
    restSeconds: Math.min(
      Math.max(next, 0),
      // A longer rest set elsewhere still comes down a step at a time.
      Math.max(REST_MAX_SECONDS, exercise.restSeconds ?? 0),
    ),
  };
}

const sameSets = (a: readonly SetRepRange[], b: readonly SetRepRange[]) =>
  a.length === b.length &&
  a.every((s, i) => s.min === b[i]!.min && s.max === b[i]!.max);

/** No rest and 0 seconds read the same, so stepping back to 0 is no change. */
const sameRest = (a: number | null, b: number | null) => (a ?? 0) === (b ?? 0);

function samePlan(a: DraftExercise, b: DraftExercise): boolean {
  return (
    sameSets(a.sets, b.sets) &&
    a.durationSeconds === b.durationSeconds &&
    sameRest(a.restSeconds, b.restSeconds) &&
    a.note.trim() === b.note.trim()
  );
}

/**
 * What differs between two versions of a workout, in the later one's order,
 * with removed exercises last. A swap that also changed the reps is one
 * change: the swap.
 */
export function draftChanges(
  before: readonly DraftExercise[],
  after: readonly DraftExercise[],
): ClientWorkoutChange[] {
  const was = new Map(before.map((d) => [d.key, d]));
  const now = new Set(after.map((d) => d.key));
  const changes: ClientWorkoutChange[] = [];
  for (const d of after) {
    const old = was.get(d.key);
    if (!old) {
      changes.push({ kind: "added", exerciseId: d.exerciseId, name: d.name });
    } else if (old.exerciseId !== d.exerciseId) {
      changes.push({
        kind: "swapped",
        from: { exerciseId: old.exerciseId, name: old.name },
        to: { exerciseId: d.exerciseId, name: d.name },
      });
    } else if (!samePlan(old, d)) {
      changes.push({ kind: "edited", exerciseId: d.exerciseId, name: d.name });
    }
  }
  for (const old of before) {
    if (!now.has(old.key)) {
      changes.push({
        kind: "removed",
        exerciseId: old.exerciseId,
        name: old.name,
      });
    }
  }
  return changes;
}

/**
 * The whole exercise list to save. What the coach left alone is sent back as
 * it was stored, so a time, an old rep range or a superset survives a change
 * to something else.
 */
export function draftInputs(
  workout: Pick<Workout, "exercises">,
  draft: readonly DraftExercise[],
): WorkoutExerciseInput[] {
  const stored = new Map(workout.exercises.map((we) => [we.id, we]));
  const groupOf = (d: DraftExercise) =>
    stored.get(d.key)?.supersetGroup ?? d.supersetGroup ?? null;
  const groups = new Map<number, number>();
  for (const d of draft) {
    const group = groupOf(d);
    if (group !== null) groups.set(group, (groups.get(group) ?? 0) + 1);
  }
  return draft.map((d, sortOrder) => {
    const we = stored.get(d.key);
    const base = we ? toExerciseInput(we) : null;
    const before = we ? draftExercise(we) : null;
    const planKept =
      before !== null &&
      sameSets(before.sets, d.sets) &&
      before.durationSeconds === d.durationSeconds;
    const group = groupOf(d);
    return {
      ...base,
      exerciseId: d.exerciseId,
      sortOrder,
      // A superset left with one exercise is no longer a superset.
      supersetGroup: group !== null && groups.get(group)! > 1 ? group : null,
      restSeconds:
        before && sameRest(before.restSeconds, d.restSeconds)
          ? before.restSeconds
          : d.restSeconds,
      notes: d.note.trim() || null,
      ...(planKept
        ? {}
        : {
            ...deriveFromSetRanges(d.sets),
            targetDurationSeconds: d.durationSeconds,
            // Per-set reps would turn a timed exercise into a reps one.
            setTargets:
              d.durationSeconds === null ? toSetTargets(d.sets) : undefined,
          }),
    };
  });
}

/** "8, 6, 6, 5 · Rest 2:30"; a timed exercise reads "45s, 45s". */
export function plannedLine(
  d: Pick<DraftExercise, "sets" | "durationSeconds" | "restSeconds">,
): string {
  const sets = d.sets.map((_, i) => setLabel(d, i)).join(", ");
  return d.restSeconds
    ? `${sets} · ${t("coach:quickEdit.rest", { time: restLabel(d.restSeconds) })}`
    : sets;
}

/** "8–10", or "45s" for a timed exercise: what a set's stepper shows. */
export function setLabel(
  d: Pick<DraftExercise, "sets" | "durationSeconds">,
  set: number,
): string {
  const s = d.sets[set];
  if (d.durationSeconds !== null)
    return t("coach:quickEdit.seconds", { number: d.durationSeconds });
  return s ? rangeLabel(s.min, s.max) : "";
}
