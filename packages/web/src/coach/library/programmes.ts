import { PROGRAM_LIMITS } from "@persistence/form-limits";
import { t } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
import { firstName } from "../lib/people";
import type {
  CoachWorkout,
  ProgramAssignmentEntry,
  ProgramDetail,
  ProgramSummary,
} from "./types";

/**
 * Programme copy and arithmetic for C12 (PER-152). Programmes are dateless:
 * workouts run in order with Next, and repeat as a cycle until the
 * programme's weeks × days a week are done (or for ever, when ongoing).
 */

/** Live assignments: the client is on the programme now. */
export const LIVE_STATUSES = new Set(["assigned", "started"]);

export const isLive = (a: Pick<ProgramAssignmentEntry, "status">) =>
  LIVE_STATUSES.has(a.status);

export const builderNote = () => t("webCoachTools:programmes.copyNote");

/** "Beth starts at workout 1 and does them in order…" (C12d). */
export function startsLine(names: string[]): string {
  if (names.length === 1) {
    return t("webCoachTools:programmes.startsOne", {
      name: firstName(names[0]!),
    });
  }
  return t("webCoachTools:programmes.startsEach");
}

export const removeNote = () => t("webCoachTools:programmes.removeNote");

const workoutCount = (count: number) =>
  t("webCoachTools:programmes.workoutCount", { count });
const clientCount = (count: number) =>
  t("webCoachTools:programmes.clientCount", { count });

/** "12 wk · 4 a week" / "Ongoing · 3 a week" (C12a Length). */
export function lengthLabel(
  p: Pick<ProgramSummary, "durationWeeks" | "daysPerWeek">,
): string {
  const length =
    p.durationWeeks === null
      ? t("webCoachTools:say.ongoing")
      : t("webCoachTools:programmes.weeksShort", { weeks: p.durationWeeks });
  return `${length} · ${t("webCoachTools:programmes.aWeek", { days: p.daysPerWeek })}`;
}

/** Workouts a client does in all; null when ongoing. */
export function totalWorkouts(
  p: Pick<ProgramSummary, "durationWeeks" | "daysPerWeek">,
): number | null {
  return p.durationWeeks === null ? null : p.durationWeeks * p.daysPerWeek;
}

/**
 * The cycle line under the workouts (C12b, S15):
 * "Repeats as a cycle · 12 rounds · 48 workouts in all".
 */
export function cycleLine(
  p: Pick<ProgramSummary, "durationWeeks" | "daysPerWeek">,
  cycleLength: number,
): string {
  const total = totalWorkouts(p);
  const inAll = (count: number) =>
    t("webCoachTools:programmes.inAll", { count });
  if (cycleLength <= 1) {
    return total === null
      ? t("webCoachTools:programmes.repeatsNoEnd")
      : t("webCoachTools:programmes.repeats", { total: inAll(total) });
  }
  if (total === null) return t("webCoachTools:programmes.cycleNoEnd");
  const rounds = total / cycleLength;
  const cycle = t("webCoachTools:programmes.cycle");
  return Number.isInteger(rounds)
    ? `${cycle} · ${t("webCoachTools:programmes.roundCount", { count: rounds })} · ${inAll(total)}`
    : `${cycle} · ${inAll(total)}`;
}

/** "Then repeats · 48 workouts over 12 weeks" (C12c How it runs). */
export function runsLine(
  durationWeeks: number | null,
  daysPerWeek: number,
): string {
  if (durationWeeks === null) {
    return t("webCoachTools:programmes.thenRepeatsNoEnd");
  }
  return t("webCoachTools:programmes.thenRepeats", {
    workouts: workoutCount(durationWeeks * daysPerWeek),
    weeks: t("webCoachTools:programmes.weekCount", { count: durationWeeks }),
  });
}

/** "Edited 20 Oct" (C12a, C12e Updated). */
export function editedLabel(iso: string | null, now = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  if (d.getFullYear() !== now.getFullYear()) opts.year = "numeric";
  return t("webCoachTools:programmes.edited", {
    date: d.toLocaleDateString(displayLocale("en-GB"), opts),
  });
}

