import { and, count, eq, desc, inArray } from "drizzle-orm";
import {
  foods,
  meals,
  mealItems,
  recipeIngredients,
  recipes,
  type Meal,
  type MealItem,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { MacroTotals } from "../recipes/services/materialiseMacros";
import type { MealItemInput } from "../meals/services/materialiseMealMacros";
import {
  mealNutritionDataIsUsable,
  NutritionSourceUnavailableError,
  recipeNutritionDataIsUsable,
} from "./nutritionDataValidity";
import {
  toFoodDTO,
  usableFoodForUserCondition,
  type FoodDTO,
} from "./foodRepository";

/** The saved recipe behind a meal item; totals are for the whole recipe. */
export type MealItemRecipeDTO = {
  id: string;
  name: string;
  servings: number;
  totalKcal: number | null;
  totalProteinG: number | null;
  totalCarbsG: number | null;
  totalFatG: number | null;
};

export type MealItemDTO = {
  id: string;
  foodId: string | null;
  recipeId: string | null;
  servings: number;
  sortOrder: number;
  /**
   * PER-177: the item's food or recipe, so the meal page can list every
   * ingredient with its kcal, macros and amount. Set only by `getDetail`
   * (`GET /meals/:id`); null when the source is gone or not the caller's.
   */
  food?: FoodDTO | null;
  recipe?: MealItemRecipeDTO | null;
};

export type MealDTO = {
  id: string;
  userId: string;
  name: string;
  photoUrl: string | null;
  totalKcal: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  items: MealItemDTO[];
  /**
   * PER-197: how many foods and recipes the meal has. Set on every read; the
   * list (`GET /meals`) sends no items, so this is how it says "4 foods".
   */
  itemCount: number;
};

export type CreateMealInput = {
  name: string;
  photoUrl?: string | null;
  items: MealItemInput[];
};

export type UpdateMealInput = Partial<
  Pick<CreateMealInput, "name" | "photoUrl">
>;

function toItemDTO(row: MealItem): MealItemDTO {
  return {
    id: row.id,
    foodId: row.foodId,
    recipeId: row.recipeId,
    servings: Number(row.servings),
    sortOrder: row.sortOrder,
  };
}

function toMealDTO(
  row: Meal,
  items: MealItem[],
  itemCount: number = items.length,
): MealDTO {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    photoUrl: row.photoUrl,
    totalKcal: Number(row.totalKcal),
    totalProteinG: Number(row.totalProteinG),
    totalCarbsG: Number(row.totalCarbsG),
    totalFatG: Number(row.totalFatG),
    items: items
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(toItemDTO),
    itemCount,
  };
}

export class MealRepository {
  static readonly key = "MealRepository";

  async list(userId: string): Promise<MealDTO[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(meals)
      .where(and(eq(meals.userId, userId), mealNutritionDataIsUsable(meals.id)))
      .orderBy(desc(meals.createdAt));
    if (rows.length === 0) return [];
    // PER-197: one grouped count, only over the caller's own meals.
    const counts = await db
      .select({ mealId: mealItems.mealId, n: count(mealItems.id) })
      .from(mealItems)
      .innerJoin(meals, eq(meals.id, mealItems.mealId))
      .where(
        and(
          eq(meals.userId, userId),
          inArray(
            mealItems.mealId,
            rows.map((r) => r.id),
          ),
        ),
      )
      .groupBy(mealItems.mealId);
    const byMeal = new Map(counts.map((c) => [c.mealId, Number(c.n)]));
    return rows.map((r) => toMealDTO(r, [], byMeal.get(r.id) ?? 0));
  }

  async getById(id: string, userId: string): Promise<MealDTO | null> {
    const db = getDb();
    const found = await db
      .select()
      .from(meals)
      .where(
        and(
          eq(meals.id, id),
          eq(meals.userId, userId),
          mealNutritionDataIsUsable(meals.id),
        ),
      )
      .limit(1);
    if (!found[0]) return null;
    const items = await db
      .select()
      .from(mealItems)
      .where(eq(mealItems.mealId, id));
    return toMealDTO(found[0], items);
  }

  /**
   * `GET /meals/:id` (PER-177): `getById` plus each item's food and recipe,
   * so the meal page can list every ingredient with its kcal, macros and
   * amount. Other callers keep the lighter `getById`.
   */
  async getDetail(id: string, userId: string): Promise<MealDTO | null> {
    const meal = await this.getById(id, userId);
    return meal ? this.withItemSources(meal, userId) : null;
  }

