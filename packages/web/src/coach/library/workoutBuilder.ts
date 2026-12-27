import { SET_TARGET_LIMITS } from "@persistence/form-limits";
import { t } from "@persistence/i18n";
import type {
  CoachWorkout,
  SetTarget,
  WorkoutExercise,
  WorkoutInput,
  WorkoutVisibility,
} from "./types";

/**
 * The workout builder (C12f) and the C5 set editor on the web (PER-152).
 * Pure: the same rules as the iPhone set editor (PER-139,
 * `useWorkoutForm.tsx`). Each set has its own reps or rep range ("8–10"),
 * 1–20 sets and 1–100 reps, no weight. An exercise that only has the old
 * range ("3 × 8–12") stays as saved until one of its sets is changed.
 */

export const MAX_SETS = SET_TARGET_LIMITS.maxSets;
export const MAX_REPS = SET_TARGET_LIMITS.maxReps;
export const DEFAULT_SETS = 3;
export const DEFAULT_REPS = 10;
export const DEFAULT_REST = 90;
export const REST_STEP = 15;
export const MAX_REST = 600;

/** One set's reps: `min === max` is an exact number, else a range. */
export interface RepRange {
  min: number;
  max: number;
}

/** A saved set target as a range (no `repsMax`, or not above, = exact). */
export function rangeOfTarget(t: SetTarget): RepRange {
  return {
    min: t.reps,
    max: t.repsMax != null && t.repsMax > t.reps ? t.repsMax : t.reps,
  };
}

/** "8–10", or "10" for an exact number. */
export function rangeText(r: RepRange): string {
  return r.min === r.max ? `${r.min}` : `${r.min}–${r.max}`;
}

export interface BuilderExercise {
  key: string;
  exerciseId: string;
  name: string;
  /** The library no longer has it: shown as "Exercise" in any language. */
  unnamed?: boolean;
  /** "Chest · Barbell", when the library told us. */
  detail: string;
  supersetGroup: number | null;
  /** Per-set reps or ranges; null = the old range below, unchanged. */
  reps: RepRange[] | null;
  /** Null as saved (a timed exercise, say) until the set editor touches it. */
  targetSets: number | null;
  targetRepsMin: number;
  targetRepsMax: number;
  targetDurationSeconds: number | null;
  /** Null as saved until the rest stepper is used. */
  restSeconds: number | null;
  notes: string | null;
}

export interface WorkoutValues {
  name: string;
  description: string;
  visibility: WorkoutVisibility;
  showInOwnerLibrary: boolean;
  exercises: BuilderExercise[];
}

let seq = 0;
const newKey = () => `ex-${Date.now().toString(36)}-${seq++}`;

export function clampReps(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_REPS, Math.max(1, Math.round(n)));
}

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

const exerciseFallback = () => t("webCoachTools:exercises.fallback");

/** The name on screen, in the language in use now. */
export function shownName(ex: BuilderExercise): string {
  return ex.unnamed ? exerciseFallback() : ex.name;
}

/**
 * The draft with each exercise's name as last read (PER-246): the language can
 * change while the builder is open. One that wasn't read keeps its name.
 */
export function withNames(
  exercises: readonly BuilderExercise[],
  names: ReadonlyMap<string, string>,
): BuilderExercise[] {
  return exercises.map((ex) => {
    const name = names.get(ex.exerciseId);
    return name && name !== ex.name ? { ...ex, name } : ex;
  });
}

export function emptyWorkout(): WorkoutValues {
  return {
    name: "",
    description: "",
    visibility: "private",
    // A coach-built workout stays out of their own library unless they ask.
    showInOwnerLibrary: false,
    exercises: [],
  };
}

