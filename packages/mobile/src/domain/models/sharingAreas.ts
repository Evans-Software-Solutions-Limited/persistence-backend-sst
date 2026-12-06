/**
 * PER-212 (canvas C11j, C7g): what the athlete lets ONE coach see, per area.
 * Chosen on the invite (never pre-ticked) and changed later from the Coach
 * tab with the same rows.
 *
 * Backend source of truth:
 *   microservices/core/src/application/relationships/sharingAreas.ts
 */

export type SharingArea =
  | "workouts"
  | "food"
  | "body"
  | "habits"
  | "photos"
  | "sleep";

export type SharingAreas = Record<SharingArea, boolean>;

/**
 * The rows, in C7g order (C11j plus C7g's "Habits and steps", which covers
 * goals, habits and steps; Brad, 5 Dec).
 */
export const SHARING_AREA_ROWS: readonly {
  area: SharingArea;
  label: string;
}[] = [
  { area: "workouts", label: "Workouts and records" },
  { area: "food", label: "Food and calories" },
  { area: "body", label: "Weight and body" },
  { area: "habits", label: "Habits and steps" },
  { area: "photos", label: "Progress photos" },
  { area: "sleep", label: "Sleep and heart data" },
];

/** The invite's starting point: nothing ticked (Brad, 5 Dec). */
export const NOTHING_SHARED: Readonly<SharingAreas> = Object.freeze({
  workouts: false,
  food: false,
  body: false,
  habits: false,
  photos: false,
  sleep: false,
});
