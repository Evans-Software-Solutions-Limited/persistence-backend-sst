import type { SharingArea, SharingAreas } from "@/domain/models/sharingAreas";

/**
 * PER-193 / PER-225 (C3.9a, C3.9b): the coach's "What Sam shares with you"
 * rows, in the board's order. Five areas: Habits and steps isn't on the
 * board. Listed here rather than derived from the athlete's rows in
 * `sharingAreas.ts` (PER-212 owns that file), so the Sleep row stays on the
 * coach's list whatever the athlete's release flag says. PER-239 PR 2: Sleep
 * reads Shared once the athlete ticks it under the v2 consent copy.
 */
export const COACH_SHARE_ROWS: readonly {
  area: SharingArea;
  label: string;
}[] = [
  { area: "workouts", label: "Workouts and records" },
  { area: "food", label: "Food and calories" },
  { area: "body", label: "Weight and body" },
  { area: "photos", label: "Progress photos" },
  { area: "sleep", label: "Sleep and heart data" },
];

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