export function fromExercise(ex: WorkoutExercise): BuilderExercise {
  const reps =
    ex.setTargets && ex.setTargets.length > 0
      ? ex.setTargets.map(rangeOfTarget)
      : null;
  return {
    key: ex.id || newKey(),
    exerciseId: ex.exerciseId,
    name: ex.exercise?.name ?? exerciseFallback(),
    ...(ex.exercise?.name == null ? { unnamed: true } : {}),
    detail: cap(ex.exercise?.category ?? ""),
    supersetGroup: ex.supersetGroup,
    reps,
    // Kept as saved: the defaults only apply once the editor touches them,
    // so an untouched exercise isn't rewritten as 3 sets / 90 s on Save.
    targetSets: ex.targetSets,
    targetRepsMin: ex.targetRepsMin,
    targetRepsMax: ex.targetRepsMax,
    targetDurationSeconds: ex.targetDurationSeconds,
    restSeconds: ex.restSeconds,
    notes: ex.notes,
  };
}

export function workoutValues(w: CoachWorkout): WorkoutValues {
  return {
    name: w.name,
    description: w.description ?? "",
    visibility: w.visibility,
    showInOwnerLibrary: w.showInOwnerLibrary,
    exercises: [...w.exercises]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(fromExercise),
  };
}

/** A new exercise from the picker: 3 sets of 10. */
export function newExercise(
  exerciseId: string,
  name: string,
  detail: string,
  supersetGroup: number | null = null,
): BuilderExercise {
  const reps = Array.from({ length: DEFAULT_SETS }, () => ({
    min: DEFAULT_REPS,
    max: DEFAULT_REPS,
  }));
  return {
    key: newKey(),
    exerciseId,
    name,
    detail,
    supersetGroup,
    reps,
    targetSets: DEFAULT_SETS,
    targetRepsMin: DEFAULT_REPS,
    targetRepsMax: DEFAULT_REPS,
    targetDurationSeconds: null,
    restSeconds: DEFAULT_REST,
    notes: null,
  };
}

/**
 * The reps to edit: an old range becomes one set per target, each carrying
 * that range ("8–12" on every set).
 */
export function repsOf(ex: BuilderExercise): RepRange[] {
  if (ex.reps) return ex.reps.map((r) => ({ ...r }));
  const count = Math.max(1, ex.targetSets ?? DEFAULT_SETS);
  const max = clampReps(ex.targetRepsMax || DEFAULT_REPS);
  const min = Math.min(max, clampReps(ex.targetRepsMin || max));
  return Array.from({ length: count }, () => ({ min, max }));
}

function withReps(ex: BuilderExercise, reps: RepRange[]): BuilderExercise {
  return {
    ...ex,
    reps,
    targetSets: reps.length,
    targetRepsMin: Math.min(...reps.map((r) => r.min)),
    targetRepsMax: Math.max(...reps.map((r) => r.max)),
  };
}

export type RangeBound = "min" | "max";

/**
 * Type a set's bottom (`min`) or top (`max`). Raw: kept whole and as typed
 * (0 for an emptied bottom) so Save can say why; an emptied top makes the
 * set exact again. Changing an exact number's bottom moves its top along,
 * so "10" typed as "12" stays exact.
 */
export function setRepsBound(
  ex: BuilderExercise,
  index: number,
  bound: RangeBound,
  value: number,
  raw = false,
): BuilderExercise {
  const reps = repsOf(ex);
  const cur = reps[index];
  if (!cur) return ex;
  const typed = raw
    ? Math.max(0, Math.round(Number.isFinite(value) ? value : 0))
    : clampReps(value);
  if (bound === "min") {
    reps[index] = { min: typed, max: cur.min === cur.max ? typed : cur.max };
  } else {
    reps[index] = {
      min: cur.min,
      max: raw && !Number.isFinite(value) ? cur.min : typed,
    };
  }
  return withReps(ex, reps);
}

/** Arrow keys on a bound: one rep up or down, kept to 1–100. */
export function stepRepsBound(
  ex: BuilderExercise,
  index: number,
  bound: RangeBound,
  by: number,
): BuilderExercise {
  const cur = repsOf(ex)[index];
  if (!cur) return ex;
  return setRepsBound(ex, index, bound, cur[bound] + by);
}

