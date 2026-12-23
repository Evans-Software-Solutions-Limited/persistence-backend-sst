import { Type } from "@sinclair/typebox";
import { schemaResolver, type ServerFieldMap } from "@/lib/form";
import type {
  CoachRecipe,
  CoachRecipeDetail,
  CoachSavedMealDetail,
  FoodResult,
  Macros,
  RecipeInput,
  SavedMealInput,
} from "../api/types";
import {
  addMacros,
  amountText,
  foodMacros,
  foodName,
  parseAmount,
  scaleMacros,
  servingSize,
} from "./foodPicking";
import { PORTION_MAX, newKey, recipePortion } from "./mealPlans";

/**
 * The coach's own recipes and saved meals on the web: the same rows the
 * phone saves (`POST /recipes`, `POST /meals`), built from food search. A
 * recipe ingredient is an amount of a food in that food's own unit ("120 g");
 * a saved-meal item is a number of servings of a food or a portions of a
 * recipe. The API works out the totals; the form shows the same sums live.
 *
 * Editing uses the same form and rules as creating: the whole list is sent
 * (`PUT /recipes/:id`, `PUT /meals/:id`) and replaces the stored one.
 */

export const RECIPE_PORTIONS_MAX = 100;
export const LIBRARY_ITEMS_MAX = 50;

export const RECIPE_NAME_MESSAGE = "Give the recipe a name.";
export const MEAL_NAME_MESSAGE = "Give the meal a name.";
export const PORTIONS_MESSAGE = `Portions must be more than 0 and up to ${RECIPE_PORTIONS_MAX}.`;
export const INGREDIENTS_MESSAGE = `Add 1 to ${LIBRARY_ITEMS_MAX} foods.`;
export const QUANTITY_MESSAGE = "Enter an amount more than 0.";
export const SERVINGS_MESSAGE = `Enter more than 0 and up to ${PORTION_MAX}.`;
export const SOURCE_CHANGED_MESSAGE =
  "One of these foods is no longer available. Remove it and try again.";
export const UNAVAILABLE_NAME = "Food no longer available";

/** One food in the builder, with what one of its servings holds. */
export interface PickedFood {
  key: string;
  /**
   * `custom`: a free-text ingredient from a recipe made on the phone (no
   * food, adds nothing to the totals). Kept as it is when editing.
   */
  kind: "food" | "recipe" | "custom";
  /** The food's or recipe's id ("" for a free-text ingredient). */
  id: string;
  name: string;
  /** Recipe: the food's unit ("g"). Saved meal: "serving" / "portion". */
  unit: string;
  /** Recipe: the food's serving size (100 for "per 100 g"). Else 1. */
  per: number;
  /** Macros for `per` of `unit`. */
  macros: Macros;
  /** What the coach typed: grams for a recipe, servings for a meal. */
  amount: string;
  /**
   * Editing: the stored amount and the text it was shown as. `amountText`
   * rounds to 2 dp, so an imported "⅓ cup" (0.333…) shows "0.33"; while the
   * coach leaves that text alone the exact stored value is sent back, so an
   * unchanged list stays unchanged on the server (and keeps its totals).
   */
  stored?: { text: string; value: number };
}

/** The amount to send: the stored one until the coach edits the field. */
export function pickedAmount(p: PickedFood): number | null {
  if (p.stored && p.amount === p.stored.text) return p.stored.value;
  return parseAmount(p.amount);
}

function storedAmount(value: number): Pick<PickedFood, "amount" | "stored"> {
  const text = amountText(value);
  return { amount: text, stored: { text, value } };
}

/** The same amount, written for a new language (see `useRewriteNumbers`). */
export function rewriteAmount(
  p: PickedFood,
  inNewLanguage: (text: string) => string,
): PickedFood {
  return {
    ...p,
    amount: inNewLanguage(p.amount),
    ...(p.stored
      ? { stored: { ...p.stored, text: inNewLanguage(p.stored.text) } }
      : {}),
  };
}

export interface RecipeFormValues {
  name: string;
  portions: string;
  instructions: string;
  ingredients: PickedFood[];
}

export interface SavedMealFormValues {
  name: string;
  items: PickedFood[];
}

