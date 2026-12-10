import type {
  Food,
  MealItem,
  MealItemInput,
  Recipe,
  RecipeIngredient,
  RecipeIngredientInput,
} from "@/domain/models/nutrition";
import { scaleFoodMacros, scaleRecipeMacros } from "./nutrition.service";

/**
 * Editing a recipe or a saved meal (`PUT /recipes/:id`, `PUT /meals/:id`).
 * The phone sends the whole form, the same body the coach web sends, and the
 * server replaces the stored list. These mirror the server's rules
 * (`RecipeRepository.update` / `MealRepository.update` in core) so the
 * optimistic copy the phone shows is what the server will store.
 */

export type MacroTotals = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

/** The same ingredients, in the same order, field for field. */
export function sameRecipeIngredients(
  stored: readonly RecipeIngredient[],
  next: readonly RecipeIngredientInput[],
): boolean {
  if (stored.length !== next.length) return false;
  const a = stored.slice().sort((x, y) => x.sortOrder - y.sortOrder);
  const b = next.slice().sort((x, y) => x.sortOrder - y.sortOrder);
  return a.every(
    (row, i) =>
      (row.foodId ?? null) === (b[i].foodId ?? null) &&
      (row.customName ?? null) === (b[i].customName ?? null) &&
      row.quantity === b[i].quantity &&
      row.unit === b[i].unit &&
      row.sortOrder === b[i].sortOrder,
  );
}

/** The same items, in the same order, field for field. */
export function sameMealItems(
  stored: readonly MealItem[],
  next: readonly MealItemInput[],
): boolean {
  if (stored.length !== next.length) return false;
  const a = stored.slice().sort((x, y) => x.sortOrder - y.sortOrder);
  const b = next.slice().sort((x, y) => x.sortOrder - y.sortOrder);
  return a.every(
    (row, i) =>
      (row.foodId ?? null) === (b[i].foodId ?? null) &&
      (row.recipeId ?? null) === (b[i].recipeId ?? null) &&
      row.servings === b[i].servings &&
      row.sortOrder === b[i].sortOrder,
  );
}

/**
 * A recipe's totals after an edit, by the server's rule: a whole-recipe total
 * the person was shown (`providedTotals`) wins; else a changed list takes the
 * total of its linked foods (`derived`); else the stored totals stay, so an
 * imported or AI-estimated total survives a rename.
 */
export function editedRecipeTotals(
  recipe: Pick<
    Recipe,
    "ingredients" | "totalKcal" | "totalProteinG" | "totalCarbsG" | "totalFatG"
  >,
  ingredients: readonly RecipeIngredientInput[],
  providedTotals: MacroTotals | undefined,
  derived: MacroTotals,
): {
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
} {
  if (providedTotals) return providedTotals;
  if (!sameRecipeIngredients(recipe.ingredients, ingredients)) return derived;
  return {
    kcal: recipe.totalKcal,
    proteinG: recipe.totalProteinG,
    carbsG: recipe.totalCarbsG,
    fatG: recipe.totalFatG,
  };
}

/**
 * A saved meal's totals from its items, as the server materialises them: a
 * food item is its per-serving macros × servings, a recipe item its
 * per-portion macros × servings. A source not in the cache adds 0 here (the
 * server's answer replaces this once the edit syncs).
 */
export function mealItemsTotals(
  items: readonly MealItemInput[],
  getFood: (foodId: string) => Food | null | undefined,
  getRecipe: (recipeId: string) => Recipe | null | undefined,
): MacroTotals {
  return items.reduce<MacroTotals>(
    (acc, it) => {
      const food = it.foodId ? getFood(it.foodId) : null;
      const recipe = !food && it.recipeId ? getRecipe(it.recipeId) : null;
      const m = food
        ? scaleFoodMacros(food, it.servings)
        : recipe
          ? scaleRecipeMacros(recipe, it.servings)
          : { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
      return {
        kcal: acc.kcal + m.kcal,
        proteinG: acc.proteinG + m.proteinG,
        carbsG: acc.carbsG + m.carbsG,
        fatG: acc.fatG + m.fatG,
      };
    },
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
}
