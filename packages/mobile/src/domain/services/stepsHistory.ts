import type { HealthDailySteps } from "@/domain/ports/health.port";
import type { HabitConfig } from "@/domain/models/habit-config";

/**
 * Steps history (opened from the You page Steps tile): pure helpers that turn
 * the health port's daily buckets into one row per calendar day, and work out
 * the period's daily average and the steps goal.
 */

export type StepsRange = "7d" | "30d" | "90d";

export const STEPS_RANGE_DAYS: Record<StepsRange, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

/** One calendar day; `steps` is null when Health has no reading for it. */
export type StepsDay = { day: string; steps: number | null };

function dayKey(d: Date): string {
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

/**
 * Exactly `days` local calendar days ending today, oldest first. The port
 * skips days with no samples and stamps each bucket with its local
 * start-of-day as an ISO instant, so buckets are matched by local day and
 * gaps come back as null.
 */
export function stepsDays(
  buckets: readonly HealthDailySteps[],
  days: number,
  now: Date = new Date(),
): StepsDay[] {
  const byDay = new Map<string, number>();
  for (const b of buckets) {
    const at = new Date(b.date);
    if (Number.isNaN(at.getTime())) continue;
    byDay.set(dayKey(at), b.steps);
  }
  return Array.from({ length: Math.max(0, days) }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    d.setDate(d.getDate() - (days - 1 - i));
    const key = dayKey(d);
    return { day: key, steps: byDay.get(key) ?? null };
  });
}

/**
 * The daily average over days with steps, rounded; null with none. Days
 * with no reading (or zero) are left out, as on the You tile, so a phone
 * left in a drawer doesn't drag the average down.
 */
export function averageSteps(days: readonly StepsDay[]): number | null {
  const known = days.flatMap((d) =>
    d.steps != null && d.steps > 0 ? [d.steps] : [],
  );
  if (!known.length) return null;
  return Math.round(known.reduce((a, b) => a + b, 0) / known.length);
}

/** True when any day in the range has steps. */
export function hasSteps(days: readonly StepsDay[]): boolean {
  return days.some((d) => d.steps != null && d.steps > 0);
}

/** Today's steps: the last day of the range, or null with no reading. */
export function todaySteps(days: readonly StepsDay[]): number | null {
  return days.at(-1)?.steps ?? null;
}

/** The daily steps target from habit setup, or null when it isn't on. */
export function stepsGoal(configs: readonly HabitConfig[]): number | null {
  const steps = configs.find((c) => c.category === "steps");
  if (!steps || !steps.enabled || steps.period !== "daily") return null;
  return steps.targetValue > 0 ? steps.targetValue : null;
}

/** The chart's top: the tallest day or the goal, whichever is higher. */
export function stepsChartMax(
  days: readonly StepsDay[],
  goal: number | null,
): number {
  return Math.max(1, goal ?? 0, ...days.map((d) => d.steps ?? 0));
}
