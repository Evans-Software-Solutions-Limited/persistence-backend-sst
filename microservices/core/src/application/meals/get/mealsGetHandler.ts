import Elysia, { t } from "elysia";
import { MealService } from "../../repositories/mealService";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";

/**
 * GET /meals/:id — full meal with items, each with its food or recipe
 * (PER-177), ownership in WHERE → 404. A malformed id (e.g. a phone's
 * offline `local-…` id) is a 404 too, before it reaches Postgres (the uuid
 * column would raise 22P02).
 */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const mealsGetHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(MealService)
  .get(
    "/meals/:id",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      if (!UUID_RE.test(ctx.params.id)) {
        ctx.set.status = 404;
        return { error: "meal_not_found" };
      }
      const meal = await ctx.MealRepository.getDetail(ctx.params.id, userId);
      if (!meal) {
        ctx.set.status = 404;
        return { error: "meal_not_found" };
      }
      return { data: meal };
    },
    { params: t.Object({ id: t.String() }) },
  );
