import { Type } from "@sinclair/typebox";
import { schemaResolver, type ServerFieldMap } from "@/lib/form";
import type {
  CoachRecipe,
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

/** One food in the builder, with what one of its servings holds. */
export interface PickedFood {
  key: string;
  kind: "food" | "recipe";
  /** The food's or recipe's id. */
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

/** What the typed amount holds; 0 while the amount isn't a number. */
export function pickedMacros(p: PickedFood): Macros {
  const n = parseAmount(p.amount);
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

/** Editing: the API changes the name, portions and method, not the foods. */
export const editRecipeSchema = Type.Object(recipeFields);

const prepareRecipe = (v: RecipeFormValues) => ({
  name: v.name.trim(),
  portions: parseAmount(v.portions),
  instructions: v.instructions,
  ingredients: v.ingredients.map((i) => ({
    key: i.key,
    id: i.id,
    amount: parseAmount(i.amount),
  })),
});

export const newRecipeResolver = schemaResolver<RecipeFormValues>(
  newRecipeSchema,
  { prepare: prepareRecipe },
);

export const editRecipeResolver = schemaResolver<RecipeFormValues>(
  editRecipeSchema,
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

export const renameSavedMealSchema = Type.Object({ name: mealName });

const prepareMeal = (v: SavedMealFormValues) => ({
  name: v.name.trim(),
  items: v.items.map((i) => ({
    key: i.key,
    id: i.id,
    amount: parseAmount(i.amount),
  })),
});

export const newSavedMealResolver = schemaResolver<SavedMealFormValues>(
  newSavedMealSchema,
  { prepare: prepareMeal },
);

export const renameSavedMealResolver = schemaResolver<SavedMealFormValues>(
  renameSavedMealSchema,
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
      foodId: i.id,
      quantity: parseAmount(i.amount) ?? 0,
      unit: i.unit,
      sortOrder: n,
    })),
  };
}

export function toSavedMealInput(v: SavedMealFormValues): SavedMealInput {
  return {
    name: v.name.trim(),
    items: v.items.map((i, n) => ({
      ...(i.kind === "food" ? { foodId: i.id } : { recipeId: i.id }),
      servings: parseAmount(i.amount) ?? 0,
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
