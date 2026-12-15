import type { HealthDailySteps } from "@/domain/ports/health.port";
import type { HabitConfig } from "@/domain/models/habit-config";
import {
  HISTORY_RANGE_DAYS,
  type HistoryRange,
  type StepsDay,
} from "./historyChart";

/**
 * Steps history (opened from the You page Steps tile): pure helpers that turn
 * the health port's daily buckets into one row per calendar day, and work out
 * the steps goal.
 */

/** Steps use the same 1M / 3M / 12M ranges as Weight history. */
export type StepsRange = HistoryRange;

export const STEPS_RANGE_DAYS: Record<StepsRange, number> = HISTORY_RANGE_DAYS;

/**
 * Days read from Health: the full 12 months, once. Every range is a slice of
 * it, so the y axis is worked out from the same year on every range and the
 * 1M / 3M comparison with the period before is in hand.
 */
export const STEPS_READ_DAYS = HISTORY_RANGE_DAYS["12m"];

export type { StepsDay };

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


/** True when any day in the range has steps. */
export function hasSteps(days: readonly StepsDay[]): boolean {
  return days.some((d) => d.steps != null && d.steps > 0);
}


/** The daily steps target from habit setup, or null when it isn't on. */
export function stepsGoal(configs: readonly HabitConfig[]): number | null {
  const steps = configs.find((c) => c.category === "steps");
  if (!steps || !steps.enabled || steps.period !== "daily") return null;
  return steps.targetValue > 0 ? steps.targetValue : null;
}

