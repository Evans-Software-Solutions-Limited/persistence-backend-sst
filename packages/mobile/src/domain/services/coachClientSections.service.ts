import { t } from "@persistence/i18n";
import type {
  CoachClientChanges,
  CoachClientTrainingWeek,
} from "@/domain/models/coachClientSections";
import type { PrHighlight } from "@/domain/models/clientDetail";
import { kgToLb, type WeightUnit } from "@/shared/utils/units";
import { displayLocale, fixedNumber } from "@/shared/utils/locale";
import { dayAndMonth, weekdaysLabel } from "./coachCalendar.service";

/**
 * PER-159: how the coach's client Overview (C3b–c) and Training tab
 * (C3.1c) sections word their numbers: "18.6 t", "4:05", "58 min",
 * "Fri 24", "Squat 142.5", "Hip thrust 160 kg × 8". Pure.
 */

/** "24 Oct" for a day and a month counted from 0. */
const dayOfMonth = (day: number, month: number) =>
  dayAndMonth(new Date(2000, month, day));

/** A `YYYY-MM-DD` day as a UTC date, so no time zone shifts it. */
function utcDay(date: string): Date {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

/** "Mon" for a `YYYY-MM-DD` day. */
export function weekdayOf(date: string): string {
  return weekdaysLabel([utcDay(date).getUTCDay() || 7]);
}

/** "Fri 24" for a `YYYY-MM-DD` day. */
export function dayLabel(date: string): string {
  return t("coach:sections.dayNumber", {
    weekday: weekdayOf(date),
    day: utcDay(date).getUTCDate(),
  });
}

/**
 * "24 Oct". A `YYYY-MM-DD` day is shown as written; an ISO time (a record,
 * a coach change) is shown on the coach's local day, so a change made just
 * after midnight isn't dated the day before.
 */
export function dayMonth(dateOrIso: string, timeZone?: string): string {
  if (dateOrIso.length > 10) {
    const when = new Date(dateOrIso);
    if (!Number.isNaN(when.getTime())) {
      if (!timeZone) return dayAndMonth(when);
      // A named zone (tests, or a caller that knows the zone): its day.
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        day: "numeric",
        month: "numeric",
      }).formatToParts(when);
      const n = (type: string) =>
        Number(parts.find((x) => x.type === type)?.value);
      return dayOfMonth(n("day"), n("month") - 1);
    }
  }
  const d = utcDay(dateOrIso);
  return dayOfMonth(d.getUTCDate(), d.getUTCMonth());
}

/** Volume: "18.6 t" from 1 t up, "850 kg" below. */
export function volumeText(kg: number): string {
  if (kg >= 1000) return `${fixedNumber(kg / 1000, 1)} t`;
  return `${Math.round(kg).toLocaleString(displayLocale("en-GB"))} kg`;
}

/** Total time: "4:05" (the canvas' Time strip). */
export function hoursText(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

/** One workout's length: "58 min". */
export function minutesText(seconds: number): string {
  return t("coach:days.minutes", { number: Math.round(seconds / 60) });
}

/** Up to one decimal, no trailing ".0". */
function num(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString(displayLocale("en-GB"), {
    maximumFractionDigits: 1,
  });
}

/** A stored-kg weight in the coach's unit, as a number string. */
function inUnit(kg: number, unit: WeightUnit): string {
  return num(unit === "lb" ? kgToLb(kg) : kg);
}

const REPS: Record<string, number> = { "3rm": 3, "5rm": 5, "10rm": 10 };

/** A record's result: "142.5 kg", "160 kg × 8", "4,200 kg volume". */
export function recordValue(
  type: string,
  valueKg: number,
  unit: WeightUnit = "kg",
): string {
  const v = `${inUnit(valueKg, unit)} ${unit}`;
  if (type === "max_volume") return t("coach:sections.volume", { weight: v });
  const reps = REPS[type];
  return reps ? `${v} × ${reps}` : v;
}

/** The week strip's record: "Squat 142.5". */
export function stripRecord(
  r: { exerciseName: string; value: number },
  unit: WeightUnit = "kg",
): string {
  return `${r.exerciseName} ${inUnit(r.value, unit)}`;
}

/** A coach change as one line: "Lunges → Split squats". */
export function changeText(c: CoachClientChanges["changes"][number]): string {
  const name = c.name ?? t("coach:sections.aWorkout");
  switch (c.kind) {
    case "programme_added":
      return c.name
        ? t("coach:sections.programmeAdded", { name: c.name })
        : t("coach:sections.aProgrammeAdded");
    case "workout_added":
      return t("coach:sections.added", { name });
    case "workout_removed":
      return t("coach:sections.removed", { name });
    case "workout_swapped":
      return `${c.fromName ?? t("coach:sections.aWorkout")} → ${c.name ?? t("coach:sections.anotherWorkout")}`;
  }
}

/**
 * PER-191 (C3.1c "Wk 4 · Lower B: …"): which week of the client's programme
 * a coach change fell in, counted from the programme's start (week 1 is its
 * first 7 days, in the phone's time zone). Null before the start, or with no
 * programme or a date that won't parse: the change then keeps its date.
 */
export function changeWeek(
  at: string,
  programmeStart: string | null | undefined,
): number | null {
  if (!programmeStart) return null;
  const when = new Date(at);
  const start = new Date(`${programmeStart}T00:00:00`);
  if (Number.isNaN(when.getTime()) || Number.isNaN(start.getTime())) {
    return null;
  }
  const day = new Date(when.getFullYear(), when.getMonth(), when.getDate());
  const days = Math.round((day.getTime() - start.getTime()) / 86_400_000);
  return days < 0 ? null : Math.floor(days / 7) + 1;
}

/** The stat strip's Sessions cell: "4" over this coach's target "/4". */
export function sessionsCell(week: CoachClientTrainingWeek): {
  value: string;
  of: string | null;
} {
  return {
    value: String(week.totals.workouts),
    of: week.sessionsTarget != null ? String(week.sessionsTarget) : null,
  };
}

/** Records for the Training tab, newest first (undated last). */
export function recordsNewestFirst(prs: readonly PrHighlight[]): PrHighlight[] {
  return [...prs].sort((a, b) =>
    (b.achievedAt ?? "").localeCompare(a.achievedAt ?? ""),
  );
}

/** "10:24" for the offline "as of" line. */
export function clockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
