import { t } from "@persistence/i18n";
import { displayLocale, plainNumber } from "@/shared/utils/locale";
import {
  DIETARY_PATTERN_LABELS,
  isDietaryPattern,
  MAX_MEALS_PER_DAY,
  MAX_PLAN_ITEM_SERVINGS,
  MAX_STEER_LENGTH,
  MIN_MEALS_PER_DAY,
  MIN_PLAN_ITEM_SERVINGS,
  recomputePlanMealTotals,
  type MealprintPreferences,
  type NotWantedMeal,
  type PlanDraft,
  type PlanGenerateMealSlot,
  type PlanGeneratedItem,
  type PlanGeneratedMeal,
  type PlanSwapMeal,
  type PlanTarget,
} from "@/domain/models/mealprint";
import type { LogEntryInput, NutritionEntry } from "@/domain/models/nutrition";
import { USER_MEAL_NAME_MAX, type UserMeal } from "@/domain/models/userMeals";
import {
  activeUserMeals,
  defaultUserMealIdForSlot,
  displayDefaultName,
  groupEntriesByUserMeal,
  logTargetForUserMeal,
} from "./userMeals.service";

/**
 * Mealprint's whole-day builder (PER-134, canvas N19–N22): portions, the
 * swap panel's feedback, "Log all today" and its Undo. Pure.
 */

// -- Portions (N19: tap a meal's name for portion 0.25–2) ---------------------

export const MEAL_PORTION_MIN = 0.25;
export const MEAL_PORTION_MAX = 2;
export const MEAL_PORTION_STEP = 0.25;

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * True when every item of `meal` stays inside the server's per-item servings
 * band (0.25–2) at `factor`. The accept call rejects anything outside it, so
 * the stepper stops there.
 */
export function canScalePlanMeal(
  meal: PlanGeneratedMeal,
  factor: number,
): boolean {
  if (factor < MEAL_PORTION_MIN || factor > MEAL_PORTION_MAX) return false;
  return meal.items.every((item) => {
    const servings = round2(item.servings * factor);
    return (
      servings >= MIN_PLAN_ITEM_SERVINGS && servings <= MAX_PLAN_ITEM_SERVINGS
    );
  });
}

/** The meal at `factor` × its generated portion, totals recomputed. */
export function scalePlanMeal(
  meal: PlanGeneratedMeal,
  factor: number,
): PlanGeneratedMeal {
  if (factor === 1) return meal;
  return recomputePlanMealTotals({
    ...meal,
    items: meal.items.map((item) => ({
      ...item,
      servings: round2(item.servings * factor),
    })),
  });
}

/** The draft as the person sees it: each meal at its chosen portion. */
export function applyPlanPortions(
  draft: PlanDraft,
  portions: Readonly<Record<string, number>>,
): PlanDraft {
  return {
    ...draft,
    meals: draft.meals.map((m) => {
      const factor = portions[m.localId] ?? 1;
      return factor === 1 ? m : { ...m, meal: scalePlanMeal(m.meal, factor) };
    }),
  };
}

// -- Your meals in generation (BE-D3) ------------------------------------------

/**
 * Your meals as `plan-generate` takes them: the first six active meals, in
 * order. Null when there are fewer than two (the call then falls back to
 * `mealsPerDay`).
 */
export function mealsForGenerate(
  userMeals: readonly UserMeal[],
): PlanGenerateMealSlot[] | null {
  const meals = activeUserMeals(userMeals)
    .map((m) => ({
      name: m.name.trim().slice(0, USER_MEAL_NAME_MAX),
      logSlot: m.logSlot,
    }))
    .filter((m) => m.name.length > 0)
    .slice(0, MAX_MEALS_PER_DAY);
  return meals.length >= MIN_MEALS_PER_DAY ? meals : null;
}

/** "Breakfast, Lunch, Dinner, Snacks". */
export function userMealNames(userMeals: readonly UserMeal[]): string {
  return activeUserMeals(userMeals)
    .map((m) => displayDefaultName(m.name))
    .join(", ");
}

