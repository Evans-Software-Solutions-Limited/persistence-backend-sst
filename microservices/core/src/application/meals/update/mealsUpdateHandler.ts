import Elysia, { t } from "elysia";
import { MealService } from "../../repositories/mealService";
import { FoodService } from "../../repositories/foodService";
import { RecipeService } from "../../repositories/recipeService";
import { materialiseMealTotals } from "../services/materialiseMealMacros";
import { roundTotals } from "../../recipes/services/materialiseMacros";
import type { FoodDTO } from "../../repositories/foodRepository";
import { NutritionSourceUnavailableError } from "../../repositories/nutritionDataValidity";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";

/**
 * PUT /meals/:id — edit a saved meal, its foods and recipes included. Every
 * field is optional: an old client that sends only `name` still works and
 * the items stay as they are.
 *
 * `items` replaces the whole list, with the same checks and totals as
 * `POST /meals`: foods the caller can use and their OWN recipes, each with
 * servings; 400 `unresolvable_items` / 409 `nutrition_source_changed`.
 *
 * Owner only: ownership is in the repository's WHERE → 404 for anyone else.
 * The meal keeps its id; logged entries keep their own macros.
 */
export const mealsUpdateHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(MealService)
  .use(FoodService)
  .use(RecipeService)
  .put(
    "/meals/:id",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const { items, ...metadata } = ctx.body;

      let totals;
      if (items) {
        const foodIds = [
          ...new Set(
            items.map((i) => i.foodId).filter((id): id is string => !!id),
          ),
        ];
        const recipeIds = [
          ...new Set(
            items.map((i) => i.recipeId).filter((id): id is string => !!id),
          ),
        ];
        const [foods, recipesById] = await Promise.all([
          ctx.FoodRepository.getByIds(foodIds, userId),
          ctx.RecipeRepository.getMacroSummaries(recipeIds, userId),
        ]);
        const foodsById = new Map<string, FoodDTO>(foods.map((f) => [f.id, f]));
        const unresolved = [
          ...foodIds
            .filter((id) => !foodsById.has(id))
            .map((id) => `food:${id}`),
          ...recipeIds
            .filter((id) => !recipesById.has(id))
            .map((id) => `recipe:${id}`),
        ];
        if (unresolved.length > 0) {
          ctx.set.status = 400;
          return { error: "unresolvable_items", items: unresolved };
        }
        totals = roundTotals(
          materialiseMealTotals(items, foodsById, recipesById),
        );
      }

      let updated;
      try {
        updated = await ctx.MealRepository.update(
          ctx.params.id,
          userId,
          items ? { ...metadata, items } : metadata,
          totals,
        );
      } catch (error) {
        if (error instanceof NutritionSourceUnavailableError) {
          ctx.set.status = 409;
          return { error: "nutrition_source_changed", items: error.items };
        }
        throw error;
      }
      if (!updated) {
        ctx.set.status = 404;
        return { error: "meal_not_found" };
      }
      return { data: updated };
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String({ minLength: 1 })),
        photoUrl: t.Optional(t.String()),
        // Same shape and bounds as `POST /meals`.
        items: t.Optional(
          t.Array(
            t.Object({
              foodId: t.Optional(t.String()),
              recipeId: t.Optional(t.String()),
              servings: t.Number({ minimum: 0 }), // PR #124
              sortOrder: t.Integer({ minimum: 0 }),
            }),
          ),
        ),
      }),
    },
  );
