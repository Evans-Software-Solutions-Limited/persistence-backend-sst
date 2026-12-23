import { t } from "@persistence/i18n";
import type {
  CoachClientHabit,
  CoachClientHabits,
} from "@/domain/models/coachClientHabits";
import { displayLocale } from "@/shared/utils/locale";

/**
 * PER-189: the coach's iPhone client Habits tab (C3.5d). Each habit with
 * its target ("Steps 8,000"), its last 14 days as squares ("12/14"), and
 * the strip under them ("21/28 This week", "12 d Best streak"). Pure.
 *
 * The figures follow the coach web Habits tab (PER-218,
 * `packages/web/src/coach/clients/tabs/lib.ts` `habitStats`), so both
 * screens agree: a daily habit scores one point per day done, and a weekly
 * habit (Gym) scores its sessions against its weekly target, the server's
 * `weekMet` rule.
 */

/** How many days each habit's squares show (C3.5d). */
export const HABIT_SQUARES = 14;

export type HabitRowView = {
  goalId: string;
  /** "Steps 8,000", "Water 3 L", "Creatine". */
  title: string;
  /** The last 14 days, oldest first. */
  squares: boolean[];
  /** "12/14". */
  count: string;
  /** For screen readers: "Steps 8,000: done 12 of the last 14 days". */
  label: string;
};

export type HabitsTabView = {
  rows: HabitRowView[];
  thisWeek: { done: number; of: number };
  bestStreak: number;
};

const UNITS = ["l", "h", "kg", "min", "g", "x"] as const;

/** A habit's target as the canvas words it: "Steps 8,000", "Water 3 L". */
export function habitTitle(h: CoachClientHabit): string {
  if (h.targetValue == null) return h.label;
  const unit = UNITS.find((u) => u === h.unit.toLowerCase());
  const number = h.targetValue.toLocaleString(displayLocale("en-GB"));
  return `${h.label} ${unit ? t(`coach:habits.amount.${unit}`, { number }) : number}`;
}

/**
 * A weekly habit's (Gym) target per week, as the server's `weekMet` reads
 * it: met when the week's sessions reach `ceil(targetValue)`. At least 1.
 */
function weeklyNeed(h: CoachClientHabit): number {
  return Math.max(1, Math.ceil(h.targetValue ?? 1));
}

/**
 * Splits `length` days into 7-day blocks counted back from the latest day,
 * so the last block is "this week". Each block's [start, end), oldest first.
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

/** A weekly habit's sessions in [from, to); one per done day without them. */
function sessionsIn(h: CoachClientHabit, from: number, to: number): number {
  if (!h.sessions) return doneIn(h.days, from, to);
  return h.sessions.slice(from, to).reduce((sum, n) => sum + n, 0);
}

/**
 * The strip's figures over every habit:
 * - **thisWeek**: points in the last 7 days, out of 7 per daily habit plus
 *   each weekly habit's target ("21/28").
 * - **bestStreak**: the longest run of days in the window on which every
 *   daily habit was done and every weekly habit's week was met ("12 d").
 */
export function habitStats(habits: readonly CoachClientHabit[]): {
  thisWeek: { done: number; of: number };
  bestStreak: number;
} {
  if (habits.length === 0)
    return { thisWeek: { done: 0, of: 0 }, bestStreak: 0 };
  const length = Math.max(...habits.map((h) => h.days.length));
  const blocks = weekBlocks(length);
  const [weekFrom, weekTo] = blocks[blocks.length - 1] ?? [0, 0];
  let done = 0;
  let of = 0;
  const met = new Map<CoachClientHabit, boolean[]>();
  for (const h of habits) {
    if (h.period === "weekly") {
      const need = weeklyNeed(h);
      const perBlock = blocks.map(([a, b]) => sessionsIn(h, a, b));
      met.set(
        h,
        perBlock.map((n) => n >= need),
      );
      done += Math.min(need, perBlock[perBlock.length - 1] ?? 0);
      of += need;
    } else {
      done += doneIn(h.days, weekFrom, weekTo);
      of += weekTo - weekFrom;
    }
  }
  const blockOf = (i: number) => blocks.findIndex(([a, b]) => i >= a && i < b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < length; i++) {
    const ok = habits.every((h) =>
      h.period === "weekly" ? met.get(h)![blockOf(i)] : h.days[i] === true,
    );
    run = ok ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { thisWeek: { done, of }, bestStreak: best };
}

/** C3.5d from the 28-day read: the rows show its last 14 days. */
export function habitsTabView(data: CoachClientHabits): HabitsTabView {
  const rows = data.habits.map((h) => {
    const squares = h.days.slice(-HABIT_SQUARES);
    const doneCount = squares.filter(Boolean).length;
    const title = habitTitle(h);
    return {
      goalId: h.goalId,
      title,
      squares,
      count: `${doneCount}/${squares.length}`,
      label: t("coach:habits.rowLabel", {
        title,
        done: doneCount,
        number: squares.length,
      }),
    };
  });
  return { rows, ...habitStats(data.habits) };
}
