import {
  currentLanguage,
  formatNumber,
  t,
  translator,
} from "@persistence/i18n";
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

/** "5 meals". */
export function mealCount(count: number): string {
  return t("coach:words.meals", { count });
}

/** "2,476" */
export function kcalText(n: number): string {
  return formatNumber(Math.round(n), currentLanguage());
}

/** "186P 294C 63F" */
export function macroLine(m: Omit<PlanMacros, "kcal">): string {
  return t("coach:plans.macros", {
    protein: Math.round(m.proteinG),
    carbs: Math.round(m.carbsG),
    fat: Math.round(m.fatG),
  });
}

/** C2 row: "5 meals · 186P 294C 63F". */
export function librarySubline(plan: NutritionPlan): string {
  return `${mealCount(plan.meals.length)} · ${macroLine(plan.totals)}`;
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
  if (n <= 0) return { text: t("coach:plans.notSentYet"), sent: false };
  return { text: t("coach:plans.withClients", { count: n }), sent: true };
}

/** C3.2b row: "5 meals · 2,476 planned". */
export function plannedLine(plan: NutritionPlan): string {
  return `${mealCount(plan.meals.length)} · ${t("coach:plans.planned", { kcal: kcalText(plan.totals.kcal) })}`;
}

/**
 * PER-155: the plan editor's "Assigned" line (C1b). The client's Nutrition
 * tab now says when it was sent and whether it was opened (PER-191).
 */
export const ASSIGNED = translator("en")("coach:plans.assigned");

/** "Assigned", in the language on screen. */
export function assignedLabel(): string {
  return t("coach:plans.assigned");
}

/**
 * PER-191 (C3.2b, the canvas over PER-155's "Assigned"): "Sent today",
 * "Sent yesterday", "Sent 2 days ago", in the phone's days.
 */
export function sentAgo(sentAt: string, now: Date = new Date()): string {
  const sent = new Date(sentAt);
  if (Number.isNaN(sent.getTime())) return t("coach:plans.sent");
  const day = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.max(0, Math.round((day(now) - day(sent)) / 86_400_000));
  if (days === 0) return t("coach:plans.sentToday");
  if (days === 1) return t("coach:plans.sentYesterday");
  return t("coach:plans.sentDaysAgo", { count: days });
}

/** What the client has done with a plan; `tone` picks the pill. */
export function assignmentStatus(
  a: Pick<CoachPlanAssignment, "status" | "usedDays"> &
    Partial<Pick<CoachPlanAssignment, "sentAt" | "openedAt">>,
  clientFirst: string,
  now: Date = new Date(),
): { text: string; tone: "done" | "waiting" | "paused" } {
  if (a.status === "added") {
    return {
      text:
        a.usedDays > 0
          ? t("coach:plans.inPlansUsed", {
              name: clientFirst,
              count: a.usedDays,
            })
          : t("coach:plans.inPlans", { name: clientFirst }),
      tone: "done",
    };
  }
  if (a.status === "dismissed") {
    return {
      text: t("coach:plans.choseNotNow", { name: clientFirst }),
      tone: "paused",
    };
  }
  // Sent, not yet added or dismissed: "Sent 2 days ago · not opened". An
  // older server sends no `openedAt`, so the row says only when.
  const sent = a.sentAt ? sentAgo(a.sentAt, now) : t("coach:plans.sent");
  if (a.openedAt === undefined) return { text: sent, tone: "waiting" };
  return {
    text: a.openedAt
      ? t("coach:plans.opened", { sent })
      : t("coach:plans.notOpened", { sent }),
    tone: "waiting",
  };
}

/**
 * PER-191 (C3.2b's Plan column): each day's plan name, from the days the
 * client ate from each plan this week. Two plans on one day read
 * "Training day, Rest day". Null when no plan says (an older server).
 */
export function planDayNames(
  list: readonly Pick<CoachPlanAssignment, "plan" | "daysThisWeek">[],
): Record<string, string> | null {
  if (!list.some((a) => Array.isArray(a.daysThisWeek))) return null;
  const out: Record<string, string> = {};
  for (const a of list) {
    for (const d of a.daysThisWeek ?? []) {
      out[d] = out[d] ? `${out[d]}, ${a.plan.name}` : a.plan.name;
    }
  }
  return out;
}

export function loggedThisWeek(list: readonly CoachPlanAssignment[]): number {
  return list.reduce((n, a) => n + a.loggedThisWeek, 0);
}

/** "5 of 7 days on target · 1 not logged" (PER-114). */
export function calorieLine(c: CoachCalorieAdherence | null): string | null {
  if (!c || c.daysCounted === 0) return null;
  const base = t("coach:plans.daysOnTarget", {
    done: c.daysOnTarget,
    count: c.daysCounted,
  });
  return c.daysNotLogged > 0
    ? t("coach:plans.daysNotLogged", { days: base, number: c.daysNotLogged })
    : base;
}

/** Who set the target: this coach, the client, or another of their coaches. */
export function targetSetBy(
  setByUserId: string | null,
  coachId: string | null,
  clientId: string,
  clientFirst: string,
): string {
  if (setByUserId && setByUserId === coachId) return t("coach:plans.setByYou");
  if (!setByUserId || setByUserId === clientId) {
    return t("coach:plans.ownTarget", { name: clientFirst });
  }
  return t("coach:plans.otherCoach");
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
  return (name ?? "").trim().split(/\s+/)[0] || t("coach:words.yourClient");
}
