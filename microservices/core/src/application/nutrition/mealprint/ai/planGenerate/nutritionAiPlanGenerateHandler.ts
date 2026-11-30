import { AI_BUDGET_EXHAUSTED_BODY, hasAiBudget } from "../../../../ai/aiBudget";
import { notWantedMealsSchema } from "../mealContext";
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
import { MealprintResultCacheService } from "../../../../repositories/mealprintResultCacheService";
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
  type NamedPlanMeal,
} from "../planModel";
import { assessCompositionPortion, maxMealKcal } from "../portionPolicy";
import {
  keepResult,
  planGenerateCacheKey,
  reuseCachedResult,
} from "../resultCache";

const ENDPOINT = "/nutrition/ai/plan-generate";

/**
 * Daily ceiling — 5/day (design § Cost). Fail-safe parse (#156 pattern): a
 * mis-set env var must not silently disable the guard.
 */
const parsedPlanLimit = Number(process.env.AI_MEAL_PLAN_DAILY_LIMIT);
const AI_MEAL_PLAN_DAILY_LIMIT =
  Number.isFinite(parsedPlanLimit) && parsedPlanLimit > 0 ? parsedPlanLimit : 5;

/** See suggest's POST_MODEL_RESERVE_MS — usage-log INSERT + cold auth leg. */
const POST_MODEL_RESERVE_MS = 3_500;

/** Day-total tolerance (design § 1 stage 3): ±7% kcal, ±10% per macro. */
const KCAL_TOLERANCE = 0.07;
const MACRO_TOLERANCE = 0.1;

interface VerifiedPlanMeal {
  name: string;
  reason: string;
  logSlot: string;
  /** PER-119: the person's meal name — present only when `meals` was sent. */
  label?: string;
  items: Array<{
    candidateId: string;
    kind: MealprintCandidate["kind"];
    servings: number;
    name: string;
    /** Per ONE serving — the mobile draft multiplies by `servings` itself. */
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }>;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** TRUE when this meal contains a candidate with UNKNOWN allergen content. */
  containsUnverified: boolean;
  /**
   * TRUE when a resolved item FAILED the stage-3 avoidance re-run (an
   * `allowed: false` verdict). The draft-confirm UI surfaces this so the user
   * swaps the meal; the accept path independently 422s on the same condition.
   *
   * ⚠ This should be unreachable in practice — `assembleCandidates` already ran
   * the same `partitionByAvoidance` over the same candidate objects, so a pooled
   * candidate cannot come back `allowed: false` here. It exists so that if the
   * pool filter and this re-run ever DIVERGE (a bug), the failure surfaces as a
   * flagged meal rather than silently passing — i.e. the gate the header comment
   * promises is a real gate, not a no-op.
   */
  flaggedUnsafe: boolean;
  /** TRUE when the model exceeded an item or one-plate portion ceiling. */
  flaggedPortion: boolean;
}

/**
 * POST /nutrition/ai/plan-generate — compose a DAY PLAN draft (spec-26 AC 4.1,
 * 4.2, 4.6). Stateless: returns a draft payload and persists NOTHING, exactly
 * like `meal-suggest`. Acceptance is a separate `POST /nutrition/plans` call
 * that re-verifies and recomputes before it writes.
 *
 * ## Guard order (identical philosophy to suggest)
 *
 *   1. auth                                     → 401
 *   2. `meal_ai` entitlement                    → 402 (hard Premium+ gate)
 *   2b. `reuseRecent` + a stored result for
 *       exactly these inputs (PER-157)          → 200, the stored result
 *   3. daily ceiling                            → 429
 *   4. targets exist                            → 200 empty (no_targets)
 *   5. candidate assembly (deterministic)       → 200 empty (no_candidates)
 *   6. model → per-meal recompute + avoidance re-run → response with flags
 *
 * ⚠ **The candidate pool is built against the FULL daily target**, not
 * remaining-today: a plan is composed from scratch for the whole day. A single
 * serving that alone exceeds the day's calories is noise, so `maxServingKcal` is
 * the daily target — the same "one item can't blow the budget" rule suggest
 * applies to the remaining budget.
 *
 * ⚠ **A meal that fails the post-model avoidance re-run is FLAGGED, not dropped**
 * (design § 1 stage 3: "failing meal returned flagged (plan) or dropped
 * (suggest)"). A day plan with a silent hole is worse than one that surfaces "we
 * couldn't make meal 3 safe — regenerate it": the mobile draft-confirm renders
 * the flag and the user swaps that meal. Dropping it would hand back a 3-meal
 * plan when 4 were asked for, with no explanation.
 */
export const nutritionAiPlanGenerateHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(AiUsageLogService)
  .use(NutritionTargetService)
  .use(NutritionPreferenceService)
  .use(MealprintCandidateService)
  .use(MealprintResultCacheService)
  .post(
    "/nutrition/ai/plan-generate",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const startedAt = Date.now();
      const requestSizeBytes = Buffer.byteLength(JSON.stringify(ctx.body));
      let responseSizeBytes: number | null = null;
      let reachedModel = false;

      try {
        // 2. Entitlement.
        const verdict = await assertEntitlement(userId, "meal_ai");
        if (!verdict.allowed) {
          throw new EntitlementError(verdict, "meal_ai");
        }

        const readState = () =>
          Promise.all([
            ctx.NutritionTargetRepository.get(userId),
            ctx.NutritionPreferenceRepository.get(userId),
          ]);

        // PER-157: with `reuseRecent`, a day generated from exactly these
        // inputs in the last few hours (same day) is returned as it was — no
        // AI call and no usage row, so it costs nothing and doesn't touch the
        // daily ceiling or the AI budget. Opt-in, so 1.2.0 phones keep getting
        // a fresh day every time they ask.
        let state: Awaited<ReturnType<typeof readState>> | null = null;
        if (ctx.body.reuseRecent === true) {
          state = await readState();
          const [target, preferences] = state;
          const cached = await reuseCachedResult(
            ctx.MealprintResultCacheRepository,
            userId,
            planGenerateCacheKey({ body: ctx.body, target, preferences }),
          );
          if (cached) {
            responseSizeBytes = Buffer.byteLength(JSON.stringify(cached));
            return cached;
          }
        }

        // 3. Daily ceiling. Same best-effort-under-concurrency contract as the
        //    other AI endpoints (counted rows commit post-inference).
        const usedToday = await ctx.AiUsageLogRepository.countForUserToday(
          userId,
          ENDPOINT,
        );
        if (usedToday >= AI_MEAL_PLAN_DAILY_LIMIT) {
          ctx.set.status = 429;
          return { error: "ai_daily_limit" };
        }

        // Per-user AI spend budget (spec-29 Phase 1): the margin backstop
        // behind the per-feature ceiling above.
        if (!(await hasAiBudget(userId, ENDPOINT))) {
          ctx.set.status = 429;
          return AI_BUDGET_EXHAUSTED_BODY;
        }

        const [target, preferences] = state ?? (await readState());
        // PER-119: `meals` (the person's own meals) replaces `mealsPerDay` —
        // one generated meal per entry, in order, labelled with its name.
        // Absent keeps the 1.2.0 contract exactly.
        const namedMeals = ctx.body.meals;
        const mealsPerDay =
          namedMeals?.length ?? ctx.body.mealsPerDay ?? preferences.mealsPerDay;

        const respondEmpty = (
          emptyReason: "no_targets" | "no_candidates",
          detail: string,
        ) => {
          const body = {
            data: {
              meals: [],
              mealsPerDay,
              emptyReason,
              target: null,
              totals: null,
              withinTolerance: false,
              labelCheckRequired: true,
            },
          };
          console.info(
            `[mealprint-plan] empty user=${userId} reason=${emptyReason} ${detail}`,
          );
          responseSizeBytes = Buffer.byteLength(JSON.stringify(body));
          return body;
        };

        // 4. No targets → nothing to plan against.
        if (!target) {
          return respondEmpty("no_targets", "target=null");
        }

        // A plan uses the user's configured meal count unless the request
        // overrides it (both bounded 2–6 by the schema).
        const effortLevel = ctx.body.effortLevel ?? preferences.effortLevel;
        const steer = ctx.body.steer ?? null;

        // 5. Candidate assembly against the FULL daily target.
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

        const [curated, ownFoods, ownRecipes, ownMeals] = await Promise.all([
          ctx.MealprintCandidateRepository.listCuratedCandidates({
            locale,
            maxServingKcal: target.dailyKcal,
            forbiddenAllergenTags: forbidden,
            requireKnownAllergens,
          }),
          ctx.MealprintCandidateRepository.listOwnFoodCandidates(
            userId,
            target.dailyKcal,
          ),
          ctx.MealprintCandidateRepository.listOwnRecipeCandidates(
            userId,
            target.dailyKcal,
          ),
          ctx.MealprintCandidateRepository.listOwnMealCandidates(
            userId,
            target.dailyKcal,
          ),
        ]);

        const assembly = assembleCandidates(
          [...ownFoods, ...ownRecipes, ...ownMeals, ...curated],
          preferences,
        );

        console.info(
          `[mealprint-plan] pool user=${userId} kept=${assembly.candidates.length} ${describeAssembly(assembly.stats)}`,
        );

        if (assembly.candidates.length === 0) {
          return respondEmpty(
            "no_candidates",
            describeAssembly(assembly.stats),
          );
        }

        // 6. Model call, bounded by what is LEFT of the route budget.
        const remainingMs =
          ROUTE_TIMEOUT_MS - (Date.now() - startedAt) - POST_MODEL_RESERVE_MS;
        const attemptMs = Math.min(PLAN_TIMEOUT_MS, remainingMs);

        const ceiling = planMaxTokens(attemptMs);
        if (
          attemptMs < PREFILL_ALLOWANCE_MS + MIN_USEFUL_PLAN_MS ||
          ceiling < minUsefulPlanTokens()
        ) {
          console.warn(
            `[mealprint-plan] skipped user=${userId} attemptMs=${attemptMs} ceiling=${ceiling}`,
          );
          throw new AiUnavailableError(
            `ai_budget_exhausted: ${Math.max(0, attemptMs)}ms left after the preamble`,
          );
        }

        console.info(
          `[mealprint-plan] start user=${userId} meals=${mealsPerDay} candidates=${assembly.candidates.length} attemptMs=${attemptMs}`,
        );

        reachedModel = true;
        const mealKcalCeiling = maxMealKcal({
          dailyKcal: target.dailyKcal,
          mealsPerDay,
        });
        const snackKcalCeiling = maxMealKcal({
          dailyKcal: target.dailyKcal,
          mealsPerDay,
          shape: "snack",
        });
        const result = await composeDayPlan(
          {
            target: {
              kcal: target.dailyKcal,
              proteinG: target.proteinG,
              carbsG: target.carbsG,
              fatG: target.fatG,
            },
            mealsPerDay,
            maxMealKcal: mealKcalCeiling,
            maxSnackKcal: snackKcalCeiling,
            steer,
            candidates: assembly.candidates,
            dietaryPatterns: preferences.dietaryPatterns,
            avoidAllergens: preferences.avoidAllergens,
            avoidFoods: preferences.avoidFoods,
            notWantedMeals: ctx.body.notWantedMeals ?? [],
            likedFoods: preferences.likedFoods,
            savedEffortLevel: preferences.effortLevel,
            effortLevel,
            locale,
            ...(namedMeals ? { namedMeals } : {}),
          },
          { timeoutMs: attemptMs },
        );

        // With `meals`, each composed meal is matched to the requested meal it
        // fills (see `alignNamedMeals`) and takes that meal's slot and name.
        const composedMeals: Array<ComposedPlanMeal & { label?: string }> =
          namedMeals
            ? alignNamedMeals(result.meals, result.outputCount, namedMeals)
            : result.meals;

        // Stage 3 — recompute every macro from the candidate rows handed to the
        // model, and re-run avoidance per item (defence in depth). The model's
        // numbers are never trusted; membership was already enforced in
        // composeDayPlan, so every id here is present in `byId`.
        const byId = new Map<string, MealprintCandidate>(
          assembly.candidates.map((candidate) => [candidate.id, candidate]),
        );

        const verifiedMeals: VerifiedPlanMeal[] = composedMeals.map((meal) => {
          let kcal = 0;
          let proteinG = 0;
          let carbsG = 0;
          let fatG = 0;
          let containsUnverified = false;
          let flaggedUnsafe = false;
          const portionFailure = assessCompositionPortion({
            items: meal.items,
            candidates: byId,
            kcalCeiling:
              meal.logSlot === "snack" ? snackKcalCeiling : mealKcalCeiling,
          });
          const flaggedPortion = portionFailure !== null;

          const items = meal.items.map((item) => {
            const candidate = byId.get(item.candidateId)!;
            kcal += candidate.kcal * item.servings;
            proteinG += candidate.proteinG * item.servings;
            carbsG += candidate.carbsG * item.servings;
            fatG += candidate.fatG * item.servings;
            // Defence in depth (design § 1 stage 3): re-run avoidance on each
            // resolved item. An `allowed: true` verdict can still carry
            // `unverified` when the row's allergen content is unknown; an
            // `allowed: false` verdict means the item breaches an avoidance rule
            // and the whole meal is flagged for the user to swap (design § 1:
            // "failing meal returned flagged"). Should not happen — the pool was
            // already filtered — but flagging is what keeps this a real gate.
            const avoidance = assessAvoidance(candidate, preferences);
            if (!avoidance.allowed) {
              flaggedUnsafe = true;
              console.warn(
                `[mealprint-plan] stage-3 avoidance rejected a POOLED candidate user=${userId} candidate=${candidate.id} rule=${avoidance.rule} — pool filter and re-run have diverged`,
              );
            } else if (avoidance.unverified) {
              containsUnverified = true;
            }
            return {
              candidateId: item.candidateId,
              kind: candidate.kind,
              servings: item.servings,
              name: candidate.name,
              kcal: candidate.kcal,
              proteinG: candidate.proteinG,
              carbsG: candidate.carbsG,
              fatG: candidate.fatG,
            };
          });

          const round = (n: number) => Math.round(n * 10) / 10;
          return {
            name: meal.name,
            reason: meal.reason,
            logSlot: meal.logSlot,
            // Only with `meals`: the person's meal name, for
            // `POST /nutrition/plans` `meals[].label` on accept.
            ...(meal.label !== undefined ? { label: meal.label } : {}),
            items,
            kcal: round(kcal),
            proteinG: round(proteinG),
            carbsG: round(carbsG),
            fatG: round(fatG),
            containsUnverified,
            flaggedUnsafe,
            flaggedPortion,
          };
        });

        const totals = verifiedMeals.reduce(
          (acc, meal) => ({
            kcal: acc.kcal + meal.kcal,
            proteinG: acc.proteinG + meal.proteinG,
            carbsG: acc.carbsG + meal.carbsG,
            fatG: acc.fatG + meal.fatG,
          }),
          { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
        );

        const within = (actual: number, want: number, tol: number) =>
          want <= 0 ? true : Math.abs(actual - want) <= want * tol;
        const withinTolerance =
          within(totals.kcal, target.dailyKcal, KCAL_TOLERANCE) &&
          within(totals.proteinG, target.proteinG, MACRO_TOLERANCE) &&
          within(totals.carbsG, target.carbsG, MACRO_TOLERANCE) &&
          within(totals.fatG, target.fatG, MACRO_TOLERANCE);

        console.info(
          `[mealprint-plan] done user=${userId} model=${result.usage.modelId} latencyMs=${result.usage.latencyMs} meals=${verifiedMeals.length} kcal=${Math.round(totals.kcal)}/${target.dailyKcal} within=${withinTolerance}`,
        );

        const body = {
          data: {
            meals: verifiedMeals,
            mealsPerDay,
            emptyReason: null,
            target: {
              kcal: target.dailyKcal,
              proteinG: target.proteinG,
              carbsG: target.carbsG,
              fatG: target.fatG,
            },
            totals: {
              kcal: Math.round(totals.kcal * 10) / 10,
              proteinG: Math.round(totals.proteinG * 10) / 10,
              carbsG: Math.round(totals.carbsG * 10) / 10,
              fatG: Math.round(totals.fatG * 10) / 10,
            },
            // A hint for the draft-confirm UI, NOT a gate — the user can accept a
            // plan that misses tolerance, and the accept path does not enforce it.
            withinTolerance,
            // Always true — same unconditional label-check contract as suggest.
            labelCheckRequired: true,
          },
        };
        // PER-157: kept before replying, so a day the person cancelled (the
        // phone stopped waiting; the AI call still finished) can be reused.
        await keepResult(
          ctx.MealprintResultCacheRepository,
          userId,
          planGenerateCacheKey({ body: ctx.body, target, preferences }),
          body.data,
        );
        responseSizeBytes = Buffer.byteLength(JSON.stringify(body));
        return body;
      } catch (error) {
        if (error instanceof AiUnreadableError) {
          console.error(`[mealprint-plan] unreadable: ${error.message}`);
          ctx.set.status = 422;
          const body = { error: "ai_unreadable" };
          responseSizeBytes = Buffer.byteLength(JSON.stringify(body));
          return body;
        }
        if (error instanceof AiUnavailableError) {
          console.error(`[mealprint-plan] unavailable: ${error.message}`);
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
        // The day this plan is for — used by the client on accept; the generate
        // step itself does not need it, but carrying it keeps the draft
        // self-describing.
        planDate: t.Optional(t.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" })),
        mealsPerDay: t.Optional(t.Integer({ minimum: 2, maximum: 6 })),
        effortLevel: t.Optional(
          t.Union([
            t.Literal("quick"),
            t.Literal("balanced"),
            t.Literal("high_maintenance"),
          ]),
        ),
        steer: t.Optional(t.String({ maxLength: 200 })),
        notWantedMeals: notWantedMealsSchema,
        // PER-119 (Design D): the person's own meals ("Your meals"), in order,
        // in place of `mealsPerDay`. Same 2–6 bound as `mealsPerDay`; names
        // are Your meals' 1–40 characters.
        meals: t.Optional(
          t.Array(
            t.Object({
              name: t.String({ minLength: 1, maxLength: 40 }),
              logSlot: t.Union([
                t.Literal("breakfast"),
                t.Literal("lunch"),
                t.Literal("snack"),
                t.Literal("dinner"),
              ]),
            }),
            { minItems: 2, maxItems: 6 },
          ),
        ),
        // PER-157: reuse a day generated from exactly these inputs in the
        // last few hours (same day), at no cost. Absent (1.2.0) always makes
        // a fresh call.
        reuseRecent: t.Optional(t.Boolean()),
      }),
    },
  );

/**
 * PER-119 — match each composed meal to the requested meal (`meals`) it fills.
 * It takes that meal's `logSlot` (which also picks its snack/meal ceiling) and
 * its name as `label`.
 *
 * The output index is trusted only when the model returned exactly one meal
 * per requested meal AND every kept meal's own `logSlot` agrees with the
 * requested slot at its index (composed meals dropped for non-member ids keep
 * their index, so gaps are fine). Otherwise the model skipped, added or
 * reordered meals, and each meal is matched by its slot instead — only when
 * that slot belongs to exactly one requested meal and isn't already taken.
 * Anything else is unreadable (422): a label is never guessed.
 */
export function alignNamedMeals(
  meals: readonly ComposedPlanMeal[],
  outputCount: number,
  named: readonly NamedPlanMeal[],
): Array<ComposedPlanMeal & { label: string }> {
  const assign = (meal: ComposedPlanMeal, index: number) => ({
    ...meal,
    logSlot: named[index]!.logSlot,
    label: named[index]!.name,
  });

  const indexAligned =
    outputCount === named.length &&
    meals.every(
      (meal) =>
        meal.position < named.length &&
        named[meal.position]!.logSlot === meal.logSlot,
    );
  const aligned = indexAligned
    ? meals.map((meal) => assign(meal, meal.position))
    : alignBySlot(meals, named).map(([meal, index]) => assign(meal, index));

  if (aligned.length === 0) {
    throw new AiUnreadableError("ai_no_meal: no composed meal to label");
  }
  return aligned;
}

function alignBySlot(
  meals: readonly ComposedPlanMeal[],
  named: readonly NamedPlanMeal[],
): Array<[ComposedPlanMeal, number]> {
  const taken = new Set<number>();
  const pairs: Array<[ComposedPlanMeal, number]> = [];
  for (const meal of meals) {
    const matches = named.flatMap((entry, index) =>
      entry.logSlot === meal.logSlot ? [index] : [],
    );
    if (matches.length !== 1 || taken.has(matches[0]!)) {
      throw new AiUnreadableError(
        `ai_meal_alignment: cannot match a ${meal.logSlot} meal to one requested meal`,
      );
    }
    taken.add(matches[0]!);
    pairs.push([meal, matches[0]!]);
  }
  // Back in the person's order.
  return pairs.sort((a, b) => a[1] - b[1]);
}
