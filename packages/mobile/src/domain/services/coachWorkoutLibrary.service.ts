import type { Workout, WorkoutExercise } from "@/domain/models/workout";
import { setCountLabel } from "@/domain/services/setTargets.service";

/**
 * Library → Workouts on the coach iPhone (PER-215, canvas C5c row; the web
 * C12e list gives the same facts: exercises, sets, "Hidden from my workouts").
 */

export const HIDDEN_FROM_MY_WORKOUTS = "Hidden from my workouts";

/** Sets in one exercise: the per-set list when present, else `targetSets`. */
export function exerciseSetCount(ex: WorkoutExercise): number {
  return ex.setTargets?.length ?? ex.targetSets ?? 0;
}

/** Every set in the workout. */
export function workoutSetCount(w: Workout): number {
  return w.exercises.reduce((sum, ex) => sum + exerciseSetCount(ex), 0);
}

/** "5 exercises · 16 sets", plus " · Hidden from my workouts" when it is. */
export function workoutLibraryLine(w: Workout): string {
  const n = w.exercises.length;
  const parts = [`${n} ${n === 1 ? "exercise" : "exercises"}`];
  const sets = workoutSetCount(w);
  if (sets > 0) parts.push(setCountLabel(sets));
  if (!w.showInOwnerLibrary) parts.push(HIDDEN_FROM_MY_WORKOUTS);
  return parts.join(" · ");
}
