import type {
  AdherenceByArea,
  RosterCheckIn,
  RosterClient,
  RosterProgramme,
} from "../api/types";

/**
 * PER-202 / PER-226 (C8a): the coach web Clients table's header, filter
 * chips, search, sort, programme lines, check-in line and adherence colours.
 * Pure; the container filters, the presenter draws.
 *
 * The filter rules match the coach iPhone list (PER-188,
 * `clientRoster.service.ts`), so both apps count the same clients.
 * Adherence is never blended (Brad, 3 Dec): each area keeps its own colour.
 */

export type ClientFilter =
  | "all"
  | "attention"
  | "toReview"
  | "noProgramme"
  | "ending"
  | "inPerson"
  | "online";

export const CLIENT_FILTERS: readonly { id: ClientFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "attention", label: "Need attention" },
  { id: "toReview", label: "To review" },
  { id: "noProgramme", label: "No programme" },
  { id: "ending", label: "Ending soon" },
  { id: "inPerson", label: "In person" },
  { id: "online", label: "Online" },
];

/** A programme counts as ending within this many days (as the iPhone list). */
export const ENDING_WITHIN_DAYS = 14;

const DAY_MS = 86_400_000;
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** "14 OF 20 SEATS" with a known cap; "14 ACTIVE" without one. */
export function seatsEyebrow(
  activeCount: number,
  limit: number | null | undefined,
): string {
  return typeof limit === "number"
    ? `${activeCount} of ${limit} seats`
    : `${activeCount} active`;
}

/** Training behind, or a check-in overdue (the iPhone list's rule). */
export function needsAttention(c: RosterClient): boolean {
  if (c.checkIn?.state === "overdue") return true;
  if (c.adherenceByArea != null) {
    return c.adherenceByArea.training?.state === "behind";
  }
  // An older server without per-area adherence: its own flags.
  return c.band === "atRisk" || c.band === "crisis";
}

/** The client's live programmes; an older server's single label as one. */
function liveProgrammes(c: RosterClient): RosterProgramme[] | null {
  return c.programmes ?? null;
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** Whole calendar days from `now`'s day to a `YYYY-MM-DD` (negative = past). */
function daysUntil(date: string, now: number): number {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return Math.round(
    (new Date(y!, m! - 1, d!).getTime() - startOfDay(now)) / DAY_MS,
  );
}

/** Any live programme ending today or within {@link ENDING_WITHIN_DAYS}. */
export function endingSoon(c: RosterClient, now: number): boolean {
  const live = liveProgrammes(c);
  const ends = live
    ? live.map((p) => p.endDate)
    : [c.programEndDate ?? null];
  return ends.some((end) => {
    if (!end) return false;
    const days = daysUntil(end, now);
    return days >= 0 && days <= ENDING_WITHIN_DAYS;
  });
}

export function hasNoProgramme(c: RosterClient): boolean {
  const live = liveProgrammes(c);
  return live ? live.length === 0 : c.programLabel === null;
}

export function matchesFilter(
  c: RosterClient,
  filter: ClientFilter,
  now: number,
): boolean {
  switch (filter) {
    case "attention":
      return needsAttention(c);
    case "toReview":
      return c.checkIn?.state === "toReview";
    case "noProgramme":
      return hasNoProgramme(c);
    case "ending":
      return endingSoon(c, now);
    case "inPerson":
      return c.delivery === "in_person";
    case "online":
      return c.delivery === "online";
    default:
      return true;
  }
}

/** Chip counts over the whole active roster (search doesn't change them). */
export function filterCounts(
  clients: readonly RosterClient[],
  now: number,
): Record<ClientFilter, number> {
  const out = Object.fromEntries(CLIENT_FILTERS.map((f) => [f.id, 0])) as Record<
    ClientFilter,
    number
  >;
  for (const c of clients) {
    for (const { id } of CLIENT_FILTERS) {
      if (matchesFilter(c, id, now)) out[id] += 1;
    }
  }
  return out;
}

export type SortDir = "asc" | "desc";

/** One chip and a case-insensitive name search, sorted by name. */
export function visibleClients(
  clients: readonly RosterClient[],
  filter: ClientFilter,
  query: string,
  dir: SortDir,
  now: number,
): RosterClient[] {
  const q = query.trim().toLowerCase();
  const sign = dir === "asc" ? 1 : -1;
  return clients
    .filter(
      (c) =>
        matchesFilter(c, filter, now) &&
        (!q || c.name.toLowerCase().includes(q)),
    )
    .sort(
      (a, b) =>
        sign * a.name.localeCompare(b.name, "en-GB", { sensitivity: "base" }),
    );
}

/** "Lean bulk · wk 6/12"; "Cut · wk 4" when indefinite. */
export function programmeLine(p: RosterProgramme): string {
  return p.weeks === null
    ? `${p.name} · wk ${p.week}`
    : `${p.name} · wk ${p.week}/${p.weeks}`;
}

/** Every programme line; an older server's single label as the only one. */
export function programmeLines(c: RosterClient): string[] {
  const live = liveProgrammes(c);
  if (live) return live.map(programmeLine);
  return c.programLabel ? [c.programLabel] : [];
}

/** "Today", a weekday within the last 6 days, else "12 Nov". */
function dayLabel(iso: string, now: number): string {
  const t = new Date(iso).getTime();
  const ago = Math.round((startOfDay(now) - startOfDay(t)) / DAY_MS);
  const d = new Date(t);
  if (ago <= 0) return "Today";
  if (ago < 7) return WEEKDAY[d.getDay()]!;
  return `${d.getDate()} ${MONTH[d.getMonth()]}`;
}

export type CheckInTone = "review" | "overdue" | "reviewed";

export interface CheckInLine {
  /** "Sun" / "Today" / "12 Nov" (empty when overdue). */
  day: string;
  /** "to review", "reviewed", or "Overdue 3 d". */
  text: string;
  tone: CheckInTone;
}

/** The row's check-in line, or null when there's nothing to show. */
export function checkInLine(
  checkIn: RosterCheckIn | null | undefined,
  now: number,
): CheckInLine | null {
  if (!checkIn) return null;
  if (checkIn.state === "overdue") {
    const days = Math.floor((now - new Date(checkIn.at).getTime()) / DAY_MS);
    return {
      day: "",
      text: days >= 1 ? `Overdue ${days} d` : "Overdue",
      tone: "overdue",
    };
  }
  return {
    day: dayLabel(checkIn.at, now),
    text: checkIn.state === "toReview" ? "to review" : "reviewed",
    tone: checkIn.state === "toReview" ? "review" : "reviewed",
  };
}

/**
 * Calories count as met from this share of counted days on target (6 of 7).
 * The server has no calorie "state"; this only colours the figure.
 */
export const CALORIES_MET_SHARE = 0.8;

export type AreaTone = "met" | "behind" | null;

/** Each tracked area's colour: green met, amber behind, none without a target. */
export function areaTones(byArea: AdherenceByArea | null | undefined): {
  Training: AreaTone;
  Calories: AreaTone;
} {
  const t = byArea?.training;
  const c = byArea?.calories;
  return {
    Training:
      t?.state === "met" ? "met" : t?.state === "behind" ? "behind" : null,
    Calories:
      !c || c.daysCounted === 0
        ? null
        : c.daysOnTarget / c.daysCounted >= CALORIES_MET_SHARE
          ? "met"
          : "behind",
  };
}
