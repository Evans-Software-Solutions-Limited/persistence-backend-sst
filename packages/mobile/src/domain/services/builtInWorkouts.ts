import { SYSTEM_USER_ID } from "@/domain/models/exercise";

/**
 * The built-in workouts' names, descriptions and notes in English, by the
 * German the server sends for them (`packages/seed/data/workouts.de.json`,
 * PER-246). A test keeps the two the same.
 */
export const BUILT_IN_WORKOUT_TEXT: Readonly<Record<string, string>> = {
  Oberkörper: "Upper Body",
  "Oberkörper-Workout an Maschinen für Brust, Schultern, Rücken, Bizeps und Trizeps.":
    "Machine-based upper body workout targeting chest, shoulders, back, biceps, and triceps.",
  "8–10 Wiederholungen, pass das Gewicht bei Bedarf an":
    "8-10 reps, adjust weight as needed",
  "8–10 Wiederholungen, achte auf eine kontrollierte Bewegung":
    "8-10 reps, focus on controlled movement",
  "8–10 Wiederholungen, zieh die Schulterblätter zusammen":
    "8-10 reps, squeeze shoulder blades",
  "10–12 Wiederholungen, führe das Gewicht kontrolliert":
    "10-12 reps, control the weight",
  "10–12 Wiederholungen, halte die Ellbogen ruhig":
    "10-12 reps, keep elbows stable",
  Unterkörper: "Lower Body",
  "Unterkörper-Workout an Maschinen für Quadrizeps, Beinbeuger, Waden und Gesäß.":
    "Machine-based lower body workout targeting quads, hamstrings, calves, and glutes.",
  "8–10 Wiederholungen, spann den Quadrizeps bewusst an":
    "8-10 reps, focus on quad contraction",
  "8–10 Wiederholungen, spann die Beinbeuger am Endpunkt fest an":
    "8-10 reps, squeeze hamstrings at top",
  "8–10 Wiederholungen, voller Bewegungsumfang":
    "8-10 reps, full range of motion",
  "8–10 Wiederholungen, drück dich über die Fersen ab":
    "8-10 reps, drive through heels",
  "Ganzkörper-Workout für den Einstieg": "Full Body Starter Workout",
  "Komplettes Ganzkörper-Workout mit Maschinen und freien Gewichten für den Einstieg.":
    "Complete full-body workout combining machine and free-weight exercises for beginners.",
  "8–10 Wiederholungen, führe das Gewicht kontrolliert":
    "8-10 reps, control the weight",
  "20 Wiederholungen insgesamt, 10 pro Bein": "20 reps total, 10 per leg",
  "8–10 Wiederholungen, halte den Rumpf angespannt":
    "8-10 reps, keep core tight",
  "10–12 Wiederholungen, weiter Griff": "10-12 reps, wide grip",
  "15–20 Wiederholungen, kontrollierte Bewegung":
    "15-20 reps, controlled movement",
  "Halte die Position 30 Sekunden, der Körper bleibt gerade":
    "Hold for 30 seconds, keep body straight",
};

/**
 * A workout's text as it is saved. A finished workout and a copy keep their
 * text for good, and other people can read it, so a built-in workout's is
 * saved in English whatever language it was shown in. Anyone else's workout
 * is their own words.
 */
export function savedWorkoutText<T extends string | null>(
  text: T,
  createdBy: string | null | undefined,
): T | string {
  return text !== null &&
    createdBy === SYSTEM_USER_ID &&
    Object.hasOwn(BUILT_IN_WORKOUT_TEXT, text)
    ? BUILT_IN_WORKOUT_TEXT[text]!
    : text;
}
