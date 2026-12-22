import { AiUsageMeter } from "../../../../ai/provider/aiUsageMeter";
import { AI_BUDGET_EXHAUSTED_BODY, hasAiBudget } from "../../../../ai/aiBudget";
import { notWantedMealsSchema, type NotWantedMeal } from "../mealContext";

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
import { AiUsageLogService } from "../../../../repositories/aiUsageLogService";
import { NutritionTargetService } from "../../../../repositories/nutritionTargetService";
import { NutritionPreferenceService } from "../../../../repositories/nutritionPreferenceService";
import { MealprintCandidateService } from "../../../../repositories/mealprintCandidateService";
import {
  AiUnavailableError,
  AiUnreadableError,
  PREFILL_ALLOWANCE_MS,
  ROUTE_TIMEOUT_MS,
} from "../../../services/aiBedrockClient";
import {
  assembleCandidates,
  describeAssembly,
} from "../../candidates/assembleCandidates";
import {
  forbiddenAllergenTags,
  forbiddenPatternAllergenTags,
  hasAllergenConstraint,
  assessAvoidance,
} from "../../safety/avoidanceFilter";
import { isSupportedLocale } from "../../preferences/vocabulary";
import type { MealprintCandidate } from "../../../../repositories/mealprintCandidateRepository";
import {
  composeDayPlan,
  MIN_USEFUL_PLAN_MS,
  minUsefulPlanTokens,
  planMaxTokens,
  PLAN_TIMEOUT_MS,
  type ComposedPlanMeal,
  type PlanLogSlot,
} from "../planModel";
import { assessCompositionPortion, maxMealKcal } from "../portionPolicy";
import { fitPlanToTarget } from "../fitPlanToTarget";
import { itemServingAmount, type ItemServingAmount } from "../itemAmount";

const ENDPOINT = "/nutrition/ai/plan-meal-swap";

/** 10/day (design § Cost). Fail-safe parse (#156 pattern). */
const parsedSwapLimit = Number(process.env.AI_MEAL_SWAP_DAILY_LIMIT);
const AI_MEAL_SWAP_DAILY_LIMIT =
  Number.isFinite(parsedSwapLimit) && parsedSwapLimit > 0
    ? parsedSwapLimit
    : 10;

const POST_MODEL_RESERVE_MS = 3_500;

/** A single swapped meal should not alone exceed the whole day. */
const DEFAULT_MAX_SERVING_FRACTION = 1;

/**
 * POST /nutrition/ai/plan-meal-swap — regenerate ONE meal, holding the rest
 * (spec-26 AC 4.4). Stateless and STATELESS-BY-DESIGN: the client sends the
 * day target and the macros of the meals it is HOLDING, and the server composes
 * a single replacement to fit what remains. Nothing is read or written server-
 * side — which is why one endpoint serves both the pre-accept draft (holding the
 * other draft meals) and the post-accept edit (holding the other saved meals).
 *
 * ⚠ **The client supplies the held-meal macros; the server does not re-read a
 * stored plan here.** That is deliberate: a swap during draft review has no
 * stored plan to read, and forcing a persisted draft just to swap a meal would
 * add a write to a pre-accept flow the whole pipeline keeps stateless. The macros
 * the client holds are its own previously-verified figures; the ONE new meal is
 * fully re-verified here, so nothing unsafe can enter through the held totals —
 * they only shift the target the new meal aims at.
 *
 *   1. auth → 401  ·  2. meal_ai → 402  ·  3. ceiling → 429
 *   4. remaining budget usable → 200 empty  ·  5. candidates → 200 empty
 *   6. compose ONE meal → recompute + avoidance re-run → response
 *
 * PER-119 (Design D): optional `count: 1 | 3`. Absent is the 1.2.0 response
 * byte for byte (`data.meal`, no `options`). With `count`, `data.options[]`
 * is added and `options[0]` is `data.meal`; `count: 3` asks ONE model call for
 * 3 alternatives, verifies each on its own, and drops any that fail, repeat
 * or match `notWantedMeals` (never padded, so it can return fewer than 3).
 * One call counts once against the daily swap ceiling.
 */
export const nutritionAiPlanMealSwapHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(AiUsageLogService)
  .use(NutritionTargetService)
  .use(NutritionPreferenceService)
  .use(MealprintCandidateService)
  .post(
    "/nutrition/ai/plan-meal-swap",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const startedAt = Date.now();
      const meter = new AiUsageMeter();
      const requestSizeBytes = Buffer.byteLength(JSON.stringify(ctx.body));
      let responseSizeBytes: number | null = null;
      let reachedModel = false;

      try {
        const verdict = await assertEntitlement(userId, "meal_ai");
        if (!verdict.allowed) {
          throw new EntitlementError(verdict, "meal_ai");
        }

        const usedToday = await ctx.AiUsageLogRepository.countForUserToday(
          userId,
          ENDPOINT,
        );
        if (usedToday >= AI_MEAL_SWAP_DAILY_LIMIT) {
          ctx.set.status = 429;
          return { error: "ai_daily_limit" };
        }

        // Per-user AI spend budget (spec-29 Phase 1): the margin backstop
        // behind the per-feature ceiling above.
        if (!(await hasAiBudget(userId, ENDPOINT))) {
          ctx.set.status = 429;
          return AI_BUDGET_EXHAUSTED_BODY;
        }

        const preferences = await ctx.NutritionPreferenceRepository.get(userId);

        // The target the NEW meal aims at = the day target minus what is held.
        // Clamped at zero: a day already at target leaves nothing to compose.
        const { dayTarget, heldTotals, logSlot, steer, count } = ctx.body;
        // PER-119: `count` absent is the 1.2.0 contract (one `meal`, no
        // `options`). `count: 1 | 3` adds `options[]`, first === `meal`.
        const optionCount = count ?? 1;
        const remaining = {
          kcal: Math.max(0, dayTarget.kcal - heldTotals.kcal),
          proteinG: Math.max(0, dayTarget.proteinG - heldTotals.proteinG),
          carbsG: Math.max(0, dayTarget.carbsG - heldTotals.carbsG),
          fatG: Math.max(0, dayTarget.fatG - heldTotals.fatG),
        };

        const respondEmpty = (
          emptyReason: "budget_exhausted" | "no_candidates",
          detail: string,
        ) => {
          const body = {
            data: {
              meal: null,
              ...(count === undefined ? {} : { options: [] }),
              emptyReason,
              labelCheckRequired: true,
            },
          };
          console.info(
            `[mealprint-swap] empty user=${userId} reason=${emptyReason} ${detail}`,
          );
          responseSizeBytes = Buffer.byteLength(JSON.stringify(body));
          return body;
        };

        // 4. Nothing left to fit — the held meals already meet the day.
        if (remaining.kcal < 50) {
          return respondEmpty(
            "budget_exhausted",
            `remainingKcal=${Math.round(remaining.kcal)}`,
          );
        }

        const locale = isSupportedLocale(preferences.locale)
          ? preferences.locale
          : "en-GB";

        const requireKnownAllergens = hasAllergenConstraint(preferences);
        const forbidden = [
          ...new Set([
            ...forbiddenAllergenTags(preferences.avoidAllergens),
            ...forbiddenPatternAllergenTags(preferences.dietaryPatterns),
          ]),
        ];
        const maxServingKcal = remaining.kcal * DEFAULT_MAX_SERVING_FRACTION;

        const [curated, ownFoods, ownRecipes, ownMeals] = await Promise.all([
          ctx.MealprintCandidateRepository.listCuratedCandidates({
            locale,
            maxServingKcal,
            forbiddenAllergenTags: forbidden,
            requireKnownAllergens,
          }),
          ctx.MealprintCandidateRepository.listOwnFoodCandidates(
            userId,
            maxServingKcal,
          ),
          ctx.MealprintCandidateRepository.listOwnRecipeCandidates(
            userId,
            maxServingKcal,
          ),
          ctx.MealprintCandidateRepository.listOwnMealCandidates(
            userId,
            maxServingKcal,
          ),
        ]);

        const assembly = assembleCandidates(
          [...ownFoods, ...ownRecipes, ...ownMeals, ...curated],
          preferences,
        );

        console.info(
          `[mealprint-swap] pool user=${userId} kept=${assembly.candidates.length} ${describeAssembly(assembly.stats)}`,
        );

        if (assembly.candidates.length === 0) {
          return respondEmpty(
            "no_candidates",
            describeAssembly(assembly.stats),
          );
        }

        const remainingMs =
          ROUTE_TIMEOUT_MS - (Date.now() - startedAt) - POST_MODEL_RESERVE_MS;
        const attemptMs = Math.min(PLAN_TIMEOUT_MS, remainingMs);
        const ceiling = planMaxTokens(attemptMs);
        if (
          attemptMs < PREFILL_ALLOWANCE_MS + MIN_USEFUL_PLAN_MS ||
          ceiling < minUsefulPlanTokens()
        ) {
          throw new AiUnavailableError(
            `ai_budget_exhausted: ${Math.max(0, attemptMs)}ms left after the preamble`,
          );
        }

        console.info(
          `[mealprint-swap] start user=${userId} slot=${logSlot} candidates=${assembly.candidates.length} attemptMs=${attemptMs}`,
        );

        reachedModel = true;
        const mealKcalCeiling = Math.min(
          remaining.kcal,
          maxMealKcal({
            dailyKcal: dayTarget.kcal,
            mealsPerDay: ctx.body.mealsPerDay ?? preferences.mealsPerDay,
            shape: logSlot === "snack" ? "snack" : undefined,
          }),
        );
        // Reuse the day composer with mealsPerDay = 1: one meal, fitting the
        // remaining budget. The prompt's "compose exactly 1 meal" is the swap.
        // `count: 3` (PER-119) asks the same call for 3 alternatives instead.
        const result = await meter.run(() =>
          composeDayPlan(
            {
              target: remaining,
              mealsPerDay: 1,
              ...(optionCount > 1 ? { alternatives: optionCount } : {}),
              maxMealKcal: mealKcalCeiling,
              maxSnackKcal: mealKcalCeiling,
              steer: steer ?? null,
              candidates: assembly.candidates,
              dietaryPatterns: preferences.dietaryPatterns,
              avoidAllergens: preferences.avoidAllergens,
              avoidFoods: preferences.avoidFoods,
              notWantedMeals: ctx.body.notWantedMeals ?? [],
              originalRequest: ctx.body.originalRequest,
              targetLogSlot: logSlot,
              likedFoods: preferences.likedFoods,
              savedEffortLevel: preferences.effortLevel,
              effortLevel: preferences.effortLevel,
              locale,
            },
            { timeoutMs: attemptMs },
          ),
        );

        // Recompute from DB rows + avoidance re-run (defence in depth).
        const byId = new Map<string, MealprintCandidate>(
          assembly.candidates.map((candidate) => [candidate.id, candidate]),
        );
        // The model picks the foods; the server sizes them to what is left of
        // the day, under the one-plate ceiling (staging review, 10 Dec), so an
        // option is not dropped — or a single swap 422'd — just for portions.
        const verify = (chosen: ComposedPlanMeal) =>
          verifySwapMeal(
            fitSwapMeal(chosen, byId, remaining, mealKcalCeiling),
            {
              byId,
              preferences,
              logSlot,
              kcalCeiling: mealKcalCeiling,
            },
          );

        // 1.2.0 contract (no `count`) and `count: 1`: ONE meal, and any
        // verification failure is a 422 — exactly as before PER-119.
        if (optionCount === 1) {
          const chosen = result.meals[0];
          if (!chosen) {
            throw new AiUnreadableError("ai_no_meal: swap produced no meal");
          }
          const meal = verify(chosen);
          if (!meal.ok) throw new AiUnreadableError(meal.error);
          const body =
            count === undefined
              ? {
                  data: {
                    meal: meal.meal,
                    emptyReason: null,
                    labelCheckRequired: true,
                  },
                }
              : {
                  data: {
                    meal: meal.meal,
                    options: [meal.meal],
                    emptyReason: null,
                    labelCheckRequired: true,
                  },
                };
          console.info(
            `[mealprint-swap] done user=${userId} model=${result.usage.modelId} kcal=${meal.meal.kcal}`,
          );
          responseSizeBytes = Buffer.byteLength(JSON.stringify(body));
          return body;
        }

        // `count: 3` — each option is verified on its own. One that fails is
        // DROPPED (it is an alternative, not a hole in the day), as are
        // repeats and anything the person already turned down this session.
        // Never padded: fewer than 3 safe, distinct options returns fewer.
        const options = selectSwapOptions(
          result.meals,
          verify,
          ctx.body.notWantedMeals ?? [],
          optionCount,
        );
        if (options.length === 0) {
          throw new AiUnreadableError(
            "ai_no_meal: no swap option passed verification",
          );
        }
        const body = {
          data: {
            meal: options[0],
            options,
            emptyReason: null,
            labelCheckRequired: true,
          },
        };
        console.info(
          `[mealprint-swap] done user=${userId} model=${result.usage.modelId} options=${options.length}/${optionCount}`,
        );
        responseSizeBytes = Buffer.byteLength(JSON.stringify(body));
        return body;
      } catch (error) {
        if (error instanceof AiUnreadableError) {
          console.error(`[mealprint-swap] unreadable: ${error.message}`);
          ctx.set.status = 422;
          const body = { error: "ai_unreadable" };
          responseSizeBytes = Buffer.byteLength(JSON.stringify(body));
          return body;
        }
        if (error instanceof AiUnavailableError) {
          console.error(`[mealprint-swap] unavailable: ${error.message}`);
          ctx.set.status = 503;
          const body = { error: "ai_unavailable" };
          responseSizeBytes = Buffer.byteLength(JSON.stringify(body));
          return body;
        }
        throw error;
      } finally {
        try {
          if (reachedModel) {
            await ctx.AiUsageLogRepository.record({
              userId,
              endpoint: ENDPOINT,
              requestSizeBytes,
              responseSizeBytes,
              ms: Date.now() - startedAt,
              usage: meter.total(),
            });
          }
        } catch (logError) {
          console.error(
            `[ai-usage-log] failed to record ${ENDPOINT}: ${
              logError instanceof Error ? logError.message : String(logError)
            }`,
          );
        }
      }
    },
    {
      body: t.Object({
        dayTarget: t.Object({
          kcal: t.Number({ minimum: 0 }),
          proteinG: t.Number({ minimum: 0 }),
          carbsG: t.Number({ minimum: 0 }),
          fatG: t.Number({ minimum: 0 }),
        }),
        // Sum of the macros of the meals being HELD. Client-supplied — see the
        // handler docstring on why this is safe (the new meal is fully
        // re-verified; held totals only shift the target).
        heldTotals: t.Object({
          kcal: t.Number({ minimum: 0 }),
          proteinG: t.Number({ minimum: 0 }),
          carbsG: t.Number({ minimum: 0 }),
          fatG: t.Number({ minimum: 0 }),
        }),
        logSlot: t.Union([
          t.Literal("breakfast"),
          t.Literal("lunch"),
          t.Literal("snack"),
          t.Literal("dinner"),
        ]),
        // Optional for deployed-client compatibility; current drafts and saved
        // plans always send the count used to derive their original ceiling.
        mealsPerDay: t.Optional(t.Integer({ minimum: 2, maximum: 6 })),
        steer: t.Optional(t.String({ maxLength: 200 })),
        notWantedMeals: notWantedMealsSchema,
        originalRequest: t.Optional(t.String({ maxLength: 200 })),
        // PER-119 (Design D): how many options to return. Absent → the 1.2.0
        // response (a single `meal`); 1 or 3 → `options[]` as well, with
        // `options[0]` equal to `meal`. "Show 3 others" sends the shown
        // options in `notWantedMeals`; free-text feedback uses `steer`.
        count: t.Optional(t.Union([t.Literal(1), t.Literal(3)])),
      }),
    },
  );

