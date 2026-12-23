import { SYSTEM_USER_ID } from "@/domain/models/exercise";
import type { Workout } from "@/domain/models/workout";

/**
 * The built-in workouts' names in English, by the German the server sends for
 * them (`packages/seed/data/workouts.de.json`, PER-246).
 */
export const BUILT_IN_WORKOUT_NAMES: Readonly<Record<string, string>> = {
  Oberkörper: "Upper Body",
  Unterkörper: "Lower Body",
  "Ganzkörper-Workout für den Einstieg": "Full Body Starter Workout",
};

/**
 * The name a workout is logged under. A finished workout keeps its name for
 * good, and a coach can read it, so a built-in one is saved in English
 * whatever language it was started in. Anyone else's name is their own words.
 */
export function loggedWorkoutName(
  workout: Pick<Workout, "name" | "createdBy">,
): string {
  return workout.createdBy === SYSTEM_USER_ID &&
    Object.hasOwn(BUILT_IN_WORKOUT_NAMES, workout.name)
    ? BUILT_IN_WORKOUT_NAMES[workout.name]!
    : workout.name;
}
