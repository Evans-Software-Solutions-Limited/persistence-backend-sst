import { dayMonth, num, signed } from "../sections/lib";
import type {
  HabitsMonth,
  Measurement,
  NoteKind,
  NotesTimeline,
} from "./types";

/**
 * PER-218: how the Body, Habits and Notes tabs work out and word their
 * numbers, to the canvas (C3.5a, C3.5c, C3.8a).
 */

const DAY_MS = 86_400_000;

/** A stored number (Postgres numeric arrives as a string), or null. */
export function toNum(v: string | number | null | undefined): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** The mean of the sides that were measured (left and right arm). */
function meanOf(...vs: (string | number | null | undefined)[]): number | null {
  const ns = vs.map(toNum).filter((n): n is number => n != null);
  if (ns.length === 0) return null;
  return Math.round((ns.reduce((a, b) => a + b, 0) / ns.length) * 10) / 10;
}

/** The C3.5a table's rows, in its order. */
export const MEASURES = [
  {
    key: "weight",
    label: "Weight",
    unit: "kg",
    read: (m: Measurement) => toNum(m.weightKg),
  },
  {
    key: "bodyFat",
    label: "Body fat",
    unit: "%",
    read: (m: Measurement) => toNum(m.bodyFatPercentage),
  },
  {
    key: "waist",
    label: "Waist",
    unit: "cm",
    read: (m: Measurement) => toNum(m.waistCm),
  },
  {
    key: "chest",
    label: "Chest",
    unit: "cm",
    read: (m: Measurement) => toNum(m.chestCm),
  },
  {
    key: "arm",
    label: "Arm",
    unit: "cm",
    read: (m: Measurement) => meanOf(m.leftArmCm, m.rightArmCm),
  },
  {
    key: "thigh",
    label: "Thigh",
    unit: "cm",
    read: (m: Measurement) => meanOf(m.leftThighCm, m.rightThighCm),
  },
] as const;

export interface MeasureRow {
  key: string;
  label: string;
  unit: string;
  now: number;
  /**
   * Change from the earliest reading in the 7 days before the latest one;
   * null with no earlier reading in that week.
   */
  week: number | null;
  /** The oldest reading read. */
  start: number;
}

const timeOf = (m: Measurement) =>
  m.measuredAt ? Date.parse(m.measuredAt) : Number.NaN;

/**
 * The C3.5a table: each measure the client has, with Now, Week and Start.
 * `rows` come newest first; a measure never taken is left out.
 */
export function measureTable(rows: readonly Measurement[]): {
  rows: MeasureRow[];
  /** The latest measurement's time ("Measurements · 26 Oct"), or null. */
  latestAt: string | null;
} {
  const dated = rows.filter((m) => Number.isFinite(timeOf(m)));
  const out: MeasureRow[] = [];
  for (const measure of MEASURES) {
    const readings = dated
      .map((m) => ({ t: timeOf(m), v: measure.read(m) }))
      .filter((r): r is { t: number; v: number } => r.v != null)
      .sort((a, b) => b.t - a.t);
    const latest = readings[0];
    if (!latest) continue;
    const inWeek = readings.filter(
      (r) => r.t >= latest.t - 7 * DAY_MS && r !== latest,
    );
    const from = inWeek[inWeek.length - 1];
    out.push({
      key: measure.key,
      label: measure.label,
      unit: measure.unit,
      now: latest.v,
      week: from ? Math.round((latest.v - from.v) * 10) / 10 : null,
      start: readings[readings.length - 1]!.v,
    });
  }
  return { rows: out, latestAt: dated[0]?.measuredAt ?? null };
}

/** "82.4 kg", "14.5 %". */
export function measureValue(n: number, unit: string): string {
  return `${num(n)} ${unit}`;
}

/** The Week column: "+0.4", "−0.1", "0", or "—" with no earlier reading. */
export function weekText(n: number | null): string {
  return n == null ? "—" : signed(n);
}

/** A `YYYY-MM-DD` day as a whole-day count. */
function dayNumber(date: string): number {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return Math.round(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / DAY_MS);
}

/**
 * C3.5a "6 wk · Logged weekly": how many Monday-to-Sunday weeks have a
 * weigh-in.
 */
export function weeksLogged(points: readonly { date: string }[]): number {
  // Day 0 (1 Jan 1970) was a Thursday: +3 puts Monday at the week start.
  return new Set(points.map((p) => Math.floor((dayNumber(p.date) + 3) / 7)))
    .size;
}

