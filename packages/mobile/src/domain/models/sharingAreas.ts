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

/**
 * PER-212 PR B / PER-239 PR 2: the Sleep and heart data row. Brad signed off
 * the DPIA, the legal drafts and the consent copy on 8 Dec 2026
 * (specs/28-coach-data-sharing-consent/drafts/), so it is shown, together
 * with the server's `COACH_SLEEP_SHARING_ENABLED`. The server stores Sleep
 * only from requests carrying consent version `v2-2026-12` or later.
 */
export const SLEEP_AREA_ENABLED = true;

/**
 * PER-239 PR 2: the help line under the Sleep and heart data row, shown when
 * the row is ticked (consent-copy draft, signed off 8 Dec 2026). Uses the
 * coach's first name; no pronouns.
 */
export function sleepAreaHelpLine(coachFirstName: string): string {
  return `${coachFirstName} sees how long you slept each night, and your resting heart rate, for the last four weeks.`;
}

/**
 * PER-239 PR 2: the line under the area rows, on the invite (C11j) and the
 * athlete's coach page (consent-copy draft, signed off 8 Dec 2026). PER-242:
 * the page moved from the Coach tab to Train › Plan. Only its name changed
 * here, so the consent version stays the same (LEGAL_GUIDANCE.md, decision 3).
 */
export function sharingAreasNote(coachFirstName: string): string {
  return `${coachFirstName} sees only what's ticked. Sleep, heart and body data is health data: we share it only with your consent, and you can change this any time in Train › Plan.`;
}

/** The rows the athlete is shown: Sleep only once its flag is on. */
export function sharingAreaRows(
  showSleep: boolean = SLEEP_AREA_ENABLED,
): readonly { area: SharingArea; label: string }[] {
  return SHARING_AREA_ROWS.filter((r) => showSleep || r.area !== "sleep");
}

/** "Share everything" is on: every row the athlete is shown is ticked. */
export function sharesEverything(
  areas: SharingAreas,
  showSleep: boolean = SLEEP_AREA_ENABLED,
): boolean {
  return sharingAreaRows(showSleep).every((r) => areas[r.area]);
}

/**
 * "Share everything" switched: every row the athlete is shown ticked (or
 * cleared). An area they aren't shown (Sleep while its flag is off) is left
 * as it is, so it's never shared without its own row and consent copy.
 */
export function withEveryArea(
  areas: SharingAreas,
  on: boolean,
  showSleep: boolean = SLEEP_AREA_ENABLED,
): SharingAreas {
  const next = { ...areas };
  for (const r of sharingAreaRows(showSleep)) next[r.area] = on;
  return next;
}

const SHORT: Record<SharingArea, string> = {
  workouts: "workouts",
  food: "food",
  body: "weight",
  habits: "habits",
  photos: "photos",
  sleep: "sleep",
};

/** "Workouts, food, weight": what a coach can see now, or "Nothing". */
export function sharingSummary(
  areas: SharingAreas,
  showSleep = SLEEP_AREA_ENABLED,
): string {
  const line = sharingAreaRows(showSleep)
    .filter((r) => areas[r.area])
    .map((r) => SHORT[r.area])
    .join(", ");
  return line ? line[0]!.toUpperCase() + line.slice(1) : "Nothing";
}
