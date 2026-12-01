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
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A `YYYY-MM-DD` day as a UTC date, so no time zone shifts it. */
function utcDay(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

/** "Mon" for a `YYYY-MM-DD` day. */
export function weekday(date: string): string {
  return WEEKDAYS[utcDay(date).getUTCDay()]!;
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
    const t = new Date(dateOrIso);
    if (!Number.isNaN(t.getTime()))
      return `${t.getDate()} ${MONTHS[t.getMonth()]}`;
  }
  const d = utcDay(dateOrIso.slice(0, 10));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "Fri 24" for a `YYYY-MM-DD` day (session rows). */
export function dayLabel(date: string): string {
  return `${weekday(date)} ${utcDay(date).getUTCDate()}`;
}

/** Volume: "18.6 t" from 1 t up, "850 kg" below. */
export function volume(kg: number): string {
  if (kg >= 1000) return `${(kg / 1000).toFixed(1)} t`;
  return `${Math.round(kg).toLocaleString("en-GB")} kg`;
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
  return (Math.round(n * 10) / 10).toLocaleString("en-GB", {
    maximumFractionDigits: 1,
  });
}

const REPS: Record<string, number> = { "3rm": 3, "5rm": 5, "10rm": 10 };

/** A record's result: "142.5 kg", "160 kg × 8", "4,200 kg volume". */
export function recordValue(type: string, value: number): string {
  if (type === "max_volume") return `${num(value)} kg volume`;
  const reps = REPS[type];
  return reps ? `${num(value)} kg × ${reps}` : `${num(value)} kg`;
}

/** The week strip's record: "Squat 142.5". */
export function stripRecord(r: {
  exerciseName: string;
  value: number;
}): string {
  return `${r.exerciseName} ${num(r.value)}`;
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
  const name = c.name ?? "A workout";
  switch (c.kind) {
    case "programme_added":
      return `${c.name ?? "A"} programme added`;
    case "workout_added":
      return `${name} added`;
    case "workout_removed":
      return `${name} removed`;
    case "workout_swapped":
      return `${c.fromName ?? "A workout"} → ${c.name ?? "another workout"}`;
  }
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
  return `${h.targetValue.toLocaleString("en-GB")}${UNIT[h.unit.toLowerCase()] ?? ""}`;
}

/** The Body section's numbers from the goal and the 30-day trend. */
export function bodyView(
  goal: ClientDetailSlice["goal"],
  trend: readonly BodyTrendPoint[],
): {
  weightKg: number | null;
  /** Change over the latest weigh-in's 7 days; null with one reading. */
  weekChangeKg: number | null;
  bodyFat: number | null;
  targetKg: number | null;
  targetDate: string | null;
} {
  const weights = trend.filter(
    (p): p is BodyTrendPoint & { weightKg: number } => p.weightKg != null,
  );
  const last = weights[weights.length - 1];
  let weekChangeKg: number | null = null;
  if (last) {
    const from = utcDay(last.date).getTime() - 6 * 86_400_000;
    const inWeek = weights.filter((p) => utcDay(p.date).getTime() >= from);
    if (inWeek.length > 1)
      weekChangeKg =
        Math.round((last.weightKg - inWeek[0]!.weightKg) * 10) / 10;
  }
  const fat = trend.filter((p) => p.bodyFat != null);
  return {
    weightKg: last?.weightKg ?? goal?.weight.nowKg ?? null,
    weekChangeKg,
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
  return MONTHS[utcDay(date).getUTCMonth()]!;
}