export type SwapMeal = {
  name: string;
  reason: string;
  logSlot: PlanLogSlot;
  items: Array<
    {
      candidateId: string;
      kind: MealprintCandidate["kind"];
      servings: number;
      name: string;
      kcal: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
    } & ItemServingAmount
  >;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  containsUnverified: boolean;
};

/** One swapped meal, its servings fitted to `remaining` under `ceiling`. */
export function fitSwapMeal(
  chosen: ComposedPlanMeal,
  byId: ReadonlyMap<string, MealprintCandidate>,
  remaining: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  },
  ceiling: number,
): ComposedPlanMeal {
  const fit = fitPlanToTarget({
    meals: [chosen],
    candidates: byId,
    target: remaining,
    ceilings: [ceiling],
  });
  return fit.adjusted ? { ...chosen, items: fit.meals[0]! } : chosen;
}

type VerifyResult = { ok: true; meal: SwapMeal } | { ok: false; error: string };

/**
 * Stage 3 for ONE swapped meal: portion policy, every macro recomputed from
 * the candidate rows, and the avoidance re-run per item. The swap keeps the
 * SLOT the client asked to fill — the model's own logSlot is irrelevant when
 * replacing a specific meal.
 */
export function verifySwapMeal(
  chosen: ComposedPlanMeal,
  opts: {
    byId: Map<string, MealprintCandidate>;
    preferences: Parameters<typeof assessAvoidance>[1];
    logSlot: PlanLogSlot;
    kcalCeiling: number;
  },
): VerifyResult {
  const portionFailure = assessCompositionPortion({
    items: chosen.items,
    candidates: opts.byId,
    kcalCeiling: opts.kcalCeiling,
  });
  if (portionFailure) {
    return {
      ok: false,
      error: `ai_implausible_portion: ${portionFailure.detail}`,
    };
  }
  let kcal = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;
  let containsUnverified = false;
  const items: SwapMeal["items"] = [];
  for (const item of chosen.items) {
    const candidate = opts.byId.get(item.candidateId)!;
    const avoidance = assessAvoidance(candidate, opts.preferences);
    if (!avoidance.allowed) {
      return { ok: false, error: "ai_avoidance_violation: meal item" };
    }
    if (avoidance.unverified) containsUnverified = true;
    kcal += candidate.kcal * item.servings;
    proteinG += candidate.proteinG * item.servings;
    carbsG += candidate.carbsG * item.servings;
    fatG += candidate.fatG * item.servings;
    items.push({
      candidateId: item.candidateId,
      kind: candidate.kind,
      servings: item.servings,
      name: candidate.name,
      kcal: candidate.kcal,
      proteinG: candidate.proteinG,
      carbsG: candidate.carbsG,
      fatG: candidate.fatG,
      ...itemServingAmount(candidate),
    });
  }
  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    ok: true,
    meal: {
      name: chosen.name,
      reason: chosen.reason,
      logSlot: opts.logSlot,
      items,
      kcal: round(kcal),
      proteinG: round(proteinG),
      carbsG: round(carbsG),
      fatG: round(fatG),
      containsUnverified,
    },
  };
}