// -- Swap panel (N20) ----------------------------------------------------------

/**
 * The swap's `steer`: the typed feedback, cut to the server's 200
 * characters. Undefined when there is nothing to say. (The canvas N20 steer
 * chips were dropped, Brad 15 Dec: "No fish" made no sense on breakfast.)
 */
export function swapSteer(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) return undefined;
  return trimmed.slice(0, MAX_STEER_LENGTH);
}

/** Meals already shown, in the shape `notWantedMeals` takes. */
export function notWantedFrom(
  meals: readonly (PlanSwapMeal | PlanGeneratedMeal)[],
): NotWantedMeal[] {
  return meals.map((meal) => ({
    name: meal.name,
    ingredients: meal.items.map((item) => item.name),
  }));
}

/** Within ±40 kcal of the current meal the difference is grey, else amber. */
export const SWAP_DELTA_QUIET_KCAL = 40;

/** "+12 kcal", "−40 kcal", "±0 kcal" (canvas N20). */
export function kcalDeltaLabel(delta: number): string {
  const d = Math.round(delta);
  const sign = d > 0 ? "+" : d < 0 ? "−" : "±";
  return `${sign}${Math.abs(d)} kcal`;
}

// -- Log all today (N22) ------------------------------------------------------

/** The meal of Your meals a generated meal goes into. */
export function userMealForGeneratedMeal(
  meal: PlanGeneratedMeal,
  userMeals: readonly UserMeal[],
): UserMeal | null {
  const active = activeUserMeals(userMeals);
  const label = meal.label?.trim().toLowerCase();
  if (label) {
    const byName = active.find((m) => m.name.trim().toLowerCase() === label);
    if (byName) return byName;
  }
  const id = defaultUserMealIdForSlot(active, meal.logSlot);
  return active.find((m) => m.id === id) ?? null;
}

export type LogAllRow = {
  localId: string;
  /** The person's meal ("Breakfast"). */
  mealName: string;
  /** The dish ("Protein oats with berries"). */
  dish: string;
  kcal: number;
  /** True when that meal already had food today, so it was left alone. */
  skipped: boolean;
};

export type LogAllPlan = {
  rows: LogAllRow[];
  /** One entry per item of every meal that is logged. */
  inputs: LogEntryInput[];
};

/**
 * What "Log all today" does: every meal of the day goes into its meal in
 * today's Log, except meals that already have food, which are skipped. Each
 * item is logged by reference (the server re-derives macros); the macros sent
 * are only the phone's optimistic fallback, for the whole portion.
 */
export function planLogAll(
  draft: PlanDraft,
  userMeals: readonly UserMeal[],
  todayEntries: readonly NutritionEntry[],
  loggedAt: string,
): LogAllPlan {
  const groups = groupEntriesByUserMeal(todayEntries, userMeals);
  const withFood = new Set(
    groups.filter((g) => g.entries.length > 0).map((g) => g.meal.id),
  );
  const rows: LogAllRow[] = [];
  const inputs: LogEntryInput[] = [];
  for (const { localId, meal } of draft.meals) {
    const target = userMealForGeneratedMeal(meal, userMeals);
    const mealName = target?.name ?? meal.label ?? meal.name;
    const skipped = target !== null && withFood.has(target.id);
    rows.push({ localId, mealName, dish: meal.name, kcal: meal.kcal, skipped });
    if (skipped) continue;
    const where = target
      ? logTargetForUserMeal(target)
      : { mealSlot: meal.logSlot };
    for (const item of meal.items) {
      const ref =
        item.kind === "recipe"
          ? { recipeId: item.candidateId }
          : item.kind === "meal"
            ? { mealId: item.candidateId }
            : { foodId: item.candidateId };
      inputs.push({
        ...ref,
        ...where,
        servings: item.servings,
        kcal: Math.round(item.kcal * item.servings),
        proteinG: round2(item.proteinG * item.servings),
        carbsG: round2(item.carbsG * item.servings),
        fatG: round2(item.fatG * item.servings),
        customName: item.name,
        loggedAt,
      });
    }
  }
  return { rows, inputs };
}

