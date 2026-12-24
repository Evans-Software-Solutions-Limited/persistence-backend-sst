import Elysia, { t } from "elysia";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { OnboardingStateService } from "../repositories/onboardingStateService";
import {
  ONBOARDING_INTENT_KEYS,
  ONBOARDING_PAGES,
} from "../repositories/onboardingStateRepository";
import { forApp } from "./pagesForApp";

const page = t.Union(ONBOARDING_PAGES.map((value) => t.Literal(value)));
/** The added pages this app has, comma-separated. Older apps leave it out. */
const query = t.Object({ pages: t.Optional(t.String()) });
const intentKey = t.Union(
  ONBOARDING_INTENT_KEYS.map((value) => t.Literal(value)),
);

export const onboardingRoutes = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(OnboardingStateService)
  .get(
    "/users/me/onboarding",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const state = await ctx.OnboardingStateRepository.get(userId);
      return { data: forApp(state, ctx.query.pages) };
    },
    { query },
  )
  .put(
    "/users/me/onboarding",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const state = await ctx.OnboardingStateRepository.put(userId, {
        ...ctx.body,
        completedPages: [...ctx.body.completedPages],
        skippedPages: [...ctx.body.skippedPages],
        intentKeys: [...ctx.body.intentKeys],
      });
      return { data: forApp(state, ctx.query.pages) };
    },
    {
      query,
      body: t.Object({
        version: t.Literal(1),
        currentPage: page,
        completedPages: t.Array(page, { maxItems: ONBOARDING_PAGES.length }),
        skippedPages: t.Array(page, { maxItems: ONBOARDING_PAGES.length }),
        status: t.Union([
          t.Literal("in_progress"),
          t.Literal("completed"),
          t.Literal("dismissed"),
        ]),
        path: t.Union([t.Literal("athlete"), t.Literal("coach"), t.Null()]),
        coachClientBand: t.Union([
          t.Literal("1_5"),
          t.Literal("6_15"),
          t.Literal("16_30"),
          t.Null(),
        ]),
        coachTrainsSelf: t.Optional(t.Union([t.Boolean(), t.Null()])),
        intentKeys: t.Array(intentKey, {
          maxItems: ONBOARDING_INTENT_KEYS.length,
        }),
      }),
    },
  );
