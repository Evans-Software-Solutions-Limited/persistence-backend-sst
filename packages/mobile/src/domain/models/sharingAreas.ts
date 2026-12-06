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

/**
 * PER-193 / PER-225 (C3.9a, C3.9b): the coach's "What Sam shares with you"
 * rows, in the board's order. Five areas: Habits and steps isn't on the
 * board.
 */
export const COACH_SHARE_ROWS: readonly {
  area: SharingArea;
  label: string;
}[] = SHARING_AREA_ROWS.filter((r) => r.area !== "habits");

/** What a coach screen shows for an area the client hasn't shared. */
export const NOT_SHARED = "Not shared";

/** "Not shared. Only Sam can change this, from their Coach tab." */
export function notSharedLine(clientFirst: string): string {
  return `${NOT_SHARED}. Only ${clientFirst} can change this, from their Coach tab.`;
}

/** How many of the coach's five rows are shared ("4 of 5 shared"). */
export function sharedCount(sharing: SharingAreas): number {
  return COACH_SHARE_ROWS.filter((r) => sharing[r.area]).length;
}

/** The invite's starting point: nothing ticked (Brad, 5 Dec). */
export const NOTHING_SHARED: Readonly<SharingAreas> = Object.freeze({
  workouts: false,
  food: false,
  body: false,
  habits: false,
  photos: false,
  sleep: false,
});
