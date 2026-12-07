import type {
  CoachCalorieAdherence,
  CoachClientTarget,
  CoachPlanAssignment,
} from "@/domain/models/coachMealPlans";
import type { NutritionPlan, PlanMacros } from "@/domain/models/nutritionPlans";
import type { NutritionTarget } from "@/domain/models/nutrition";

/**
 * Coach meal plans (PER-135, canvas C1 / C3.2). Pure copy and numbers for
 * the coach's library, editor and the client's Nutrition tab.
 */

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** "2,476" */
export function kcalText(n: number): string {
  return Math.round(n).toLocaleString("en-GB");
}

/** "186P 294C 63F" */
export function macroLine(m: Omit<PlanMacros, "kcal">): string {
  return `${Math.round(m.proteinG)}P ${Math.round(m.carbsG)}C ${Math.round(m.fatG)}F`;
}

/** C2 row: "5 meals · 186P 294C 63F". */
export function librarySubline(plan: NutritionPlan): string {
  return `${plural(plan.meals.length, "meal", "meals")} · ${macroLine(plan.totals)}`;
}

/**
 * PER-197 (canvas C1): the library row's pill. "With 3 clients" (violet) for
 * a plan clients have now, "Not sent yet" (grey) for one nobody has.
 */
export function clientsPill(count: number | undefined): {
  text: string;
  sent: boolean;
} {
  const n = count ?? 0;
  if (n <= 0) return { text: "Not sent yet", sent: false };
  return { text: `With ${plural(n, "client", "clients")}`, sent: true };
}

/** C3.2b row: "5 meals · 2,476 planned". */
export function plannedLine(plan: NutritionPlan): string {
  return `${plural(plan.meals.length, "meal", "meals")} · ${kcalText(plan.totals.kcal)} planned`;
}

/**
 * PER-155 (Brad, 29 Nov): a plan with the client reads "Assigned", never
 * when it was sent or whether it was opened.
 */
export const ASSIGNED = "Assigned";

/** What the client has done with a plan; `tone` picks the pill. */
export function assignmentStatus(
  a: Pick<CoachPlanAssignment, "status" | "usedDays">,
  clientFirst: string,
): { text: string; tone: "done" | "waiting" | "paused" } {
  if (a.status === "added") {
    return {
      text:
        a.usedDays > 0
          ? `In ${clientFirst}’s plans · used ${plural(a.usedDays, "day", "days")}`
          : `In ${clientFirst}’s plans`,
      tone: "done",
    };
  }
  if (a.status === "dismissed") {
    return { text: `${clientFirst} chose Not now`, tone: "paused" };
  }
  // Sent, not yet added or dismissed: no sent time, no opened wording.
  return { text: ASSIGNED, tone: "waiting" };
}

export function loggedThisWeek(list: readonly CoachPlanAssignment[]): number {
  return list.reduce((n, a) => n + a.loggedThisWeek, 0);
}

/** "5 of 7 days on target · 1 not logged" (PER-114). */
export function calorieLine(c: CoachCalorieAdherence | null): string | null {
  if (!c || c.daysCounted === 0) return null;
  const base = `${c.daysOnTarget} of ${plural(c.daysCounted, "day", "days")} on target`;
  return c.daysNotLogged > 0 ? `${base} · ${c.daysNotLogged} not logged` : base;
}

/** Who set the target: this coach, the client, or another of their coaches. */
export function targetSetBy(
  setByUserId: string | null,
  coachId: string | null,
  clientId: string,
  clientFirst: string,
): string {
  if (setByUserId && setByUserId === coachId) return "Set by you";
  if (!setByUserId || setByUserId === clientId) {
    return `${clientFirst}’s own target`;
  }
  return "Set by another coach";
}

/** The client's target in the shape the plan ring compares with. */
export function asNutritionTarget(
  t: CoachClientTarget | null,
  clientId: string,
): NutritionTarget | null {
  if (!t) return null;
  return {
    userId: clientId,
    dailyKcal: t.dailyKcal,
    proteinG: t.proteinG,
    carbsG: t.carbsG,
    fatG: t.fatG,
    waterCups: 0,
    preset: null,
    setByUserId: t.setByUserId,
    setByName: null,
    updatedAt: null,
  };
}

/** "Sam" from "Sam Patel". */
export function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] || "your client";
}