/** "Breakfast and Snacks", "Breakfast, Lunch and Snacks". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return t("fuel:mealprint.list.and", {
    head: names.slice(0, -1).join(", "),
    last: names[names.length - 1]!,
  });
}

const sameEntry = (a: NutritionEntry, b: NutritionEntry) =>
  a.foodId === b.foodId &&
  a.recipeId === b.recipeId &&
  a.mealId === b.mealId &&
  a.mealSlot === b.mealSlot &&
  a.servings === b.servings &&
  a.loggedAt === b.loggedAt;

/**
 * The ids to delete for Undo. An entry keeps its local id until it syncs,
 * then takes the server's id (in the cache, or on a fresh read). So each
 * logged entry is found by id, else by the same food, meal, servings and
 * time among entries that weren't in the day before "Log all today".
 */
export function resolveLoggedEntryIds(
  before: ReadonlySet<string>,
  logged: readonly NutritionEntry[],
  current: readonly NutritionEntry[],
): string[] {
  const claimed = new Set<string>();
  const ids: string[] = [];
  for (const entry of logged) {
    const match =
      current.find((c) => c.id === entry.id && !claimed.has(c.id)) ??
      current.find(
        (c) => !before.has(c.id) && !claimed.has(c.id) && sameEntry(c, entry),
      );
    if (!match) continue;
    claimed.add(match.id);
    ids.push(match.id);
  }
  return ids;
}

// -- N15 Whole day ---------------------------------------------------------------

/**
 * "Vegetarian · 2 allergens avoided · 3 disliked" for the Food preferences
 * row, or null when nothing is set. Unlike `summarisePreferences` it leaves
 * out meals a day (a day now uses Your meals) and cooking (its own row).
 */
