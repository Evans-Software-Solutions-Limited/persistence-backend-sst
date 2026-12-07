import type { CalorieDayResult } from "../api/types";

/**
 * PER-205 (C3.2a): the coach's client Nutrition tab additions to
 * `GET /trainers/me/clients/:clientId/meal-plans` (core
 * `nutrition/mealPlans/clientNutrition.ts` and `nutritionWeek.ts`).
 */

/** A coach's targets for one plan sent to one client. */
export interface PlanTargets {
  dailyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface NutritionWeekDay {
  /** `YYYY-MM-DD` in the client's time zone. */
  date: string;
  kcal: number | null;
  proteinG: number | null;
  /** The assignment of the plan followed that day; null = no plan. */
  followedAssignmentId: string | null;
  targetKcal: number | null;
  targetProteinG: number | null;
  targetSource: "plan" | "own" | null;
  result: CalorieDayResult;
  /** null when protein isn't counted that day. */
  proteinHit: boolean | null;
}

/** "What Sam ate · 7 days": yesterday back 6. Calories and protein apart. */
export interface NutritionWeek {
  from: string;
  to: string;
  days: NutritionWeekDay[];
  daysOnTarget: number;
  daysCounted: number;
  daysNotLogged: number;
  proteinHitDays: number;
  proteinCounted: number;
}
