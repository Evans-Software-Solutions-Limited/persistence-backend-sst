import Elysia, { t } from "elysia";
import { FoodService } from "../../repositories/foodService";
import { NutritionPreferenceService } from "../../repositories/nutritionPreferenceService";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";

/**
 * GET /foods?query= — the caller's own foods plus the catalogue for their
 * nutrition market, or the whole catalogue when that market has no match.
 */
export const foodsListHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(FoodService)
  .use(NutritionPreferenceService)
  .get(
    "/foods",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const market = await ctx.NutritionPreferenceRepository.getMarket(userId);
      const foods = await ctx.FoodRepository.search(
        ctx.query.query,
        userId,
        market,
      );
      return { data: foods };
    },
    {
      query: t.Object({ query: t.String() }),
    },
  );