  /**
   * PER-177: attach each item's food (shareable rows or the caller's own,
   * same scope as `FoodRepository.getByIds`) and recipe (the caller's own).
   */
  private async withItemSources(
    meal: MealDTO,
    userId: string,
  ): Promise<MealDTO> {
    const db = getDb();
    const foodIds = [
      ...new Set(
        meal.items
          .map((item) => item.foodId)
          .filter((v): v is string => v != null),
      ),
    ];
    const recipeIds = [
      ...new Set(
        meal.items
          .map((item) => item.recipeId)
          .filter((v): v is string => v != null),
      ),
    ];
    const foodRows =
      foodIds.length === 0
        ? []
        : await db
            .select()
            .from(foods)
            .where(
              and(
                inArray(foods.id, foodIds),
                usableFoodForUserCondition(userId),
              ),
            );
    const recipeRows =
      recipeIds.length === 0
        ? []
        : await db
            .select({
              id: recipes.id,
              name: recipes.name,
              servings: recipes.servings,
              totalKcal: recipes.totalKcal,
              totalProteinG: recipes.totalProteinG,
              totalCarbsG: recipes.totalCarbsG,
              totalFatG: recipes.totalFatG,
            })
            .from(recipes)
            .where(
              and(inArray(recipes.id, recipeIds), eq(recipes.userId, userId)),
            );
    const foodsById = new Map(foodRows.map((r) => [r.id, toFoodDTO(r)]));
    const num = (v: string | null) => (v == null ? null : Number(v));
    const recipesById = new Map<string, MealItemRecipeDTO>(
      recipeRows.map((r) => [
        r.id,
        {
          id: r.id,
          name: r.name,
          servings: Number(r.servings),
          totalKcal: num(r.totalKcal),
          totalProteinG: num(r.totalProteinG),
          totalCarbsG: num(r.totalCarbsG),
          totalFatG: num(r.totalFatG),
        },
      ]),
    );
    return {
      ...meal,
      items: meal.items.map((item) => ({
        ...item,
        food: item.foodId ? (foodsById.get(item.foodId) ?? null) : null,
        recipe: item.recipeId ? (recipesById.get(item.recipeId) ?? null) : null,
      })),
    };
  }

  async create(
    userId: string,
    input: CreateMealInput,
    totals: MacroTotals,
  ): Promise<MealDTO> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const foodIds = [
        ...new Set(
          input.items
            .map((item) => item.foodId)
            .filter((id): id is string => id != null),
        ),
      ];
      const recipeIds = [
        ...new Set(
          input.items
            .map((item) => item.recipeId)
            .filter((id): id is string => id != null),
        ),
      ];
      // Keep transaction queries sequential. They share one pinned connection;
      // concurrent promises add no real parallelism and can make lock ordering
      // driver-dependent.
      const usableFoods =
        foodIds.length === 0
          ? []
          : await tx
              .select({ id: foods.id })
              .from(foods)
              .where(
                and(
                  inArray(foods.id, foodIds),
                  usableFoodForUserCondition(userId),
                ),
              )
              .for("share");
      const usableRecipes =
        recipeIds.length === 0
          ? []
          : await tx
              .select({ id: recipes.id })
              .from(recipes)
              .where(
                and(
                  inArray(recipes.id, recipeIds),
                  eq(recipes.userId, userId),
                  recipeNutritionDataIsUsable(recipes.id),
                ),
              )
              .for("share");
      const nestedOffFoods =
        recipeIds.length === 0
          ? []
          : await tx
              .select({
                id: foods.id,
                recipeId: recipeIngredients.recipeId,
                nutritionDataValid: foods.nutritionDataValid,
              })
              .from(recipeIngredients)
              .innerJoin(foods, eq(foods.id, recipeIngredients.foodId))
              .where(
                and(
                  inArray(recipeIngredients.recipeId, recipeIds),
                  eq(foods.source, "openfoodfacts"),
                ),
              )
              .for("share");
      const foundFoods = new Set(usableFoods.map((row) => row.id));
      const foundRecipes = new Set(usableRecipes.map((row) => row.id));
      const missing = [
        ...foodIds
          .filter((id) => !foundFoods.has(id))
          .map((id) => `food:${id}`),
        ...recipeIds
          .filter((id) => !foundRecipes.has(id))
          .map((id) => `recipe:${id}`),
      ];
      missing.push(
        ...nestedOffFoods
          .filter((food) => !food.nutritionDataValid)
          .map((food) => `recipe:${food.recipeId}`),
      );
      if (missing.length > 0) {
        throw new NutritionSourceUnavailableError([...new Set(missing)]);
      }

      const [meal] = await tx
        .insert(meals)
        .values({
          userId,
          name: input.name,
          photoUrl: input.photoUrl ?? null,
          totalKcal: String(totals.kcal),
          totalProteinG: String(totals.proteinG),
          totalCarbsG: String(totals.carbsG),
          totalFatG: String(totals.fatG),
        })
        .returning();

      const itemRows =
        input.items.length > 0
          ? await tx
              .insert(mealItems)
              .values(
                input.items.map((it) => ({
                  mealId: meal.id,
                  foodId: it.foodId ?? null,
                  recipeId: it.recipeId ?? null,
                  servings: String(it.servings),
                  sortOrder: it.sortOrder,
                })),
              )
              .returning()
          : [];
      return toMealDTO(meal, itemRows);
    });
  }

  async update(
    id: string,
    userId: string,
    input: UpdateMealInput,
  ): Promise<MealDTO | null> {
    const db = getDb();
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.photoUrl !== undefined) patch.photoUrl = input.photoUrl;

    const [updated] = await db
      .update(meals)
      .set(patch)
      .where(
        and(
          eq(meals.id, id),
          eq(meals.userId, userId),
          mealNutritionDataIsUsable(meals.id),
        ),
      )
      .returning();

    if (!updated) return null;
    const items = await db
      .select()
      .from(mealItems)
      .where(eq(mealItems.mealId, id));
    return toMealDTO(updated, items);
  }

  async delete(id: string, userId: string): Promise<boolean> {
    const db = getDb();
    const result = await db
      .delete(meals)
      .where(and(eq(meals.id, id), eq(meals.userId, userId)))
      .returning();
    return !!result[0];
  }
}