/** The C3.5a weight chart in a `w × h` box, with room for the day labels. */
export function chartGeometry(
  points: readonly { date: string; kg: number }[],
  targetKg: number | null,
  w = 640,
  h = 220,
): {
  path: string;
  last: { x: number; y: number };
  targetY: number | null;
} | null {
  if (points.length < 2) return null;
  const d0 = dayNumber(points[0]!.date);
  const span = dayNumber(points[points.length - 1]!.date) - d0 || 1;
  const values = points.map((p) => p.kg);
  if (targetKg != null) values.push(targetKg);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const range = hi - lo || 1;
  // Plot between 10% (top) and 85% (bottom) of the height.
  const top = h * 0.1;
  const bottom = h * 0.85;
  const y = (kg: number) => bottom - ((kg - lo) / range) * (bottom - top);
  const x = (date: string) => 4 + ((dayNumber(date) - d0) / span) * (w - 8);
  const xy = points.map((p) => ({ x: x(p.date), y: y(p.kg) }));
  return {
    path: xy
      .map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" "),
    last: xy[xy.length - 1]!,
    targetY: targetKg != null ? y(targetKg) : null,
  };
}

// ─── Habits (C3.5c) ──────────────────────────────────────────────────────────

type Habit = HabitsMonth["habits"][number];

/**
 * The C3.5c side figures over every habit:
 * - **thisWeek**: days done in the last 7 of `habits × 7` ("21/28 Done").
 * - **avgPct**: days done over the 4 weeks of `habits × 28` ("75 % 4-wk avg").
 * - **bestStreak**: the longest run of days in the 4 weeks on which every
 *   habit was done ("12 d Best streak").
 */
export function habitStats(habits: readonly Habit[]): {
  thisWeek: { done: number; of: number };
  avgPct: number;
  bestStreak: number;
} {
  if (habits.length === 0)
    return { thisWeek: { done: 0, of: 0 }, avgPct: 0, bestStreak: 0 };
  const length = Math.max(...habits.map((h) => h.days.length));
  let weekDone = 0;
  let allDone = 0;
  for (const h of habits) {
    weekDone += h.days.slice(-7).filter(Boolean).length;
    allDone += h.days.filter(Boolean).length;
  }
  let best = 0;
  let run = 0;
  for (let i = 0; i < length; i++) {
    if (habits.every((h) => h.days[i] === true)) {
      run += 1;
      best = Math.max(best, run);
    } else run = 0;
  }
  return {
    thisWeek: { done: weekDone, of: habits.length * Math.min(7, length) },
    avgPct: length ? Math.round((allDone / (habits.length * length)) * 100) : 0,
    bestStreak: best,
  };
}

const PLAN_UNIT: Record<string, string> = {
  l: " L",
  h: " h",
  kg: " kg",
  g: " g",
  min: " min",
  x: "×",
};

/** A habit's plan as "Set by you" words it: "8,000 a day", "3× a week". */
export function habitPlan(h: Habit): string {
  const per = h.period === "weekly" ? "a week" : "a day";
  if (h.targetValue == null) return h.period === "weekly" ? "Weekly" : "Daily";
  const unit = PLAN_UNIT[h.unit.toLowerCase()] ?? "";
  return `${h.targetValue.toLocaleString("en-GB")}${unit} ${per}`;
}

/**
 * The habits a coach can add from the Habits tab, with the API's limits
 * (`microservices/core/src/application/habits/habitCategories.ts`). Calories
 * is Nutrition's, so it isn't offered here.
 */
export const HABIT_CHOICES = [
  {
    category: "steps",
    label: "Steps",
    unit: "steps a day",
    min: 1000,
    max: 30000,
    step: 500,
    default: 8000,
  },
  {
    category: "water",
    label: "Water",
    unit: "L a day",
    min: 0.1,
    max: 20,
    step: 0.1,
    default: 2,
  },
  {
    category: "sleep",
    label: "Sleep",
    unit: "h a day",
    min: 1,
    max: 24,
    step: 0.5,
    default: 8,
  },
  {
    category: "gym",
    label: "Gym",
    unit: "sessions a week",
    min: 1,
    max: 14,
    step: 1,
    default: 3,
  },
] as const;

export type HabitChoice = (typeof HABIT_CHOICES)[number];

/** The habits not set yet, in the list's order. */
export function habitsToAdd(habits: readonly Habit[]): HabitChoice[] {
  const set = new Set(habits.map((h) => h.category));
  return HABIT_CHOICES.filter((c) => !set.has(c.category));
}

// ─── Notes (C3.8a) ───────────────────────────────────────────────────────────

export type NoteFilter = "all" | NoteKind;

export const NOTE_FILTERS: { key: NoteFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "private", label: "Private" },
  { key: "brief", label: "Briefs" },
  { key: "session", label: "Sessions" },
];

/** Entries per filter ("All 5", "Private 2", …). */
export function noteCounts(
  entries: NotesTimeline["entries"],
): Record<NoteFilter, number> {
  const counts: Record<NoteFilter, number> = {
    all: entries.length,
    private: 0,
    brief: 0,
    session: 0,
  };
  for (const e of entries) counts[e.kind] += 1;
  return counts;
}

/** The pill on each entry. */
export const NOTE_PILL: Record<NoteKind, string> = {
  private: "Private",
  brief: "Brief sent",
  session: "Session",
};

/** An entry's day: "14 Oct". */
export const noteDay = (at: string) => dayMonth(at);
