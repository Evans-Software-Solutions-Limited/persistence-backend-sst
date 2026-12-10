import Elysia, { t } from "elysia";
import { RecipeService } from "../../repositories/recipeService";
import { FoodService } from "../../repositories/foodService";
import { materialiseTotals, roundTotals } from "../services/materialiseMacros";
import type { FoodDTO } from "../../repositories/foodRepository";
import { NutritionSourceUnavailableError } from "../../repositories/nutritionDataValidity";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";

const totalsSchema = t.Object({
  kcal: t.Number({ minimum: 0 }),
  proteinG: t.Number({ minimum: 0 }),
  carbsG: t.Number({ minimum: 0 }),
  fatG: t.Number({ minimum: 0 }),
});

/**
 * PUT /recipes/:id — edit a recipe, ingredients included. Every field is
 * optional: an old client that sends only `name` (or name/servings/method)
 * still works and the ingredients stay as they are.
 *
 * `ingredients` replaces the whole list, with the same checks and food
 * resolution as `POST /recipes`: 400 `unresolvable_items` for a food the
 * caller can't use, 409 `nutrition_source_changed` for one withdrawn before
 * the write. `providedTotals` is stored verbatim when sent, as on create.
 * Totals otherwise follow the new list; an unchanged list keeps the stored
 * totals (see `RecipeRepository.update`).
 *
 * Owner only: ownership is in the repository's WHERE, so another person's
 * recipe is a 404 (no existence leak). The recipe keeps its id, so plans and
 * saved meals that reference it keep working; logged entries keep their own
 * macros.
 */
export const recipesUpdateHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(RecipeService)
  .use(FoodService)
  .put(
    "/recipes/:id",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const { ingredients, providedTotals, ...metadata } = ctx.body;

      let derivedTotals;
      if (ingredients) {
        const foodIds = [
          ...new Set(
            ingredients.map((i) => i.foodId).filter((id): id is string => !!id),
          ),
        ];
        const foods = await ctx.FoodRepository.getByIds(foodIds, userId);
        const foodsById = new Map<string, FoodDTO>(foods.map((f) => [f.id, f]));
        const unresolved = foodIds.filter((id) => !foodsById.has(id));
        if (unresolved.length > 0) {
          ctx.set.status = 400;
          return {
            error: "unresolvable_items",
            items: unresolved.map((id) => `food:${id}`),
          };
        }
        derivedTotals = roundTotals(materialiseTotals(ingredients, foodsById));
      }

      let updated;
      try {
        updated = await ctx.RecipeRepository.update(
          ctx.params.id,
          userId,
          ingredients ? { ...metadata, ingredients } : metadata,
          {
            derivedTotals,
            providedTotals: providedTotals
              ? roundTotals(providedTotals)
              : undefined,
          },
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
        return { error: "recipe_not_found" };
      }
      return { data: updated };
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String({ minLength: 1 })),
        photoUrl: t.Optional(t.String()),
        servings: t.Optional(t.Number({ exclusiveMinimum: 0 })), // PR #124
        instructions: t.Optional(t.String()),
        // Same shapes and bounds as `POST /recipes`.
        providedTotals: t.Optional(totalsSchema),
        ingredients: t.Optional(
          t.Array(
            t.Object({
              foodId: t.Optional(t.String()),
              customName: t.Optional(t.String()),
              quantity: t.Number({ minimum: 0 }),
              unit: t.String(),
              sortOrder: t.Integer({ minimum: 0 }),
            }),
          ),
        ),
      }),
    },
  );
