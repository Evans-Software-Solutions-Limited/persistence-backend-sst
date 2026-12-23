import { t } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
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
    label: () => t("webCoach:say.weight"),
    unit: "kg",
    read: (m: Measurement) => toNum(m.weightKg),
  },
  {
    key: "bodyFat",
    label: () => t("webCoach:body.field.bodyFat"),
    unit: "%",
    read: (m: Measurement) => toNum(m.bodyFatPercentage),
  },
  {
    key: "waist",
    label: () => t("webCoach:body.field.waist"),
    unit: "cm",
    read: (m: Measurement) => toNum(m.waistCm),
  },
  {
    key: "chest",
    label: () => t("webCoach:body.field.chest"),
    unit: "cm",
    read: (m: Measurement) => toNum(m.chestCm),
  },
  {
    key: "arm",
    label: () => t("webCoach:body.field.arm"),
    unit: "cm",
    read: (m: Measurement) => meanOf(m.leftArmCm, m.rightArmCm),
  },
  {
    key: "thigh",
    label: () => t("webCoach:body.field.thigh"),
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
      label: measure.label(),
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
 * A weekly habit's (Gym) target per week, as the server's `weekMet` reads
 * it: met when the week's sessions reach `ceil(targetValue)`. At least 1.
 */
function weeklyNeed(h: Habit): number {
  return Math.max(1, Math.ceil(h.targetValue ?? 1));
}

/**
 * Splits `length` days into 7-day blocks counted back from the latest day,
 * so the last block is "this week" (the same 7 days as the This week
 * figure). Returns each block's [start, end) indexes, oldest first.
 */
function weekBlocks(length: number): [number, number][] {
  const blocks: [number, number][] = [];
  for (let end = length; end > 0; end -= 7) {
    blocks.unshift([Math.max(0, end - 7), end]);
  }
  return blocks;
}

function doneIn(days: readonly boolean[], from: number, to: number): number {
  return days.slice(from, to).filter(Boolean).length;
}

/**
 * A weekly habit's sessions in [from, to): the server's per-day `sessions`
 * when it sent them (two on one day count twice, as in weekMet), else one
 * per done day (an API before sessions were sent).
 */
function sessionsIn(h: Habit, from: number, to: number): number {
  if (!h.sessions) return doneIn(h.days, from, to);
  return h.sessions.slice(from, to).reduce((sum, n) => sum + n, 0);
}

/**
 * The C3.5c side figures over every habit. A daily habit scores one point
 * per day done. A weekly habit (Gym) scores its sessions against its weekly
 * target, the server's `weekMet` rule: 4 sessions on a "3x a week" plan
 * count 3 of 3, two sessions on one day count twice, and a rest day doesn't
 * count against it.
 * - **thisWeek**: points in the last 7 days, out of 7 per daily habit plus
 *   each weekly habit's target ("16/21 Done").
 * - **avgPct**: the same over the whole window ("74 % 4-wk avg").
 * - **bestStreak**: the longest run of days on which every daily habit was
 *   done and every weekly habit's week was met ("12 d Best streak").
 */
export function habitStats(habits: readonly Habit[]): {
  thisWeek: { done: number; of: number };
  avgPct: number;
  bestStreak: number;
} {
  if (habits.length === 0)
    return { thisWeek: { done: 0, of: 0 }, avgPct: 0, bestStreak: 0 };
  const length = Math.max(...habits.map((h) => h.days.length));
  const blocks = weekBlocks(length);
  const [weekFrom, weekTo] = blocks[blocks.length - 1] ?? [0, 0];
  let weekDone = 0;
  let weekOf = 0;
  let allDone = 0;
  let allOf = 0;
  // Per weekly habit: whether each block's week was met.
  const met = new Map<Habit, boolean[]>();
  for (const h of habits) {
    if (h.period === "weekly") {
      const need = weeklyNeed(h);
      const perBlock = blocks.map(([a, b]) => sessionsIn(h, a, b));
      met.set(
        h,
        perBlock.map((n) => n >= need),
      );
      weekDone += Math.min(need, perBlock[perBlock.length - 1] ?? 0);
      weekOf += need;
      allDone += perBlock.reduce((sum, n) => sum + Math.min(need, n), 0);
      allOf += need * blocks.length;
    } else {
      weekDone += doneIn(h.days, weekFrom, weekTo);
      weekOf += weekTo - weekFrom;
      allDone += doneIn(h.days, 0, length);
      allOf += length;
    }
  }
  const blockOf = (i: number) => blocks.findIndex(([a, b]) => i >= a && i < b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < length; i++) {
    const ok = habits.every((h) =>
      h.period === "weekly" ? met.get(h)![blockOf(i)] : h.days[i] === true,
    );
    if (ok) {
      run += 1;
      best = Math.max(best, run);
    } else run = 0;
  }
  return {
    thisWeek: { done: weekDone, of: weekOf },
    avgPct: allOf ? Math.round((allDone / allOf) * 100) : 0,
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
  const weekly = h.period === "weekly";
  if (h.targetValue == null)
    return weekly ? t("webCoach:habits.weekly") : t("webCoach:habits.daily");
  const unit = PLAN_UNIT[h.unit.toLowerCase()] ?? "";
  const target = `${h.targetValue.toLocaleString(displayLocale("en-GB"))}${unit}`;
  return weekly
    ? t("webCoach:habits.planWeek", { target })
    : t("webCoach:habits.planDay", { target });
}

/**
 * The habits a coach can add from the Habits tab, with the API's limits
 * (`microservices/core/src/application/habits/habitCategories.ts`). Calories
 * is Nutrition's, so it isn't offered here.
 */
export const HABIT_CHOICES = [
  {
    category: "steps",
    labelKey: "webCoach:habits.choice.steps",
    unitKey: "webCoach:habits.unit.steps",
    min: 1000,
    max: 30000,
    step: 500,
    default: 8000,
  },
  {
    category: "water",
    labelKey: "webCoach:habits.choice.water",
    unitKey: "webCoach:habits.unit.water",
    min: 0.1,
    max: 20,
    step: 0.1,
    default: 2,
  },
  {
    category: "sleep",
    labelKey: "webCoach:habits.choice.sleep",
    unitKey: "webCoach:habits.unit.sleep",
    min: 1,
    max: 24,
    step: 0.5,
    default: 8,
  },
  {
    category: "gym",
    labelKey: "webCoach:habits.choice.gym",
    unitKey: "webCoach:habits.unit.gym",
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

export const NOTE_FILTERS = [
  { key: "all", labelKey: "webCoach:notes.all" },
  { key: "private", labelKey: "webCoach:notes.private" },
  { key: "brief", labelKey: "webCoach:notes.briefs" },
  { key: "session", labelKey: "webCoach:notes.sessions" },
] as const;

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
export const NOTE_PILL = {
  private: "webCoach:notes.pill.private",
  brief: "webCoach:notes.pill.brief",
  session: "webCoach:notes.pill.session",
} as const satisfies Record<NoteKind, string>;

/** An entry's day: "14 Oct". */
export const noteDay = (at: string) => dayMonth(at);
