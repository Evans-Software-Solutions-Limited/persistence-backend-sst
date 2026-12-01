import Elysia, { t } from "elysia";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";
import {
  assertEntitlement,
  EntitlementError,
} from "../../../../entitlement/assertEntitlement";
import { NutritionEntryService } from "../../../../repositories/nutritionEntryService";
import { NutritionTargetService } from "../../../../repositories/nutritionTargetService";
import { NutritionPreferenceService } from "../../../../repositories/nutritionPreferenceService";
import { MealprintResultCacheService } from "../../../../repositories/mealprintResultCacheService";
import {
  mealSuggestState,
  planGenerateState,
  stateHashFor,
} from "../resultCache";

/**
 * GET /nutrition/ai/mealprint/recent — PER-157: what Mealprint shows when it
 * is reopened.
 *
 * Returns the newest stored One meal (`kind=meal_suggest`) or Whole day
 * (`kind=plan_generate`) result for the phone's day, with the request options
 * that made it, so the phone can put the person back where they were. That
 * includes a call they cancelled: the server finished it and kept it.
 *
 * `{ data: null }` when there is nothing to show: no result today, it is over
 * 3 hours old, or the target, preferences or (One meal only) the day's logged
 * food have changed since, so it no longer fits.
 *
 * Makes no AI call and writes nothing, so it costs nothing. `meal_ai` still
 * gates it (402), like every other Mealprint read.
 */
export const nutritionAiMealprintRecentHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(NutritionEntryService)
  .use(NutritionTargetService)
  .use(NutritionPreferenceService)
  .use(MealprintResultCacheService)
  .get(
    "/nutrition/ai/mealprint/recent",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const verdict = await assertEntitlement(userId, "meal_ai");
      if (!verdict.allowed) {
        throw new EntitlementError(verdict, "meal_ai");
      }

      const { kind, date } = ctx.query;
      const latest = await ctx.MealprintResultCacheRepository.findLatest(
        userId,
        kind,
        date,
      );
      if (!latest) return { data: null };

      const [target, preferences] = await Promise.all([
        ctx.NutritionTargetRepository.get(userId),
        ctx.NutritionPreferenceRepository.get(userId),
      ]);
      const state =
        kind === "meal_suggest"
          ? mealSuggestState({
              target,
              preferences,
              entries: await ctx.NutritionEntryRepository.listByDate(
                userId,
                date,
              ),
            })
          : planGenerateState({ target, preferences });

      if (stateHashFor(kind, date, state) !== latest.stateHash) {
        return { data: null };
      }

      return {
        data: {
          kind,
          request: latest.request,
          result: { ...latest.result, cachedAt: latest.createdAt },
          cachedAt: latest.createdAt,
        },
      };
    },
    {
      query: t.Object({
        kind: t.Union([t.Literal("meal_suggest"), t.Literal("plan_generate")]),
        date: t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
      }),
    },
  );
