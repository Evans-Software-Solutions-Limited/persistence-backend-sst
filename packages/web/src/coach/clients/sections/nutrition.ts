import { t } from "@persistence/i18n";
import type {
  CalorieDay,
  CalorieDayResult,
  ClientPlanAssignment,
  ClientTarget,
} from "../../api/types";
import { kcalText } from "../../lib/mealPlans";
import { weekday } from "./lib";

/**
 * PER-219: the K2a Overview "Nutrition" card on the web. Calories only: the
 * figure is days on target out of the days counted, never blended with
 * training (Brad, 3 Dec). Pure, so the numbers are tested without a browser.
 */

/** The chart's box: the canvas' 300 × 70 viewBox, bars on a 56px base. */
export const NUTRITION_CHART = {
  width: 300,
  height: 70,
  base: 56,
  /** The tallest bar or target reaches y = 10. */
  plot: 46,
  bar: 24,
  /** The target tick is 3px wider than the bar on each side. */
  tick: 30,
} as const;

export interface NutritionBar {
  date: string;
  /** "M" (the canvas' day letters). */
  letter: string;
  /** The bar's centre in the viewBox. */
  cx: number;
  /** The bar's height in px; 0 = nothing logged. */
  height: number;
  /** The day's own target as a y in the viewBox; null = no target. */
  targetY: number | null;
  /** on = cyan (within 10%), off = amber (over or under), none = no bar. */
  tone: "on" | "off" | "none";
  /** "Wed, 1,750 of 2,500 kcal, under". */
  label: string;
}

const RESULT_KEY = {
  on: "webCoach:nutritionSection.result.on",
  over: "webCoach:nutritionSection.result.over",
  under: "webCoach:nutritionSection.result.under",
  notLogged: "webCoach:nutritionSection.result.notLogged",
  noTarget: "webCoach:nutritionSection.result.noTarget",
  beforeCoaching: "webCoach:nutritionSection.result.beforeCoaching",
} as const satisfies Record<CalorieDayResult, string>;

/** Each day's calories against that day's own target, oldest first. */
export function nutritionBars(perDay: readonly CalorieDay[]): NutritionBar[] {
  const c = NUTRITION_CHART;
  const top = Math.max(
    1,
    ...perDay.flatMap((d) => [d.kcal ?? 0, d.targetKcal ?? 0]),
  );
  const step = c.width / Math.max(perDay.length, 1);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return perDay.map((d, i) => {
    const day = weekday(d.date);
    const amount =
      d.kcal == null
        ? t("webCoach:nutritionSection.nothingLogged")
        : d.targetKcal == null
          ? t("webCoach:nutritionSection.kcal", { kcal: kcalText(d.kcal) })
          : t("webCoach:nutritionSection.kcalOf", {
              kcal: kcalText(d.kcal),
              target: kcalText(d.targetKcal),
            });
    const tone =
      d.result === "on"
        ? "on"
        : d.result === "over" || d.result === "under"
          ? "off"
          : "none";
    return {
      date: d.date,
      letter: day.charAt(0),
      cx: r1(step * i + step / 2),
      height:
        d.kcal == null || tone === "none" ? 0 : r1((d.kcal / top) * c.plot),
      targetY:
        d.targetKcal == null
          ? null
          : r1(c.base - (d.targetKcal / top) * c.plot),
      tone,
      label: `${day}, ${amount}, ${t(RESULT_KEY[d.result])}`,
    };
  });
}

/** The plans with the client: sent or added, not "Not now". */
export function livePlans(
  assignments: readonly ClientPlanAssignment[],
): ClientPlanAssignment[] {
  return assignments.filter((a) => a.status === "sent" || a.status === "added");
}

/**
 * K2a "Plans": each plan's kcal, then the client's own target for days
 * without a plan. "Training day 2,500 · own 2,400". Null with neither.
 */
export function plansLine(
  assignments: readonly ClientPlanAssignment[],
  target: Pick<ClientTarget, "dailyKcal"> | null,
): string | null {
  const parts = livePlans(assignments).map(
    (a) => `${a.plan.name} ${kcalText(a.plan.totals.kcal)}`,
  );
  if (target)
    parts.push(
      t("webCoach:nutritionSection.ownTarget", {
        kcal: kcalText(target.dailyKcal),
      }),
    );
  return parts.length > 0 ? parts.join(" · ") : null;
}

export interface PlanMealsLogged {
  logged: number;
  expected: number;
  /** "19 / 24"; "None this week" when no plan was eaten from. */
  text: string;
  /** "19 of 24 plan meals logged". */
  label: string;
  /** good = every plan meal logged; low = some missed. */
  tone: "good" | "low" | null;
}

/**
 * K2a "Plan meals logged 19 / 24", summed over the live plans. Null with no
 * live plan, or from a server that doesn't send the count yet.
 */
export function planMealsLogged(
  assignments: readonly ClientPlanAssignment[],
): PlanMealsLogged | null {
  const live = livePlans(assignments);
  if (live.length === 0 || live.some((a) => !a.mealsThisWeek)) return null;
  const logged = live.reduce((n, a) => n + a.mealsThisWeek!.logged, 0);
  const expected = live.reduce((n, a) => n + a.mealsThisWeek!.expected, 0);
  if (expected === 0) {
    return {
      logged,
      expected,
      text: t("webCoach:nutritionSection.noneThisWeek"),
      label: t("webCoach:nutritionSection.noMealsThisWeek"),
      tone: null,
    };
  }
  return {
    logged,
    expected,
    text: `${logged} / ${expected}`,
    label: t("webCoach:nutritionSection.mealsOf", {
      logged,
      count: expected,
    }),
    tone: logged >= expected ? "good" : "low",
  };
}