export function preferencesLine(
  preferences: MealprintPreferences | null,
): string | null {
  if (preferences === null) return null;
  const parts: string[] = [];
  const patterns = (preferences.dietaryPatterns ?? []).filter(isDietaryPattern);
  if (patterns.length > 0) {
    parts.push(joinNames(patterns.map((p) => DIETARY_PATTERN_LABELS[p])));
  }
  const allergens = (preferences.avoidAllergens ?? []).length;
  if (allergens > 0) {
    parts.push(t("fuel:safety.allergensAvoided", { count: allergens }));
  }
  const dislikes = (preferences.avoidFoods ?? []).length;
  if (dislikes > 0) {
    parts.push(t("fuel:mealprint.disliked", { count: dislikes }));
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

// -- Amounts (staging review, 11 Dec) ------------------------------------------

/** Units shown as a whole number (there is no point in "82.5 g"). */
const WHOLE_UNITS = new Set(["g", "gram", "grams", "ml"]);
/** Units weighed or measured, shown as given ("80 g", "0.25 kg"). */
const MEASURE_UNITS = new Set([
  ...WHOLE_UNITS,
  "kg",
  "l",
  "oz",
  "lb",
  "cl",
  "dl",
]);
/** Count units the server sends for a recipe or saved meal. */
const COUNT_KEYS = {
  serving: "fuel:count.servings",
  portion: "fuel:count.portions",
} as const;

/**
 * How much of an item the meal uses, from the server's per-serving amount ×
 * the item's servings: "80 g", "1.5 servings", "2 slice". Null when the server
 * sent no amount (a server from before 11 Dec).
 */
export function planItemAmount(
  item: Pick<PlanGeneratedItem, "servings" | "servingQuantity" | "servingUnit">,
): string | null {
  const quantity = item.servingQuantity;
  const unit = item.servingUnit?.trim();
  if (quantity === undefined || !unit || !(quantity > 0)) return null;
  const total = item.servings * quantity;
  const key = unit.toLowerCase();
  if (MEASURE_UNITS.has(key)) {
    const n = WHOLE_UNITS.has(key) ? Math.round(total) : round2(total);
    return `${n.toLocaleString(displayLocale("en-GB"))} ${unit}`;
  }
  const n = round2(total);
  if (key === "serving" || key === "portion") {
    return t(COUNT_KEYS[key], { count: n, number: plainNumber(n) });
  }
  return `${plainNumber(n)} ${unit}`;
}

export type MealIngredient = { name: string; amount: string | null };

/**
 * Each item of a meal with how much of it the meal uses. Without an amount
 * from the server it falls back to "×1.5" (nothing for one serving).
 */
export function mealIngredients(
  meal: Pick<PlanGeneratedMeal, "items">,
): MealIngredient[] {
  return meal.items.map((item) => ({
    name: item.name,
    amount:
      planItemAmount(item) ??
      (item.servings === 1 ? null : `×${plainNumber(round2(item.servings))}`),
  }));
}

/** "Oats 80 g · Whey 30 g" (or "Oats · whey ×1.5") — a meal's items in one line. */
export function mealItemsLine(meal: Pick<PlanGeneratedMeal, "items">): string {
  return mealIngredients(meal)
    .map(({ name, amount }) => (amount === null ? name : `${name} ${amount}`))
    .join(" · ");
}

/** A meal's protein, carbs and fat in whole grams. */
export type MealMacroGrams = {
  readonly proteinG: number;
  readonly carbsG: number;
  readonly fatG: number;
};

/**
 * A meal's macros for its row (Brad, 15 Dec: "each meal has calories but not
 * the macros"). The server's verified meal totals when present; otherwise the
 * sum of its items (per-serving macros × servings); null when neither is
 * known, so the row shows kcal alone rather than a made-up zero.
 */
export function mealMacroGrams(
  meal: Pick<PlanGeneratedMeal, "items"> &
    Partial<Pick<PlanGeneratedMeal, "proteinG" | "carbsG" | "fatG">>,
): MealMacroGrams | null {
  const known = (n: unknown): n is number =>
    typeof n === "number" && Number.isFinite(n);
  if (known(meal.proteinG) && known(meal.carbsG) && known(meal.fatG)) {
    return {
      proteinG: Math.round(meal.proteinG),
      carbsG: Math.round(meal.carbsG),
      fatG: Math.round(meal.fatG),
    };
  }
  const items = meal.items ?? [];
  if (
    items.length === 0 ||
    !items.every(
      (i) =>
        known(i.servings) &&
        known(i.proteinG) &&
        known(i.carbsG) &&
        known(i.fatG),
    )
  ) {
    return null;
  }
  const sum = (pick: (i: PlanGeneratedItem) => number) =>
    Math.round(items.reduce((acc, i) => acc + pick(i) * i.servings, 0));
  return {
    proteinG: sum((i) => i.proteinG),
    carbsG: sum((i) => i.carbsG),
    fatG: sum((i) => i.fatG),
  };
}

/** A macro further than this from its target is called out (the server's band). */
export const MACRO_MISS_TOLERANCE = 0.1;

/**
 * "Protein 22 g under · Fat 9 g over" — the macros a day misses by more than
 * ±10%, or null when every macro is inside it. Shown under the totals so the
 * person can see the plan's achieved-vs-target at a glance (staging review,
 * 11 Dec: "stuck to calories better, not quite on the macros").
 */
export function macroMissLine(
  totals: PlanTarget,
  target: PlanTarget,
): string | null {
  const parts: string[] = [];
  const check = (
    macro: "protein" | "carbs" | "fat",
    actual: number,
    want: number,
  ) => {
    if (!(want > 0)) return;
    const diff = actual - want;
    if (Math.abs(diff) <= want * MACRO_MISS_TOLERANCE) return;
    parts.push(
      t(
        diff > 0
          ? "fuel:mealprint.delta.macroOver"
          : "fuel:mealprint.delta.macroUnder",
        {
          label: t(`fuel:macro.${macro}`),
          grams: Math.round(Math.abs(diff)),
        },
      ),
    );
  };
  check("protein", totals.proteinG, target.proteinG);
  check("carbs", totals.carbsG, target.carbsG);
  check("fat", totals.fatG, target.fatG);
  return parts.length > 0 ? parts.join(" · ") : null;
}
