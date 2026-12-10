import { and, eq, desc, inArray } from "drizzle-orm";
import {
  foods,
  recipes,
  recipeIngredients,
  type Recipe,
  type RecipeIngredient,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type {
  IngredientInput,
  MacroTotals,
} from "../recipes/services/materialiseMacros";
import {
  NutritionSourceUnavailableError,
  recipeNutritionDataIsUsable,
} from "./nutritionDataValidity";
import {
  toFoodDTO,
  usableFoodForUserCondition,
  type FoodDTO,
} from "./foodRepository";
import type { DbOrTx } from "./personalRecordsRepository";
import { retotalMealsWithRecipe } from "./mealRepository";

export type RecipeIngredientDTO = {
  id: string;
  foodId: string | null;
  customName: string | null;
  quantity: number;
  unit: string;
  sortOrder: number;
  /**
   * The linked food, so an editor can show and re-total each ingredient. Set
   * only by `getDetail` (`GET /recipes/:id`); null when the food is gone or
   * not usable by the caller.
   */
  food?: FoodDTO | null;
};

export type RecipeDTO = {
  id: string;
  userId: string;
  name: string;
  photoUrl: string | null;
  servings: number;
  instructions: string | null;
  source: string;
  sourceUrl: string | null;
  totalKcal: number | null;
  totalProteinG: number | null;
  totalCarbsG: number | null;
  totalFatG: number | null;
  /** Design D (PER-118): set on a copy shared by a coach or made by Duplicate. */
  sourceRecipeId: string | null;
  sharedByUserId: string | null;
  ingredients: RecipeIngredientDTO[];
};

export type CreateRecipeInput = {
  name: string;
  photoUrl?: string | null;
  servings: number;
  instructions?: string | null;
  source?: string;
  sourceUrl?: string | null;
  ingredients: IngredientInput[];
};

export type UpdateRecipeInput = Partial<
  Pick<
    CreateRecipeInput,
    "name" | "photoUrl" | "servings" | "instructions" | "ingredients"
  >
>;

const TOTAL_KEYS = [
  "totalKcal",
  "totalProteinG",
  "totalCarbsG",
  "totalFatG",
] as const;

const numOrNull = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);

function toIngredientDTO(row: RecipeIngredient): RecipeIngredientDTO {
  return {
    id: row.id,
    foodId: row.foodId,
    customName: row.customName,
    quantity: Number(row.quantity),
    unit: row.unit,
    sortOrder: row.sortOrder,
  };
}

function toRecipeDTO(row: Recipe, ingredients: RecipeIngredient[]): RecipeDTO {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    photoUrl: row.photoUrl,
    servings: Number(row.servings),
    instructions: row.instructions,
    source: row.source,
    sourceUrl: row.sourceUrl,
    totalKcal: numOrNull(row.totalKcal),
    totalProteinG: numOrNull(row.totalProteinG),
    totalCarbsG: numOrNull(row.totalCarbsG),
    totalFatG: numOrNull(row.totalFatG),
    sourceRecipeId: row.sourceRecipeId ?? null,
    sharedByUserId: row.sharedByUserId ?? null,
    ingredients: ingredients
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(toIngredientDTO),
  };
}

/**
 * Lock the linked foods (`FOR SHARE`) and fail closed when one is no longer
 * usable by `userId` — a food withdrawn between the route's lookup and the
 * write (`nutrition_source_changed`).
 */
async function lockUsableFoods(
  tx: DbOrTx,
  userId: string,
  ingredients: IngredientInput[],
): Promise<void> {
  const foodIds = [
    ...new Set(
      ingredients
        .map((ingredient) => ingredient.foodId)
        .filter((id): id is string => id != null),
    ),
  ];
  if (foodIds.length === 0) return;
  const usable = await tx
    .select({ id: foods.id })
    .from(foods)
    .where(and(inArray(foods.id, foodIds), usableFoodForUserCondition(userId)))
    .for("share");
  const found = new Set(usable.map((row) => row.id));
  const missing = foodIds.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new NutritionSourceUnavailableError(
      missing.map((id) => `food:${id}`),
    );
  }
}

async function insertIngredients(
  tx: DbOrTx,
  recipeId: string,
  ingredients: IngredientInput[],
): Promise<RecipeIngredient[]> {
  if (ingredients.length === 0) return [];
  return tx
    .insert(recipeIngredients)
    .values(
      ingredients.map((ing) => ({
        recipeId,
        foodId: ing.foodId ?? null,
        customName: ing.customName ?? null,
        quantity: String(ing.quantity),
        unit: ing.unit,
        sortOrder: ing.sortOrder,
      })),
    )
    .returning();
}

