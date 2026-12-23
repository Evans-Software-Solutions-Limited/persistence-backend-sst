import type {
  Food,
  Meal,
  MealItemRecipe,
  Recipe,
} from "@/domain/models/nutrition";
import { t } from "@persistence/i18n";
import { plainNumber } from "@/shared/utils/locale";
import { translatedUnitCount } from "./nutrition.service";
import { servingScaleFactor, toGrams } from "./units";

/**
 * Ingredient rows for the N13 meal and recipe pages (PER-177): each with its
 * name, kcal, macros line ("46g C · 1.2g F · 8.9g P") and amount. Macros
 * follow the server's own maths (`materialiseMealTotals` for meal items,
 * `servingScaleFactor` for recipe ingredients), so the rows add up to the
 * stored totals.
 */

export type IngredientRowVM = {
  id: string;
  name: string;
  kcal: number | null;
  macros: string | null;
  amount: string;
};

type Macros = { kcal: number; carbsG: number; fatG: number; proteinG: number };

/** One decimal, without a trailing ".0": 46 → "46", 1.24 → "1.2". */
export function formatQuantity(n: number): string {
  return plainNumber(Math.round(n * 10) / 10);
}

export function formatMacrosLine(m: Macros): string {
  return t("fuel:mealsService.macros", {
    carbs: formatQuantity(m.carbsG),
    fat: formatQuantity(m.fatG),
    protein: formatQuantity(m.proteinG),
  });
}

/** Units read as written ("36 g", "2 tbsp"); count words take a plural. */
const UNCOUNTED_UNITS = new Set([
  "g",
  "kg",
  "mg",
  "ml",
  "l",
  "oz",
  "lb",
  "lbs",
  "tsp",
  "tbsp",
  "fl oz",
  "cl",
  "dl",
]);

export function formatAmount(quantity: number, unit: string): string {
  const q = formatQuantity(quantity);
  const u = unit.trim();
  if (!u) return q;
  const translated = translatedUnitCount(Math.round(quantity * 10) / 10, u);
  if (translated !== null) return translated;
  const plural =
    quantity !== 1 &&
    !UNCOUNTED_UNITS.has(u.toLowerCase()) &&
    toGrams(1, u) === null &&
    !/s$/i.test(u) &&
    /^[a-z ]+$/i.test(u);
  if (!plural) return `${q} ${u}`;
  return `${q} ${u}${/(ch|sh|x)$/i.test(u) ? "es" : "s"}`;
}

function scaled(m: Macros, factor: number): Macros {
  return {
    kcal: m.kcal * factor,
    carbsG: m.carbsG * factor,
    fatG: m.fatG * factor,
    proteinG: m.proteinG * factor,
  };
}

function row(
  id: string,
  name: string,
  amount: string,
  m: Macros | null,
): IngredientRowVM {
  return {
    id,
    name,
    amount,
    kcal: m ? Math.round(m.kcal) : null,
    macros: m ? formatMacrosLine(m) : null,
  };
}

export type MealIngredientLookups = {
  food: (id: string) => Food | null;
  recipe: (id: string) => MealItemRecipe | null;
};

/**
 * A meal's items, in order. A food item is the food's per-serving macros ×
 * servings; a recipe item is the recipe's per-serving macros × servings.
 * An item whose food / recipe can't be found is left out.
 */
export function mealIngredientRows(
  meal: Meal,
  lookups: MealIngredientLookups,
): IngredientRowVM[] {
  const rows: IngredientRowVM[] = [];
  const items = meal.items.slice().sort((a, b) => a.sortOrder - b.sortOrder);
  for (const item of items) {
    const food =
      item.food ?? (item.foodId ? lookups.food(item.foodId) : null) ?? null;
    if (food) {
      rows.push(
        row(
          item.id,
          food.name,
          formatAmount(item.servings * food.servingSize, food.servingUnit),
          scaled(food, item.servings),
        ),
      );
      continue;
    }
    const recipe =
      item.recipe ??
      (item.recipeId ? lookups.recipe(item.recipeId) : null) ??
      null;
    if (recipe) {
      const div = recipe.servings > 0 ? recipe.servings : 1;
      const known = recipe.totalKcal !== null;
      rows.push(
        row(
          item.id,
          recipe.name,
          t("fuel:count.servings", {
            count: item.servings,
            number: formatQuantity(item.servings),
          }),
          known
            ? scaled(
                {
                  kcal: recipe.totalKcal ?? 0,
                  carbsG: recipe.totalCarbsG ?? 0,
                  fatG: recipe.totalFatG ?? 0,
                  proteinG: recipe.totalProteinG ?? 0,
                },
                item.servings / div,
              )
            : null,
        ),
      );
    }
  }
  return rows;
}

/**
 * A recipe's ingredients, as written (whole-recipe amounts). kcal and macros
 * show when the linked food is in the food cache; otherwise only the name and
 * amount.
 */
export function recipeIngredientRows(
  recipe: Recipe,
  food: (id: string) => Food | null,
): IngredientRowVM[] {
  return recipe.ingredients
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((ing) => {
      const f = ing.foodId ? food(ing.foodId) : null;
      const name =
        f?.name ?? ing.customName ?? t("fuel:mealsService.ingredient");
      const macros = f
        ? scaled(
            f,
            servingScaleFactor(
              ing.quantity,
              ing.unit,
              f.servingSize,
              f.servingUnit,
            ),
          )
        : null;
      return row(ing.id, name, formatAmount(ing.quantity, ing.unit), macros);
    });
}

/** Turn a cached full recipe into the summary a meal item carries. */
export function toMealItemRecipe(r: Recipe): MealItemRecipe {
  return {
    id: r.id,
    name: r.name,
    servings: r.servings,
    totalKcal: r.totalKcal,
    totalProteinG: r.totalProteinG,
    totalCarbsG: r.totalCarbsG,
    totalFatG: r.totalFatG,
  };
}

/**
 * PER-177: `GET /meals` (the list) omits items, so a list write must not wipe
 * the item detail `GET /meals/:id` cached. A meal whose list payload has no
 * items keeps the cached copy's items (and their food / recipe); every other
 * field comes from the list. A payload that carries items wins, and a detail
 * write (`cacheMeal`) still replaces items outright.
 */
export function keepCachedMealItems(
  incoming: readonly Meal[],
  cached: readonly Meal[],
): Meal[] {
  const cachedById = new Map(cached.map((m) => [m.id, m]));
  return incoming.map((m) => {
    if (m.items.length > 0) return m;
    const prev = cachedById.get(m.id);
    return prev && prev.items.length > 0 ? { ...m, items: prev.items } : m;
  });
}