/** A food as a recipe ingredient: one serving's amount in its own unit. */
export function ingredientFromFood(f: FoodResult): PickedFood {
  return {
    key: newKey("ing"),
    kind: "food",
    id: f.id,
    name: foodName(f),
    unit: f.servingUnit,
    per: f.servingSize,
    macros: foodMacros(f),
    amount: amountText(f.servingSize),
  };
}

/** A food in a saved meal: one serving. */
export function mealItemFromFood(f: FoodResult): PickedFood {
  return {
    key: newKey("item"),
    kind: "food",
    id: f.id,
    name: foodName(f),
    unit: `× ${servingSize(f)}`,
    per: 1,
    macros: foodMacros(f),
    amount: "1",
  };
}

/** A recipe in a saved meal: one portion. */
export function mealItemFromRecipe(r: CoachRecipe): PickedFood {
  return {
    key: newKey("item"),
    kind: "recipe",
    id: r.id,
    name: r.name,
    unit: "× portion",
    per: 1,
    macros: recipePortion(r),
    amount: "1",
  };
}

const NO_MACROS: Macros = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

/**
 * A stored recipe ingredient, for editing: its food at the stored amount and
 * unit. A food that is gone keeps its id (saving then names it, so the coach
 * can remove it); a free-text one stays free text.
 */
export function ingredientFromDetail(
  ing: CoachRecipeDetail["ingredients"][number],
): PickedFood {
  const base = {
    key: newKey("ing"),
    unit: ing.unit,
    ...storedAmount(ing.quantity),
  };
  if (!ing.foodId) {
    return {
      ...base,
      kind: "custom",
      id: "",
      name: ing.customName ?? "Ingredient",
      per: 1,
      macros: NO_MACROS,
    };
  }
  if (!ing.food) {
    return {
      ...base,
      kind: "food",
      id: ing.foodId,
      name: UNAVAILABLE_NAME,
      per: 1,
      macros: NO_MACROS,
    };
  }
  return {
    ...ingredientFromFood(ing.food),
    ...base,
  };
}

/**
 * A stored saved-meal item, for editing, at its stored servings. An item
 * whose food or recipe was deleted (no id left) adds nothing and is dropped;
 * one whose source can't be read keeps its id, so saving names it.
 */
export function mealItemFromDetail(
  item: CoachSavedMealDetail["items"][number],
): PickedFood | null {
  const amount = storedAmount(item.servings);
  if (item.food) return { ...mealItemFromFood(item.food), ...amount };
  if (item.recipe) {
    return {
      ...mealItemFromRecipe({
        ...item.recipe,
        photoUrl: null,
        source: "manual",
        sourceUrl: null,
        totalProteinG: item.recipe.totalProteinG ?? null,
        totalCarbsG: item.recipe.totalCarbsG ?? null,
        totalFatG: item.recipe.totalFatG ?? null,
      }),
      ...amount,
    };
  }
  const id = item.foodId ?? item.recipeId;
  if (!id) return null;
  return {
    key: newKey("item"),
    kind: item.foodId ? "food" : "recipe",
    id,
    name: UNAVAILABLE_NAME,
    unit: item.foodId ? "× serving" : "× portion",
    per: 1,
    macros: NO_MACROS,
    ...amount,
  };
}

/** What the typed amount holds; 0 while the amount isn't a number. */
export function pickedMacros(p: PickedFood): Macros {
  const n = pickedAmount(p);
  return scaleMacros(p.macros, n && n > 0 && p.per > 0 ? n / p.per : 0);
}

export function pickedTotals(list: PickedFood[]): Macros {
  return addMacros(list.map(pickedMacros));
}