/** The same list, in the same order (by `sortOrder`), field for field. */
export function sameIngredients(
  stored: RecipeIngredient[],
  next: IngredientInput[],
): boolean {
  if (stored.length !== next.length) return false;
  const a = stored.slice().sort((x, y) => x.sortOrder - y.sortOrder);
  const b = next.slice().sort((x, y) => x.sortOrder - y.sortOrder);
  return a.every(
    (row, i) =>
      (row.foodId ?? null) === (b[i].foodId ?? null) &&
      (row.customName ?? null) === (b[i].customName ?? null) &&
      Number(row.quantity) === b[i].quantity &&
      row.unit === b[i].unit &&
      row.sortOrder === b[i].sortOrder,
  );
}

export class RecipeRepository {
  static readonly key = "RecipeRepository";

  async list(userId: string): Promise<RecipeDTO[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(recipes)
      .where(
        and(
          eq(recipes.userId, userId),
          recipeNutritionDataIsUsable(recipes.id),
        ),
      )
      .orderBy(desc(recipes.createdAt));
    // List view omits ingredients for payload size; cards show name + totals.
    return rows.map((r) => toRecipeDTO(r, []));
  }

  async getById(id: string, userId: string): Promise<RecipeDTO | null> {
    const db = getDb();
    const found = await db
      .select()
      .from(recipes)
      .where(
        and(
          eq(recipes.id, id),
          eq(recipes.userId, userId),
          recipeNutritionDataIsUsable(recipes.id),
        ),
      )
      .limit(1);
    if (!found[0]) return null;
    const ings = await db
      .select()
      .from(recipeIngredients)
      .where(eq(recipeIngredients.recipeId, id));
    return toRecipeDTO(found[0], ings);
  }

  /**
   * `GET /recipes/:id`: `getById` plus each ingredient's linked food (the
   * caller's own or the shared catalogue, as `FoodRepository.getByIds`), so
   * the web and phone editors can re-total the list as it's edited.
   */
  async getDetail(id: string, userId: string): Promise<RecipeDTO | null> {
    const recipe = await this.getById(id, userId);
    if (!recipe) return null;
    const foodIds = [
      ...new Set(
        recipe.ingredients
          .map((i) => i.foodId)
          .filter((v): v is string => v != null),
      ),
    ];
    const rows =
      foodIds.length === 0
        ? []
        : await getDb()
            .select()
            .from(foods)
            .where(
              and(
                inArray(foods.id, foodIds),
                usableFoodForUserCondition(userId),
              ),
            );
    const byId = new Map(rows.map((r) => [r.id, toFoodDTO(r)]));
    return {
      ...recipe,
      ingredients: recipe.ingredients.map((i) => ({
        ...i,
        food: i.foodId ? (byId.get(i.foodId) ?? null) : null,
      })),
    };
  }

  /**
   * Batch macro summaries for the caller's recipes — used to materialise meal
   * totals (STORY-007). Scoped to `userId`; unknown / unowned ids are absent
   * from the returned map.
   */
  async getMacroSummaries(
    ids: string[],
    userId: string,
  ): Promise<
    Map<
      string,
      {
        totalKcal: number;
        totalProteinG: number;
        totalCarbsG: number;
        totalFatG: number;
        servings: number;
      }
    >
  > {
    const map = new Map<
      string,
      {
        totalKcal: number;
        totalProteinG: number;
        totalCarbsG: number;
        totalFatG: number;
        servings: number;
      }
    >();
    if (ids.length === 0) return map;
    const db = getDb();
    const rows = await db
      .select()
      .from(recipes)
      .where(
        and(
          inArray(recipes.id, ids),
          eq(recipes.userId, userId),
          recipeNutritionDataIsUsable(recipes.id),
        ),
      );
    for (const r of rows) {
      map.set(r.id, {
        totalKcal: Number(r.totalKcal ?? 0),
        totalProteinG: Number(r.totalProteinG ?? 0),
        totalCarbsG: Number(r.totalCarbsG ?? 0),
        totalFatG: Number(r.totalFatG ?? 0),
        servings: Number(r.servings),
      });
    }
    return map;
  }

