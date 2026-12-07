import {
  CALORIE_TOLERANCE,
  addDays,
  judgeCalorieDay,
  localDateIn,
  safeTimeZone,
  type CalorieDayResult,
  type LocalDate,
} from "../../adherence/computeAdherence";

/**
 * PER-205 (canvas C3.2a): "What Sam ate · 7 days" on the coach's client
 * Nutrition tab. Pure: no database, no clock.
 *
 * Each of the last 7 COMPLETED days in the client's time zone (yesterday back
 * 6, the same window as the calorie adherence) shows:
 *  - the plan the client followed that day: the coach's plan they logged the
 *    most entries from (ties go to the plan sent most recently), or none;
 *  - the kcal and protein logged;
 *  - the target that day: the followed plan's own targets when the coach set
 *    them, otherwise the client's own target in force that day;
 *  - the calorie result (±10%, `judgeCalorieDay`, as everywhere else) and
 *    whether protein was hit (at least 90% of that day's protein target).
 *
 * Calories and protein are counted separately and never blended. A day with
 * no target, or before coaching started, isn't counted; an unlogged day with
 * a target is a miss for both.
 */

export interface PlanTargets {
  dailyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface WeekEntry {
  loggedAt: Date;
  kcal: number;
  proteinG: number;
  sourcePlanId: string | null;
}

/** One of this coach's live plans with the client, most recently sent first. */
export interface WeekPlan {
  assignmentId: string;
  planId: string;
  targets: PlanTargets | null;
}

/** A `nutrition_target_history` row: the client's own target from then on. */
export interface OwnTarget {
  effectiveAt: Date;
  dailyKcal: number;
  proteinG: number;
}

export interface NutritionWeekInput {
  timeZone: string;
  now: Date;
  /** The coaching start as a local day; null = no limit. */
  coachingStart: LocalDate | null;
  entries: WeekEntry[];
  plans: WeekPlan[];
  ownTargets: OwnTarget[];
}

export type TargetSource = "plan" | "own";

export interface NutritionWeekDay {
  date: LocalDate;
  /** Summed kcal, or null when nothing was logged. */
  kcal: number | null;
  proteinG: number | null;
  /** The assignment of the plan followed that day, or null for no plan. */
  followedAssignmentId: string | null;
  targetKcal: number | null;
  targetProteinG: number | null;
  /**
   * Where the day's target came from: "plan" when the followed plan set kcal
   * or protein above 0 (a value it leaves at 0 comes from the client's own
   * target), "own" otherwise; null with no target.
   */
  targetSource: TargetSource | null;
  result: CalorieDayResult;
  /** null when protein isn't counted that day (no target, before coaching). */
  proteinHit: boolean | null;
}

export interface NutritionWeek {
  from: LocalDate;
  to: LocalDate;
  days: NutritionWeekDay[];
  daysOnTarget: number;
  /** Days with a calorie target since coaching started (on, over, under, not logged). */
  daysCounted: number;
  daysNotLogged: number;
  proteinHitDays: number;
  /** Days with a protein target since coaching started. */
  proteinCounted: number;
}

export const WEEK_DAYS = 7;

const EPSILON = 1e-9;

/** Hit = at least 90% of the target (the same 10% slack as calories); over is fine. */
export function judgeProtein(
  proteinG: number | null,
  targetG: number | null,
): boolean | null {
  if (targetG === null || targetG <= 0) return null;
  if (proteinG === null) return false;
  return proteinG + EPSILON >= targetG * (1 - CALORIE_TOLERANCE);
}

/** The client's own target in force on a day (latest row whose local day is on or before it). */
export function ownTargetResolver(
  rows: OwnTarget[],
  tz: string,
): (date: LocalDate) => OwnTarget | null {
  const dated = rows
    .map((t, i) => ({ t, i }))
    .sort(
      (a, b) =>
        a.t.effectiveAt.getTime() - b.t.effectiveAt.getTime() || a.i - b.i,
    )
    .map(({ t }) => ({ day: localDateIn(t.effectiveAt, tz), t }));
  return (date) => {
    let found: OwnTarget | null = null;
    for (const row of dated) {
      if (row.day > date) break;
      found = row.t;
    }
    return found;
  };
}

/** A target above 0, else null (0 or missing means "no target here"). */
function positive(n: number | undefined): number | null {
  return n !== undefined && n > 0 ? n : null;
}

export function computeNutritionWeek(input: NutritionWeekInput): NutritionWeek {
  const tz = safeTimeZone(input.timeZone);
  const today = localDateIn(input.now, tz);
  const from = addDays(today, -WEEK_DAYS);
  const to = addDays(today, -1);
  const ownOn = ownTargetResolver(input.ownTargets, tz);
  const rank = new Map(input.plans.map((p, i) => [p.planId, i]));

  const kcal = new Map<LocalDate, number>();
  const protein = new Map<LocalDate, number>();
  const planCounts = new Map<LocalDate, Map<string, number>>();
  for (const e of input.entries) {
    const day = localDateIn(e.loggedAt, tz);
    if (day < from || day > to) continue;
    kcal.set(day, (kcal.get(day) ?? 0) + e.kcal);
    protein.set(day, (protein.get(day) ?? 0) + e.proteinG);
    if (e.sourcePlanId !== null && rank.has(e.sourcePlanId)) {
      const counts = planCounts.get(day) ?? new Map<string, number>();
      counts.set(e.sourcePlanId, (counts.get(e.sourcePlanId) ?? 0) + 1);
      planCounts.set(day, counts);
    }
  }

  const out: NutritionWeek = {
    from,
    to,
    days: [],
    daysOnTarget: 0,
    daysCounted: 0,
    daysNotLogged: 0,
    proteinHitDays: 0,
    proteinCounted: 0,
  };
  for (let date = from; date <= to; date = addDays(date, 1)) {
    let followed: WeekPlan | null = null;
    let best = 0;
    for (const [planId, n] of planCounts.get(date) ?? []) {
      const plan = input.plans[rank.get(planId)!]!;
      if (
        n > best ||
        (n === best &&
          followed &&
          rank.get(planId)! < rank.get(followed.planId)!)
      ) {
        followed = plan;
        best = n;
      }
    }
    const own = ownOn(date);
    // Each of kcal and protein falls back to the client's own target on its
    // own: a plan with 0 kcal (protein only) still counts the day's calories
    // against the client's own kcal target.
    const planKcal = positive(followed?.targets?.dailyKcal);
    const planProtein = positive(followed?.targets?.proteinG);
    const targetKcal = planKcal ?? positive(own?.dailyKcal);
    const targetProteinG = planProtein ?? positive(own?.proteinG);
    const dayKcal = kcal.has(date) ? kcal.get(date)! : null;
    const dayProtein = protein.has(date) ? protein.get(date)! : null;
    const base = {
      date,
      kcal: dayKcal,
      proteinG: dayProtein,
      followedAssignmentId: followed?.assignmentId ?? null,
      targetKcal,
      targetProteinG,
      targetSource:
        planKcal !== null || planProtein !== null
          ? ("plan" as const)
          : targetKcal !== null || targetProteinG !== null
            ? ("own" as const)
            : null,
    };
    if (input.coachingStart !== null && date < input.coachingStart) {
      out.days.push({ ...base, result: "beforeCoaching", proteinHit: null });
      continue;
    }
    const result = judgeCalorieDay(dayKcal, base.targetKcal);
    const proteinHit = judgeProtein(dayProtein, base.targetProteinG);
    out.days.push({ ...base, result, proteinHit });
    if (result !== "noTarget") {
      out.daysCounted += 1;
      if (result === "on") out.daysOnTarget += 1;
      if (result === "notLogged") out.daysNotLogged += 1;
    }
    if (proteinHit !== null) {
      out.proteinCounted += 1;
      if (proteinHit) out.proteinHitDays += 1;
    }
  }
  return out;
}