/** Where a client is up to (C12b, S16). */
export function progressLine(a: ProgramAssignmentEntry): string {
  if (a.next) {
    const { workoutName: workout, number, of: total } = a.next;
    return total === null
      ? t("webCoachTools:programmes.nextUp", { workout, number })
      : t("webCoachTools:programmes.nextUpOf", { workout, number, total });
  }
  if (a.scheduleMode === "sequence") {
    return t("webCoachTools:programmes.allDone");
  }
  // A programme assigned with dates from a 1.2.0 phone.
  const w = a.weekOfProgramme ?? { week: a.currentWeek, of: null };
  return w.of === null
    ? t("webCoachTools:programmes.week", { week: w.week })
    : t("webCoachTools:programmes.weekOf", { week: w.week, total: w.of });
}

export type ProgrammeFilter = "active" | "drafts";

/** "Active means at least one client is on it." */
export function filterProgrammes(
  list: ProgramSummary[],
  filter: ProgrammeFilter,
  query: string,
): ProgramSummary[] {
  const q = query.trim().toLowerCase();
  return list.filter(
    (p) =>
      (filter === "active"
        ? p.activeClientCount > 0
        : p.activeClientCount === 0) &&
      (!q || p.name.toLowerCase().includes(q)),
  );
}

/** "Copy of …", kept inside the name limit. */
export function copyName(name: string): string {
  return `Copy of ${name}`.slice(0, PROGRAM_LIMITS.nameMax);
}

/** "5 exercises · about 60 min" for a workout in a programme. */
export function workoutLine(
  exerciseCount: number | null,
  minutes: number | null,
): string {
  const parts: string[] = [];
  if (exerciseCount !== null) {
    parts.push(
      t("webCoachTools:programmes.exerciseCount", { count: exerciseCount }),
    );
  }
  if (minutes) {
    parts.push(t("webCoachTools:programmes.aboutMinutes", { minutes }));
  }
  return parts.join(" · ");
}

/** The programmes a workout is in, for C12e and C12f "In programmes". */
export interface WorkoutUse {
  programmeId: string;
  name: string;
  /** 1-based position of its first appearance in the cycle. */
  position: number;
  cycleLength: number;
  clients: number;
}

export function programmesUsing(
  workoutId: string,
  details: readonly ProgramDetail[],
): WorkoutUse[] {
  const out: WorkoutUse[] = [];
  for (const d of details) {
    const ordered = [...d.workouts].sort((a, b) => a.position - b.position);
    const index = ordered.findIndex((w) => w.workoutId === workoutId);
    if (index < 0) continue;
    out.push({
      programmeId: d.id,
      name: d.name,
      position: index + 1,
      cycleLength: ordered.length,
      clients: d.assignments.filter(isLive).length,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** "Workout 1 of 4 · 5 clients". */
export function usageLine(u: WorkoutUse): string {
  return t("webCoachTools:programmes.usage", {
    position: u.position,
    total: u.cycleLength,
    clients: clientCount(u.clients),
  });
}

/** Workouts by id, from the coach's workout list. */
export function workoutsById(
  list: readonly CoachWorkout[] | undefined,
): Map<string, CoachWorkout> {
  return new Map((list ?? []).map((w) => [w.id, w]));
}

/** The first name and "and N others" for S11. */
export function whoIsOn(assignments: ProgramAssignmentEntry[]): string {
  const live = assignments.filter(isLive);
  if (live.length === 0) return "";
  const name = live[0]!.clientName || t("webCoachTools:programmes.aClient");
  if (live.length === 1) return t("webCoachTools:programmes.onIt", { name });
  return t("webCoachTools:programmes.andOthersOnIt", {
    name,
    count: live.length - 1,
  });
}

/**
 * C12b progress bar: the share done, as the workouts before Next out of the
 * programme's total (workout 22 of 48 → 21/48). Null when it never ends.
 */
export function progressShare(next: {
  number: number;
  of: number | null;
}): number | null {
  if (next.of === null || next.of <= 0) return null;
  return Math.min(1, Math.max(0, (next.number - 1) / next.of));
}

/** C12f "In programmes": "5 clients". */
export function clientsLabel(n: number): string {
  return clientCount(n);
}