const normalise = (text: string) =>
  text
    .toLocaleLowerCase("en-GB")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Two meals are the same when they use the same foods, ignoring amounts.
 * Keyed on food NAMES so it also matches `notWantedMeals[].ingredients`.
 */
const foodsKey = (names: readonly string[]) =>
  [...new Set(names.map(normalise))].sort().join("|");

/**
 * `count: 3` — verified, distinct options in the model's order. Drops an
 * option that fails verification, repeats an earlier option's name or foods,
 * or matches the name or foods of a meal the person turned down
 * (`notWantedMeals`: the current meal and any options already shown).
 */
export function selectSwapOptions(
  meals: readonly ComposedPlanMeal[],
  verify: (meal: ComposedPlanMeal) => VerifyResult,
  notWanted: readonly NotWantedMeal[],
  max: number,
): SwapMeal[] {
  const seenNames = new Set(notWanted.map((meal) => normalise(meal.name)));
  const seenItems = new Set(
    notWanted
      .filter((meal) => meal.ingredients.length > 0)
      .map((meal) => foodsKey(meal.ingredients)),
  );
  const options: SwapMeal[] = [];
  for (const chosen of meals) {
    if (options.length >= max) break;
    const verified = verify(chosen);
    if (!verified.ok) {
      console.warn(`[mealprint-swap] dropped option: ${verified.error}`);
      continue;
    }
    const name = normalise(verified.meal.name);
    const key = foodsKey(verified.meal.items.map((item) => item.name));
    if (seenNames.has(name) || seenItems.has(key)) {
      console.warn("[mealprint-swap] dropped option: repeat");
      continue;
    }
    seenNames.add(name);
    seenItems.add(key);
    options.push(verified.meal);
  }
  return options;
}