/** One portion of the recipe being built. */
export function perPortion(values: RecipeFormValues): Macros {
  const n = parseAmount(values.portions);
  return scaleMacros(
    pickedTotals(values.ingredients),
    1 / (n && n > 0 ? n : 1),
  );
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

const picked = (message: string, max?: number) =>
  Type.Object({
    key: Type.String(),
    id: Type.String(),
    amount: Type.Number({
      exclusiveMinimum: 0,
      ...(max === undefined ? {} : { maximum: max }),
      errorMessage: message,
    }),
  });

const recipeFields = {
  name: Type.String({ minLength: 1, errorMessage: RECIPE_NAME_MESSAGE }),
  portions: Type.Number({
    exclusiveMinimum: 0,
    maximum: RECIPE_PORTIONS_MAX,
    errorMessage: PORTIONS_MESSAGE,
  }),
  instructions: Type.String(),
};

/** New recipe: a name, portions and at least one food with an amount. */
export const newRecipeSchema = Type.Object({
  ...recipeFields,
  ingredients: Type.Array(picked(QUANTITY_MESSAGE), {
    minItems: 1,
    maxItems: LIBRARY_ITEMS_MAX,
    errorMessage: INGREDIENTS_MESSAGE,
  }),
});

const prepareRecipe = (v: RecipeFormValues) => ({
  name: v.name.trim(),
  portions: parseAmount(v.portions),
  instructions: v.instructions,
  ingredients: v.ingredients.map((i) => ({
    key: i.key,
    id: i.id,
    amount: pickedAmount(i),
  })),
});

export const newRecipeResolver = schemaResolver<RecipeFormValues>(
  newRecipeSchema,
  { prepare: prepareRecipe },
);

const mealName = Type.String({ minLength: 1, errorMessage: MEAL_NAME_MESSAGE });

export const newSavedMealSchema = Type.Object({
  name: mealName,
  items: Type.Array(picked(SERVINGS_MESSAGE, PORTION_MAX), {
    minItems: 1,
    maxItems: LIBRARY_ITEMS_MAX,
    errorMessage: INGREDIENTS_MESSAGE,
  }),
});

const prepareMeal = (v: SavedMealFormValues) => ({
  name: v.name.trim(),
  items: v.items.map((i) => ({
    key: i.key,
    id: i.id,
    amount: pickedAmount(i),
  })),
});

export const newSavedMealResolver = schemaResolver<SavedMealFormValues>(
  newSavedMealSchema,
  { prepare: prepareMeal },
);

// ─── To the API ──────────────────────────────────────────────────────────────

export function toRecipeInput(v: RecipeFormValues): RecipeInput {
  const instructions = v.instructions.trim();
  return {
    name: v.name.trim(),
    servings: parseAmount(v.portions) ?? 1,
    ...(instructions ? { instructions } : {}),
    ingredients: v.ingredients.map((i, n) => ({
      ...(i.kind === "custom" ? { customName: i.name } : { foodId: i.id }),
      quantity: pickedAmount(i) ?? 0,
      unit: i.unit,
      sortOrder: n,
    })),
  };
}

/**
 * `PUT /recipes/:id`: the whole form, as on create. `instructions` is always
 * sent so clearing the method clears it.
 */
export function toRecipeUpdate(v: RecipeFormValues): RecipeInput {
  return { ...toRecipeInput(v), instructions: v.instructions.trim() };
}

export function toSavedMealInput(v: SavedMealFormValues): SavedMealInput {
  return {
    name: v.name.trim(),
    items: v.items.map((i, n) => ({
      ...(i.kind === "food" ? { foodId: i.id } : { recipeId: i.id }),
      servings: pickedAmount(i) ?? 0,
      sortOrder: n,
    })),
  };
}

// ─── The server's refusals → the forms' fields ───────────────────────────────

/** Elysia's 422 schema check (`validation[].path`) → the recipe form. */
export const RECIPE_SERVER_FIELDS: ServerFieldMap<RecipeFormValues> = {
  name: { field: "name", message: RECIPE_NAME_MESSAGE },
  servings: { field: "portions", message: PORTIONS_MESSAGE },
  instructions: { field: "instructions" },
  ingredients: { field: "ingredients", message: INGREDIENTS_MESSAGE },
};

export const MEAL_SERVER_FIELDS: ServerFieldMap<SavedMealFormValues> = {
  name: { field: "name", message: MEAL_NAME_MESSAGE },
  items: { field: "items", message: INGREDIENTS_MESSAGE },
};

/**
 * The routes' own codes: 400 `unresolvable_items` (a food the coach can't
 * use) and 409 `nutrition_source_changed` (a food withdrawn while the form
 * was open). Both are about the list of foods.
 */
export const LIST_ERROR_CODES: Record<string, string> = {
  unresolvable_items: SOURCE_CHANGED_MESSAGE,
  nutrition_source_changed: SOURCE_CHANGED_MESSAGE,
};