export function addSet(ex: BuilderExercise): BuilderExercise {
  const reps = repsOf(ex);
  if (reps.length >= MAX_SETS) return ex;
  const last = reps[reps.length - 1];
  reps.push(last ? { ...last } : { min: DEFAULT_REPS, max: DEFAULT_REPS });
  return withReps(ex, reps);
}

export function removeSet(ex: BuilderExercise, index: number): BuilderExercise {
  const reps = repsOf(ex);
  if (reps.length <= 1) return ex;
  reps.splice(Math.min(index, reps.length - 1), 1);
  return withReps(ex, reps);
}

export function sameRepsForAll(ex: BuilderExercise): BuilderExercise {
  const reps = repsOf(ex);
  return withReps(
    ex,
    reps.map(() => ({ ...reps[0]! })),
  );
}

export function stepRest(ex: BuilderExercise, by: number): BuilderExercise {
  return {
    ...ex,
    restSeconds: Math.min(
      MAX_REST,
      Math.max(0, (ex.restSeconds ?? DEFAULT_REST) + by),
    ),
  };
}

/** "2:30"; "—" when no rest is saved. */
export function restLabel(seconds: number | null): string {
  if (seconds === null) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const setWord = (count: number) =>
  t("webCoachTools:workoutBuilder.setCount", { count });

/**
 * Collapsed card line: "3 sets · 10, 8, 8", with ranges
 * "3 sets · 8–10, 10–12, 12" (or "3 sets · 8–12 reps" for an old range).
 */
export function setsLine(ex: {
  reps: RepRange[] | null;
  targetSets: number | null;
  targetRepsMin: number;
  targetRepsMax: number;
}): string {
  if (ex.reps && ex.reps.length > 0) {
    return `${setWord(ex.reps.length)} · ${ex.reps.map(rangeText).join(", ")}`;
  }
  const range =
    ex.targetRepsMin === ex.targetRepsMax
      ? `${ex.targetRepsMax}`
      : `${ex.targetRepsMin}–${ex.targetRepsMax}`;
  return t("webCoachTools:workoutBuilder.setsAndReps", {
    sets: setWord(ex.targetSets ?? 0),
    range,
  });
}

/** The same line for a saved workout's exercise (C12b, C12e). */
export function exerciseLine(ex: WorkoutExercise): string {
  return setsLine({
    reps: ex.setTargets?.length ? ex.setTargets.map(rangeOfTarget) : null,
    targetSets: ex.targetSets ?? 0,
    targetRepsMin: ex.targetRepsMin,
    targetRepsMax: ex.targetRepsMax,
  });
}

export function setCount(w: Pick<CoachWorkout, "exercises">): number {
  return w.exercises.reduce(
    (n, ex) => n + (ex.setTargets?.length || ex.targetSets || 0),
    0,
  );
}

/** "5 exercises · 16 sets · about 60 min" (C12e preview). */
export function workoutMeta(w: CoachWorkout): string {
  const n = w.exercises.length;
  const parts = [
    t("webCoachTools:programmes.exerciseCount", { count: n }),
    setWord(setCount(w)),
  ];
  if (w.estimatedDurationMinutes) {
    parts.push(
      t("webCoachTools:programmes.aboutMinutes", {
        minutes: w.estimatedDurationMinutes,
      }),
    );
  }
  return parts.join(" · ");
}

/** Superset letters in order of first appearance: A, B, C… */
export function supersetLetters(
  exercises: readonly { supersetGroup: number | null }[],
): Map<number, string> {
  const out = new Map<number, string>();
  for (const ex of exercises) {
    if (ex.supersetGroup === null || out.has(ex.supersetGroup)) continue;
    out.set(ex.supersetGroup, String.fromCharCode(65 + (out.size % 26)));
  }
  return out;
}

export function nextSupersetGroup(exercises: readonly BuilderExercise[]) {
  return exercises.reduce((m, ex) => Math.max(m, ex.supersetGroup ?? 0), 0) + 1;
}

/**
 * PER-262: another exercise in this one's place (C13c). The key stays, so the
 * editor still knows which exercise it was; sets, reps, rest and the note
 * carry over.
 */
export function swapExercise(
  ex: BuilderExercise,
  to: { id: string; name: string; detail: string },
): BuilderExercise {
  const { unnamed: _, ...kept } = ex;
  return { ...kept, exerciseId: to.id, name: to.name, detail: to.detail };
}

/** Remove one exercise; a superset left with one member stops being one. */
export function removeExercise(
  list: BuilderExercise[],
  index: number,
): BuilderExercise[] {
  const gone = list[index];
  const next = list.filter((_, i) => i !== index);
  if (gone?.supersetGroup == null) return next;
  const left = next.filter((ex) => ex.supersetGroup === gone.supersetGroup);
  if (left.length !== 1) return next;
  return next.map((ex) =>
    ex.supersetGroup === gone.supersetGroup
      ? { ...ex, supersetGroup: null }
      : ex,
  );
}

/**
 * Move an exercise from one place to another (C12f): one place with the
 * arrows or the grip's arrow keys, anywhere by drag and drop.
 */
export function moveExercise(
  list: BuilderExercise[],
  from: number,
  to: number,
): BuilderExercise[] {
  if (
    from === to ||
    from < 0 ||
    from >= list.length ||
    to < 0 ||
    to >= list.length
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}

/** A run of the list: one exercise, or a superset's neighbours together. */
export interface ExerciseRun {
  start: number;
  indexes: number[];
  grouped: boolean;
}

/**
 * C12f draws a superset's exercises together behind one violet rule. Only
 * neighbours with the same group join a run; a lone member stays single.
 */
export function supersetRuns(
  list: readonly { supersetGroup: number | null }[],
): ExerciseRun[] {
  const runs: ExerciseRun[] = [];
  list.forEach((ex, i) => {
    const last = runs[runs.length - 1];
    const prev = i > 0 ? list[i - 1]! : null;
    if (
      last &&
      ex.supersetGroup !== null &&
      prev?.supersetGroup === ex.supersetGroup
    ) {
      last.indexes.push(i);
      last.grouped = true;
    } else {
      runs.push({ start: i, indexes: [i], grouped: false });
    }
  });
  return runs;
}

/**
 * The API body. An exercise with per-set reps sends `setTargets` (and the
 * derived old columns, as the server stores them); one left on its old
 * range sends no `setTargets`, so the server keeps what it has.
 */
export function toWorkoutInput(v: WorkoutValues): WorkoutInput {
  return {
    name: v.name.trim(),
    description: v.description.trim() || null,
    visibility: v.visibility,
    showInOwnerLibrary: v.showInOwnerLibrary,
    exercises: v.exercises.map((ex, i) => ({
      exerciseId: ex.exerciseId,
      sortOrder: i,
      supersetGroup: ex.supersetGroup,
      targetSets: ex.reps ? ex.reps.length : ex.targetSets,
      targetRepsMin: ex.reps
        ? Math.min(...ex.reps.map((r) => r.min))
        : ex.targetRepsMin,
      targetRepsMax: ex.reps
        ? Math.max(...ex.reps.map((r) => r.max))
        : ex.targetRepsMax,
      targetDurationSeconds: ex.targetDurationSeconds,
      restSeconds: ex.restSeconds,
      notes: ex.notes,
      // `repsMax` always sent (equal to `reps` when exact): see SetTarget.
      ...(ex.reps
        ? {
            setTargets: ex.reps.map((r) => ({ reps: r.min, repsMax: r.max })),
          }
        : {}),
    })),
  };
}

export function sameWorkout(a: WorkoutValues, b: WorkoutValues): boolean {
  return (
    JSON.stringify(toWorkoutInput(a)) === JSON.stringify(toWorkoutInput(b))
  );
}

/** A copy for Duplicate: "Copy of Upper A", the same exercises and sets. */
export function duplicateInput(w: CoachWorkout): WorkoutInput {
  const v = workoutValues(w);
  return toWorkoutInput({ ...v, name: `Copy of ${w.name}` });
}
