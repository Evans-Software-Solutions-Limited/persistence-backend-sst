import { currentLanguage, t } from "@persistence/i18n";
import { displayLocale, fixedNumber } from "@/lib/locale";
import { weekdayName } from "../../lib/schedule";
import { changeLine } from "../workout/changeLine";
import type {
  BodyTrendPoint,
  ClientDetailSlice,
  CoachChanges,
  HabitsWeek,
  TrainingWeek,
} from "./types";

/**
 * PER-159: how the Overview and Training sections word their numbers, to
 * the canvas (C3a / K2a, C3.1a / K3a): "18.6 t", "4:05 h", "58 min",
 * "Squat 142.5", "Hip thrust 160 kg × 8".
 */

const MONTHS = [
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

/** A `YYYY-MM-DD` day as a UTC date, so no time zone shifts it. */
function utcDay(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

/** "Mon" for a `YYYY-MM-DD` day. */
export function weekday(date: string): string {
  // `weekdayName` counts from 1 (Monday).
  return weekdayName(((utcDay(date).getUTCDay() + 6) % 7) + 1, "abbr");
}

/** "M" for a `YYYY-MM-DD` day (the strip's letter). */
export function weekdayLetter(date: string): string {
  return weekday(date).charAt(0);
}

/**
 * "24 Oct". A `YYYY-MM-DD` day is shown as written; an ISO time (a record,
 * a coach change) is shown on the viewer's local day, so a change made just
 * after midnight isn't dated the day before.
 */
export function dayMonth(dateOrIso: string): string {
  if (dateOrIso.length > 10) {
    const at = new Date(dateOrIso);
    if (!Number.isNaN(at.getTime()))
      return writtenDay(
        new Date(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate())),
      );
  }
  return writtenDay(utcDay(dateOrIso.slice(0, 10)));
}

/** A UTC day as "24 Oct", or as the language writes it ("24. Okt."). */
function writtenDay(d: Date): string {
  if (currentLanguage() === "en")
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return new Intl.DateTimeFormat(displayLocale(), {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(d);
}

/** "Fri 24" for a `YYYY-MM-DD` day (session rows). */
export function dayLabel(date: string): string {
  return t("webCoach:trainingSection.dayLabel", {
    weekday: weekday(date),
    day: utcDay(date).getUTCDate(),
  });
}

/** Volume: "18.6 t" from 1 t up, "850 kg" below. */
export function volume(kg: number): string {
  if (kg >= 1000) return `${fixedNumber(kg / 1000, 1)} t`;
  return `${Math.round(kg).toLocaleString(displayLocale("en-GB"))} kg`;
}

/** Total time: "4:05 h". */
export function hours(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")} h`;
}

/** One workout's length: "58 min". */
export function minutes(seconds: number): string {
  return `${Math.round(seconds / 60)} min`;
}

/** Up to one decimal, no trailing ".0": 142.5, 160. */
export function num(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString(displayLocale("en-GB"), {
    maximumFractionDigits: 1,
  });
}

const REPS: Record<string, number> = { "3rm": 3, "5rm": 5, "10rm": 10 };

/** A record's result: "142.5 kg", "160 kg × 8", "4,200 kg volume". */
export function recordValue(type: string, value: number): string {
  if (type === "max_volume")
    return t("webCoach:trainingSection.volumeRecord", { value: num(value) });
  const reps = REPS[type];
  return reps ? `${num(value)} kg × ${reps}` : `${num(value)} kg`;
}

/** "4 / 4" against this coach's target, else the count alone. */
export function sessionsLine(week: TrainingWeek): {
  value: string;
  of: string | null;
} {
  return {
    value: String(week.totals.workouts),
    of: week.sessionsTarget != null ? String(week.sessionsTarget) : null,
  };
}

/** A coach change as one line: "Lunges → Split squats". */
export function changeText(c: CoachChanges["changes"][number]): string {
  const name = c.name ?? t("webCoach:trainingSection.aWorkout");
  switch (c.kind) {
    case "programme_added":
      return c.name == null
        ? t("webCoach:trainingSection.aProgrammeAdded")
        : t("webCoach:trainingSection.programmeAdded", { name: c.name });
    case "workout_added":
      return t("webCoach:trainingSection.added", { name });
    case "workout_removed":
      return t("webCoach:trainingSection.removed", { name });
    case "workout_swapped":
      if (c.workoutName && c.changes?.length)
        return t("webCoachTools:clientWorkout.changedIn", {
          workout: c.workoutName,
          change: c.changes.map(changeLine).join(", "),
        });
      return `${c.fromName ?? t("webCoach:trainingSection.aWorkout")} → ${c.name ?? t("webCoach:trainingSection.anotherWorkout")}`;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The viewer's local calendar day as a whole-day count, for day maths. */
function localDayNumber(t: Date): number {
  return Math.round(
    Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / DAY_MS,
  );
}

/** A `YYYY-MM-DD` day as a whole-day count; null when unreadable. */
function plainDayNumber(date: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return null;
  return Math.round(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!) / DAY_MS);
}

/** A change's day: a plain day as written, a timestamp on the local day. */
function changeDayNumber(at: string): number | null {
  if (at.length <= 10) return plainDayNumber(at);
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? null : localDayNumber(d);
}

/** A live programme as {@link changeWhen} needs it. */
export interface ChangeProgramme {
  /** The assignment's start day, `YYYY-MM-DD`. */
  startDate: string;
  /** In order with Next: its week follows progress, not the calendar. */
  sequence: boolean;
}

/**
 * PER-204: when a coach change happened, as the canvas words it (K3a):
 * "Wk 3", the week of the programme that was live then.
 *
 * A change event doesn't say which programme it belongs to, so the count
 * runs from the earliest programme live at the change: a programme added
 * alongside doesn't reset it (K3a: "Wk 6 · Mobility programme added" in
 * week 6 of Lean bulk).
 *
 * - A dated (calendar) programme: floor((change day − start day) / 7) + 1,
 *   not capped at its length.
 * - A sequence programme (in order with Next): its week follows the
 *   client's progress (the block's "Week 6 of 12"), and the web has no
 *   record of what that week was on a past day. Counting calendar weeks
 *   from its legacy start date would disagree with the block, so the
 *   change keeps its day, "13 Oct".
 *
 * Before any start, or with no programme, it keeps its day too.
 */
export function changeWhen(
  at: string,
  programmes: readonly ChangeProgramme[],
): string {
  const day = changeDayNumber(at);
  if (day === null) return dayMonth(at);
  let live: { start: number; sequence: boolean } | null = null;
  for (const p of programmes) {
    const n = plainDayNumber(p.startDate);
    if (n === null || n > day) continue;
    if (live === null || n < live.start)
      live = { start: n, sequence: p.sequence };
    // Same start: a sequence one wins whatever the list order, so the label
    // shows the day and can't disagree with the block's progress week.
    else if (n === live.start && p.sequence) live.sequence = true;
  }
  if (live === null || live.sequence) return dayMonth(at);
  return t("webCoach:trainingSection.changeWeek", {
    week: Math.floor((day - live.start) / 7) + 1,
  });
}

const UNIT: Record<string, string> = {
  l: " L",
  h: " h",
  kg: " kg",
  min: " min",
};

/** A habit's target as the canvas words it: "Steps 8,000", "Water 3 L". */
export function habitTarget(h: HabitsWeek["habits"][number]): string | null {
  if (h.targetValue == null || h.targetValue <= 1) return null;
  return `${h.targetValue.toLocaleString(displayLocale("en-GB"))}${UNIT[h.unit.toLowerCase()] ?? ""}`;
}

/** The Body section's numbers from the goal and the 30-day trend. */
export function bodyView(
  goal: ClientDetailSlice["goal"],
  trend: readonly BodyTrendPoint[],
): {
  weightKg: number | null;
  /**
   * Change since a week before the latest weigh-in (PER-203: a weekly
   * weigh-in counts, as K2a's "+0.4" does); null with one reading.
   */
  weekChangeKg: number | null;
  /** The weigh-in the change is measured from (`YYYY-MM-DD`), or null. */
  weekChangeFrom: string | null;
  /** The latest weigh-in's day, or null. */
  lastWeighIn: string | null;
  bodyFat: number | null;
  targetKg: number | null;
  targetDate: string | null;
} {
  const weights = trend.filter(
    (p): p is BodyTrendPoint & { weightKg: number } => p.weightKg != null,
  );
  const last = weights[weights.length - 1];
  let weekChangeKg: number | null = null;
  let weekChangeFrom: string | null = null;
  if (last) {
    const from = utcDay(last.date).getTime() - 7 * 86_400_000;
    const inWeek = weights.filter((p) => utcDay(p.date).getTime() >= from);
    if (inWeek.length > 1) {
      weekChangeKg =
        Math.round((last.weightKg - inWeek[0]!.weightKg) * 10) / 10;
      weekChangeFrom = inWeek[0]!.date;
    }
  }
  const fat = trend.filter((p) => p.bodyFat != null);
  return {
    weightKg: last?.weightKg ?? goal?.weight.nowKg ?? null,
    weekChangeKg,
    weekChangeFrom,
    lastWeighIn: last?.date ?? null,
    bodyFat: fat[fat.length - 1]?.bodyFat ?? null,
    targetKg: goal?.weight.targetKg ?? null,
    targetDate: goal?.targetDate ?? null,
  };
}

/** "+0.4" / "−0.3" / "0". */
export function signed(n: number): string {
  if (n > 0) return `+${num(n)}`;
  if (n < 0) return `−${num(-n)}`;
  return "0";
}

/** "Jan" from a `YYYY-MM-DD` target date. */
export function monthOf(date: string): string {
  const d = utcDay(date);
  if (currentLanguage() === "en") return MONTHS[d.getUTCMonth()]!;
  return new Intl.DateTimeFormat(displayLocale(), {
    month: "short",
    timeZone: "UTC",
  }).format(d);
}

/** "18.6 t" split for the big figure: value "18.6", unit "t". */
export function volumeParts(kg: number): { value: string; unit: string } {
  const [value = "", unit = ""] = volume(kg).split(" ");
  return { value, unit };
}

export type Pace = "on" | "behind";

/**
 * PER-203 (K2a "+0.4 · on pace"): at this week's rate, does the client
 * reach the goal weight by its date? The rate is the week's change over
 * the real days between its two weigh-ins (two days apart is a two-day
 * rate, not a week's), carried from the latest weigh-in to the target
 * date. On pace when that reaches the target, or the client is already
 * within 0.5 kg of it; behind when it falls short or moves the wrong way.
 * Null without a target, a target date ahead of the last weigh-in, or a
 * change between two different days.
 */
export function paceOf(
  b: Pick<
    ReturnType<typeof bodyView>,
    | "weightKg"
    | "weekChangeKg"
    | "weekChangeFrom"
    | "lastWeighIn"
    | "targetKg"
    | "targetDate"
  >,
): Pace | null {
  if (
    b.weightKg == null ||
    b.weekChangeKg == null ||
    !b.weekChangeFrom ||
    !b.lastWeighIn ||
    b.targetKg == null ||
    !b.targetDate
  )
    return null;
  const toGo = b.targetKg - b.weightKg;
  if (Math.abs(toGo) <= 0.5) return "on";
  const dayMs = 86_400_000;
  const span =
    (utcDay(b.lastWeighIn).getTime() - utcDay(b.weekChangeFrom).getTime()) /
    dayMs;
  const days =
    (utcDay(b.targetDate).getTime() - utcDay(b.lastWeighIn).getTime()) / dayMs;
  if (span <= 0 || days <= 0) return null;
  const gained = (b.weekChangeKg / span) * days;
  return Math.sign(gained) === Math.sign(toGo) &&
    Math.abs(gained) >= Math.abs(toGo)
    ? "on"
    : "behind";
}

/** The weigh-ins the sparkline draws, oldest first. */
export function weighIns(
  trend: readonly BodyTrendPoint[],
): { date: string; kg: number }[] {
  return trend
    .filter((p) => p.weightKg != null)
    .map((p) => ({ date: p.date, kg: p.weightKg! }));
}

/** A spark point: x and y in the 300 × 70 box, with room for the labels. */
export interface SparkGeometry {
  path: string;
  last: { x: number; y: number };
  targetY: number | null;
}

/** The K2a weight line and its dashed target, in a 300 × 70 box. */
export function sparkGeometry(
  points: readonly { date: string; kg: number }[],
  targetKg: number | null,
): SparkGeometry | null {
  if (points.length < 2) return null;
  const t0 = utcDay(points[0]!.date).getTime();
  const span = utcDay(points[points.length - 1]!.date).getTime() - t0 || 1;
  const values = points.map((p) => p.kg);
  if (targetKg != null) values.push(targetKg);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const range = hi - lo || 1;
  // Plot between y 10 (top) and y 52 (bottom); labels sit under 56.
  const y = (kg: number) => 52 - ((kg - lo) / range) * 42;
  const x = (date: string) => 4 + ((utcDay(date).getTime() - t0) / span) * 292;
  const xy = points.map((p) => ({ x: x(p.date), y: y(p.kg) }));
  return {
    path: xy
      .map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" "),
    last: xy[xy.length - 1]!,
    targetY: targetKg != null ? y(targetKg) : null,
  };
}

/** A habit's 7-day count colour (K2a): green from 6, amber at 3 or fewer. */
export function habitTone(daysDone: number): "good" | "low" | null {
  if (daysDone >= 6) return "good";
  if (daysDone <= 3) return "low";
  return null;
}