  async create(
    userId: string,
    input: CreateRecipeInput,
    totals: MacroTotals,
  ): Promise<RecipeDTO> {
    const db = getDb();
    return db.transaction(async (tx) => {
      await lockUsableFoods(tx, userId, input.ingredients);

      const [recipe] = await tx
        .insert(recipes)
        .values({
          userId,
          name: input.name,
          photoUrl: input.photoUrl ?? null,
          servings: String(input.servings),
          instructions: input.instructions ?? null,
          source: input.source ?? "manual",
          sourceUrl: input.sourceUrl ?? null,
          totalKcal: String(totals.kcal),
          totalProteinG: String(totals.proteinG),
          totalCarbsG: String(totals.carbsG),
          totalFatG: String(totals.fatG),
        })
        .returning();

      const ingredientRows = await insertIngredients(
        tx,
        recipe.id,
        input.ingredients,
      );
      return toRecipeDTO(recipe, ingredientRows);
    });
  }

  /**
   * `PUT /recipes/:id` — every field optional, so an old client sending only
   * `name` still works. Runs in one transaction with the recipe row locked
   * (`FOR UPDATE`), so two edits of one recipe apply one after the other.
   *
   * - `ingredients` replaces the whole list when it differs from the stored
   *   one (the recipe keeps its id). An identical list is left untouched —
   *   rows, ids and totals — so re-saving the full form after changing only
   *   the name can't wipe an imported / AI-estimated total.
   * - Totals: `providedTotals` wins when sent (as `POST /recipes`); else a
   *   changed list takes `derivedTotals` (the handler's materialisation of
   *   the new list); else the stored totals stay.
   * - The owner's saved meals that contain this recipe are re-totalled when
   *   its totals or portions change, so logging the meal matches its page.
   *   Logged entries, Mealprint days and list-plan items store their own
   *   macros at write time and are never rewritten (history stays as logged).
   *
   * Not the owner's recipe (or quarantined) → null (the route's 404).
   */
  async update(
    id: string,
    userId: string,
    input: UpdateRecipeInput,
    totals: {
      derivedTotals?: MacroTotals;
      providedTotals?: MacroTotals;
    } = {},
  ): Promise<RecipeDTO | null> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(recipes)
        .where(
          and(
            eq(recipes.id, id),
            eq(recipes.userId, userId),
            recipeNutritionDataIsUsable(recipes.id),
          ),
        )
        .for("update");
      if (!current) return null;

      let ingredientRows = await tx
        .select()
        .from(recipeIngredients)
        .where(eq(recipeIngredients.recipeId, id));

      const patch: Record<string, unknown> = {};
      if (input.name !== undefined) patch.name = input.name;
      if (input.photoUrl !== undefined) patch.photoUrl = input.photoUrl;
      if (input.servings !== undefined) patch.servings = String(input.servings);
      if (input.instructions !== undefined)
        patch.instructions = input.instructions;

      const next = input.ingredients;
      const replace =
        next !== undefined && !sameIngredients(ingredientRows, next);
      if (replace) {
        await lockUsableFoods(tx, userId, next);
        await tx
          .delete(recipeIngredients)
          .where(eq(recipeIngredients.recipeId, id));
        ingredientRows = await insertIngredients(tx, id, next);
      }
      const nextTotals =
        totals.providedTotals ?? (replace ? totals.derivedTotals : undefined);
      if (nextTotals) {
        patch.totalKcal = String(nextTotals.kcal);
        patch.totalProteinG = String(nextTotals.proteinG);
        patch.totalCarbsG = String(nextTotals.carbsG);
        patch.totalFatG = String(nextTotals.fatG);
      }

      const updated =
        Object.keys(patch).length === 0
          ? current
          : (
              await tx
                .update(recipes)
                .set(patch)
                .where(and(eq(recipes.id, id), eq(recipes.userId, userId)))
                .returning()
            )[0]!;

      const portionsChanged =
        Number(updated.servings) !== Number(current.servings);
      const totalsChanged = TOTAL_KEYS.some(
        (k) => numOrNull(updated[k]) !== numOrNull(current[k]),
      );
      if (portionsChanged || totalsChanged) {
        await retotalMealsWithRecipe(tx, userId, id);
      }
      return toRecipeDTO(updated, ingredientRows);
    });
  }

  async delete(id: string, userId: string): Promise<boolean> {
    const db = getDb();
    const result = await db
      .delete(recipes)
      .where(and(eq(recipes.id, id), eq(recipes.userId, userId)))
      .returning();
    return !!result[0];
  }
}
