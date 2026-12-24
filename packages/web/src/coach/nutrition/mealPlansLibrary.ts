import { t } from "@persistence/i18n";
import type { CoachSavedMeal, PlanMeal } from "../api/types";
import { kcalText } from "../lib/mealPlans";

/**
 * Library → Meal plans on the web (PER-210, canvas C5a with the C12a table
 * and the C1 "With N clients" pill). Pure helpers, so the copy is tested
 * without a browser.
 */

/** What the search box matches: the name, ignoring case and outer spaces. */
export function matchesQuery(name: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  return q === "" || name.toLowerCase().includes(q);
}

/** C1 pill: "With 3 clients", "With 1 client", or "Not sent yet". */
export function clientsLabel(n: number): string {
  if (n <= 0) return t("webCoachTools:foodLibrary.notSent");
  return t("webCoachTools:foodLibrary.withClients", { count: n });
}

/** How many active clients have the plan now; 0 when the API didn't say. */
export function clientCountOf(
  counts: Readonly<Record<string, number>> | null,
  planId: string,
): number {
  return counts?.[planId] ?? 0;
}

/** C5a side panel, one line per meal: "Porridge oats · Chicken bowl". */
export function mealSummary(meal: Pick<PlanMeal, "items">): string {
  return meal.items.map((i) => i.name).join(" · ");
}

/** "1,218 kcal" for one meal of a saved plan. */
export function mealKcal(meal: Pick<PlanMeal, "totals">): string {
  return `${kcalText(meal.totals.kcal)} kcal`;
}

/**
 * C1 saved-meal subline: "Saved meal · 4 foods" when the API counts the
 * foods (PER-197 `itemCount`), else plain "Saved meal" (an older API).
 */
export function savedMealLine(m: Pick<CoachSavedMeal, "itemCount">): string {
  const saved = t("webCoachTools:foodLibrary.savedMeal");
  if (m.itemCount === undefined) return saved;
  const foods = t("webCoachTools:foodLibrary.foodCount", {
    count: m.itemCount,
  });
  return `${saved} · ${foods}`;
}
