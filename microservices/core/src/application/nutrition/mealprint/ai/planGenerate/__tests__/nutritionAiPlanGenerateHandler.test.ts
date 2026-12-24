/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  billed,
  BILLED_USAGE,
} from "../../../../../ai/provider/__tests__/billedCall";

// Per-user AI spend budget (spec-29 Phase 1). Allowed by default; a test flips
// `aiBudget.allowed` to prove the 429 path.
const reader = vi.hoisted(() => ({
  language: vi.fn(async (_id: string) => "en"),
}));
vi.mock("../../../../../notifications/text/recipientLanguage", () => ({
  recipientLanguage: reader.language,
}));
const aiBudget = vi.hoisted(() => ({
  allowed: true,
  calls: [] as unknown[][],
}));
vi.mock("../../../../../ai/aiBudget", () => ({
  AI_BUDGET_EXHAUSTED_BODY: { error: "ai_budget_exhausted" },
  hasAiBudget: async (...args: unknown[]) => {
    aiBudget.calls.push(args);
    return aiBudget.allowed;
  },
}));
afterEach(() => {
  aiBudget.allowed = true;
  aiBudget.calls = [];
});

const usageMocks = vi.hoisted(() => ({
  countForUserToday: vi.fn(),
  record: vi.fn(),
}));
const targetMocks = vi.hoisted(() => ({ get: vi.fn() }));
const prefMocks = vi.hoisted(() => ({ get: vi.fn() }));
const candidateMocks = vi.hoisted(() => ({
  listCuratedCandidates: vi.fn(),
  listOwnFoodCandidates: vi.fn(),
  listOwnRecipeCandidates: vi.fn(),
  listOwnMealCandidates: vi.fn(),
}));
const assertEntitlementMock = vi.hoisted(() => vi.fn());
const composeDayPlanMock = vi.hoisted(() => vi.fn());

vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (h: string | undefined) =>
    !h || !h.startsWith("Bearer ")
      ? null
      : { sub: "test-user-id", email: "t@e.com", iat: 0, exp: 9999999999 },
  ),
  requireAuth: vi.fn((ctx: any) => {
    if (!ctx.user) {
      ctx.set.status = 401;
      return { message: "Unauthorized" };
    }
  }),
  getUser: vi.fn((ctx) => ctx.user || { sub: "test-user-id" }),
}));

vi.mock("../../../../../entitlement/assertEntitlement", async () => {
  const actual = await vi.importActual<
    typeof import("../../../../../entitlement/assertEntitlement")
  >("../../../../../entitlement/assertEntitlement");
  return { ...actual, assertEntitlement: assertEntitlementMock };
});
vi.mock("../../../../../repositories/aiUsageLogRepository", () => ({
  AiUsageLogRepository: vi.fn().mockImplementation(function () {
    return usageMocks;
  }),
}));
vi.mock("../../../../../repositories/nutritionTargetRepository", () => ({
  NutritionTargetRepository: vi.fn().mockImplementation(function () {
    return targetMocks;
  }),
}));
vi.mock("../../../../../repositories/nutritionPreferenceRepository", () => ({
  NutritionPreferenceRepository: vi.fn().mockImplementation(function () {
    return prefMocks;
  }),
}));
vi.mock(
  "../../../../../repositories/mealprintCandidateRepository",
  async () => {
    const actual = await vi.importActual<
      typeof import("../../../../../repositories/mealprintCandidateRepository")
    >("../../../../../repositories/mealprintCandidateRepository");
    return {
      ...actual,
      MealprintCandidateRepository: vi.fn().mockImplementation(function () {
        return candidateMocks;
      }),
    };
  },
);
// PER-157: the result cache, as an in-memory store with the same rules.
vi.mock(
  "../../../../../repositories/mealprintResultCacheRepository",
  async () => {
    const { fakeResultCache } = await import("../../__tests__/fakeResultCache");
    return {
      MealprintResultCacheRepository: vi.fn().mockImplementation(function () {
        return fakeResultCache;
      }),
    };
  },
);
vi.mock("../../planModel", async () => {
  const actual =
    await vi.importActual<typeof import("../../planModel")>("../../planModel");
  return { ...actual, composeDayPlan: composeDayPlanMock };
});

// Delegates to the REAL assembly by default (set in the factory below and
// preserved across `clearAllMocks`, which clears history but not
// implementations). The one test that proves the stage-3 avoidance gate fires
// uses `mockReturnValueOnce` to FORCE a rejected candidate through the pool,
// simulating a pool-filter/re-run divergence — unreachable via real assembly,
// which would filter it out and return no_candidates.
const assembleCandidatesMock = vi.hoisted(() => vi.fn());
vi.mock("../../../candidates/assembleCandidates", async () => {
  const actual = await vi.importActual<
    typeof import("../../../candidates/assembleCandidates")
  >("../../../candidates/assembleCandidates");
  assembleCandidatesMock.mockImplementation(actual.assembleCandidates);
  return { ...actual, assembleCandidates: assembleCandidatesMock };
});

import { nutritionAiPlanGenerateHandler } from "../nutritionAiPlanGenerateHandler";
import { fakeResultCache } from "../../__tests__/fakeResultCache";
import { coreErrorHandler } from "../../../../../../shared/errorHandler";
import Elysia from "elysia";

const TARGET = {
  userId: "test-user-id",
  dailyKcal: 2000,
  proteinG: 150,
  carbsG: 200,
  fatG: 60,
  waterCups: 8,
  preset: "maintain",
  setByUserId: null,
  setByName: null,
  updatedAt: null,
};

const PREFS = {
  userId: "test-user-id",
  dietaryPatterns: [] as string[],
  avoidAllergens: [] as string[],
  avoidFoods: [] as string[],
  likedFoods: [] as string[],
  mealsPerDay: 3,
  effortLevel: "balanced" as const,
  locale: "en-GB",
  updatedAt: null,
  isDefault: true,
};

function candidate(id: string, over: Record<string, unknown> = {}) {
  return {
    kind: "food" as const,
    id,
    name: `Food ${id}`,
    kcal: 600,
    proteinG: 45,
    carbsG: 60,
    fatG: 18,
    servingLabel: "1 serving",
    servingBasis: "declared" as const,
    maxServings: 2,
    allergenTags: [] as string[] | null,
    categoryTags: null,
    isOwn: false,
    ...over,
  };
}

// Mounted behind coreErrorHandler so the EntitlementError → 402 mapping applies.
const app = new Elysia()
  .use(coreErrorHandler)
  .use(nutritionAiPlanGenerateHandler);

function post(body: unknown = {}, auth = true) {
  return new Request("http://localhost/nutrition/ai/plan-generate", {
    method: "POST",
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      ...(auth ? { authorization: "Bearer token" } : {}),
    },
  });
}

async function body(res: Response): Promise<any> {
  return res.json();
}

beforeEach(() => {
  vi.clearAllMocks();
  fakeResultCache.reset();
  assertEntitlementMock.mockResolvedValue({ allowed: true });
  usageMocks.countForUserToday.mockResolvedValue(0);
  usageMocks.record.mockResolvedValue(undefined);
  targetMocks.get.mockResolvedValue(TARGET);
  prefMocks.get.mockResolvedValue(PREFS);
  candidateMocks.listCuratedCandidates.mockResolvedValue([
    candidate("c1"),
    candidate("c2"),
    candidate("c3"),
  ]);
  candidateMocks.listOwnFoodCandidates.mockResolvedValue([]);
  candidateMocks.listOwnRecipeCandidates.mockResolvedValue([]);
  candidateMocks.listOwnMealCandidates.mockResolvedValue([]);
  composeDayPlanMock.mockResolvedValue({
    meals: [
      {
        name: "Breakfast",
        reason: "protein",
        logSlot: "breakfast",
        items: [{ candidateId: "c1", servings: 1 }],
      },
      {
        name: "Lunch",
        reason: "carbs",
        logSlot: "lunch",
        items: [{ candidateId: "c2", servings: 1 }],
      },
      {
        name: "Dinner",
        reason: "fat",
        logSlot: "dinner",
        items: [{ candidateId: "c3", servings: 1 }],
      },
    ],
    usage: { modelId: "m", latencyMs: 10, inputTokens: 1, outputTokens: 1 },
  });
});

describe("POST /nutrition/ai/plan-generate", () => {
  it("401s without a token, before entitlement or reads", async () => {
    const res = await app.handle(post({}, false));
    expect(res.status).toBe(401);
    expect(assertEntitlementMock).not.toHaveBeenCalled();
  });

  it("402s an unentitled caller before any read or inference", async () => {
    assertEntitlementMock.mockResolvedValue({
      allowed: false,
      reason: "tier",
      currentTier: "premium",
      upgradeTo: "premium_plus",
      upgradePriceMonthly: 29.99,
    });
    const res = await app.handle(post());
    expect(res.status).toBe(402);
    expect(composeDayPlanMock).not.toHaveBeenCalled();
    expect(usageMocks.record).not.toHaveBeenCalled();
  });

  it("429s ai_budget_exhausted when the AI spend budget is spent, without calling the model", async () => {
    aiBudget.allowed = false;
    const res = await app.handle(post());
    expect(res.status).toBe(429);
    expect((await body(res)).error).toBe("ai_budget_exhausted");
    expect(composeDayPlanMock).not.toHaveBeenCalled();
    expect(usageMocks.record).not.toHaveBeenCalled();
    expect(aiBudget.calls.at(-1)?.[1]).toBe("/nutrition/ai/plan-generate");
  });

  it("asks for the answer in the reader's own language (PER-246)", async () => {
    reader.language.mockResolvedValueOnce("de");
    for (let i = 0; i < 2; i++) {
      expect((await app.handle(post())).status).toBe(200);
    }

    expect(reader.language).toHaveBeenCalledWith("test-user-id");
    const [german, english] = composeDayPlanMock.mock.calls.map(
      (args: any[]) => args[0],
    );
    expect(german.language).toBe("de");
    expect(english).not.toHaveProperty("language");
  });

  it("429s at the daily ceiling, writing no usage row", async () => {
    usageMocks.countForUserToday.mockResolvedValue(5);
    const res = await app.handle(post());
    expect(res.status).toBe(429);
    expect((await body(res)).error).toBe("ai_daily_limit");
    expect(composeDayPlanMock).not.toHaveBeenCalled();
    expect(usageMocks.record).not.toHaveBeenCalled();
  });

  it("returns an empty draft (no_targets) when the user has no targets", async () => {
    targetMocks.get.mockResolvedValue(null);
    const res = await app.handle(post());
    expect(res.status).toBe(200);
    const parsed = await body(res);
    expect(parsed.data.emptyReason).toBe("no_targets");
    expect(composeDayPlanMock).not.toHaveBeenCalled();
  });

  it("draws a German user's pool from Germany, on tag verdicts", async () => {
    prefMocks.get.mockResolvedValue({
      ...PREFS,
      locale: "de-DE",
      dietaryPatterns: ["vegan"],
      avoidAllergens: ["milk"],
    });
    await app.handle(post());
    expect(
      candidateMocks.listCuratedCandidates.mock.calls[0]![0],
    ).toMatchObject({
      locale: "de-DE",
      requireKnownAllergens: true,
      requiredAnalysisTags: ["en:vegan"],
      excludedAnalysisTags: [
        "en:vegan-status-unknown",
        "en:palm-oil-content-unknown",
      ],
    });
  });

  it("returns an empty draft (no_candidates) rather than calling the model on an empty pool", async () => {
    candidateMocks.listCuratedCandidates.mockResolvedValue([]);
    const res = await app.handle(post());
    expect(res.status).toBe(200);
    expect((await body(res)).data.emptyReason).toBe("no_candidates");
    expect(composeDayPlanMock).not.toHaveBeenCalled();
    // No inference reached → no usage row.
    expect(usageMocks.record).not.toHaveBeenCalled();
  });

  it("recomputes macros from candidate rows, ignoring the model's numbers", async () => {
    // A target the model's own amounts already meet, so the server keeps them.
    targetMocks.get.mockResolvedValue({
      ...TARGET,
      dailyKcal: 1850,
      proteinG: 135,
      carbsG: 180,
      fatG: 54,
    });
    const res = await app.handle(post());
    expect(res.status).toBe(200);
    const parsed = await body(res);
    // Each meal is one 600-kcal candidate → per-meal 600, totals 1800.
    expect(parsed.data.meals).toHaveLength(3);
    expect(parsed.data.mealsPerDay).toBe(3);
    expect(parsed.data.meals[0].kcal).toBe(600);
    expect(parsed.data.totals.kcal).toBe(1800);
    expect(parsed.data.totals.proteinG).toBe(135);
  });

  it("returns the request's meal-count override with the generated draft", async () => {
    const parsed = await body(await app.handle(post({ mealsPerDay: 2 })));

    expect(composeDayPlanMock.mock.calls[0]![0].mealsPerDay).toBe(2);
    expect(parsed.data.mealsPerDay).toBe(2);
  });

  // Mealprint gaps 1+2: the draft item now carries the candidate's `kind` and
  // its per-SERVING macros, so (1) mobile can route a recipe/meal-kind item
  // to the right accept field instead of always `items[].foodId`, and (2) it
  // can recompute a meal's total deterministically when the user edits an
  // item's servings, without a round trip.
  it("carries each item's candidate kind and per-serving macros in the draft", async () => {
    candidateMocks.listCuratedCandidates.mockResolvedValue([candidate("c1")]);
    candidateMocks.listOwnRecipeCandidates.mockResolvedValue([
      candidate("r1", { kind: "recipe", kcal: 500, proteinG: 40 }),
    ]);
    candidateMocks.listOwnMealCandidates.mockResolvedValue([
      candidate("m1", { kind: "meal", kcal: 900, proteinG: 70 }),
    ]);
    composeDayPlanMock.mockResolvedValue({
      meals: [
        {
          name: "Mixed",
          reason: "r",
          logSlot: "lunch",
          items: [
            { candidateId: "r1", servings: 2 },
            { candidateId: "m1", servings: 1 },
          ],
        },
      ],
      usage: { modelId: "m", latencyMs: 1, inputTokens: 1, outputTokens: 1 },
    });

    const res = await app.handle(post());
    const parsed = await body(res);
    const items = parsed.data.meals[0].items;

    const recipeItem = items.find((i: any) => i.candidateId === "r1");
    expect(recipeItem.kind).toBe("recipe");
    // Per-serving figure, NOT pre-multiplied by servings=2.
    expect(recipeItem.kcal).toBe(500);
    expect(recipeItem.proteinG).toBe(40);

    const mealItem = items.find((i: any) => i.candidateId === "m1");
    expect(mealItem.kind).toBe("meal");
    expect(mealItem.kcal).toBe(900);

    // The meal total is still the recomputed sum of per-serving figure ×
    // the (server-fitted) servings, unaffected by the new per-item fields.
    expect(parsed.data.meals[0].kcal).toBe(
      500 * recipeItem.servings + 900 * mealItem.servings,
    );
  });

  it("carries each item's serving as an amount, so the phone can show how much of it a meal uses", async () => {
    candidateMocks.listCuratedCandidates.mockResolvedValue([
      candidate("oats", {
        kcal: 300,
        servingLabel: "80 g",
        servingQuantity: 80,
        servingUnit: "g",
      }),
    ]);
    candidateMocks.listOwnRecipeCandidates.mockResolvedValue([
      candidate("r1", { kind: "recipe", kcal: 500 }),
    ]);
    composeDayPlanMock.mockResolvedValue({
      meals: [
        {
          name: "Oats and stew",
          reason: "r",
          logSlot: "lunch",
          items: [
            { candidateId: "oats", servings: 1 },
            { candidateId: "r1", servings: 1 },
          ],
        },
      ],
      usage: { modelId: "m", latencyMs: 1, inputTokens: 1, outputTokens: 1 },
    });

    const items = (await body(await app.handle(post()))).data.meals[0].items;
    expect(items.find((i: any) => i.candidateId === "oats")).toMatchObject({
      servingQuantity: 80,
      servingUnit: "g",
      servingLabel: "80 g",
    });
    expect(items.find((i: any) => i.candidateId === "r1")).toMatchObject({
      servingQuantity: 1,
      servingUnit: "serving",
    });
  });

  it("flags withinTolerance false when the chosen foods cannot reach the targets", async () => {
    // Fat-free foods: the fit can land the calories, never 60 g of fat.
    candidateMocks.listCuratedCandidates.mockResolvedValue([
      candidate("c1", { fatG: 0 }),
      candidate("c2", { fatG: 0 }),
      candidate("c3", { fatG: 0 }),
    ]);
    const res = await app.handle(post());
    expect((await body(res)).data.withinTolerance).toBe(false);
  });

  it("flags withinTolerance true when totals land inside the band", async () => {
    targetMocks.get.mockResolvedValue({
      ...TARGET,
      dailyKcal: 1850,
      proteinG: 135,
      carbsG: 180,
      fatG: 54,
    });
    const res = await app.handle(post());
    expect((await body(res)).data.withinTolerance).toBe(true);
  });

  it("records a usage row once the model was reached", async () => {
    composeDayPlanMock.mockImplementationOnce(
      billed(composeDayPlanMock.getMockImplementation()!),
    );
    await app.handle(post());
    expect(usageMocks.record).toHaveBeenCalledTimes(1);
    expect(usageMocks.record.mock.calls[0]![0].usage).toEqual(BILLED_USAGE);
    expect(usageMocks.record.mock.calls[0]![0].endpoint).toBe(
      "/nutrition/ai/plan-generate",
    );
  });

  it("maps a truncated/garbled model response to 503 (unavailable) or 422 (unreadable)", async () => {
    const { AiUnreadableError } = await vi.importActual<
      typeof import("../../../../services/aiBedrockClient")
    >("../../../../services/aiBedrockClient");
    composeDayPlanMock.mockRejectedValue(
      new AiUnreadableError("ai_response_truncated"),
    );
    const res = await app.handle(post());
    expect(res.status).toBe(422);
    // The failed inference still consumed a real call → usage recorded.
    expect(usageMocks.record).toHaveBeenCalledTimes(1);
  });

  it("always sets labelCheckRequired true on a populated draft", async () => {
    const res = await app.handle(post());
    expect((await body(res)).data.labelCheckRequired).toBe(true);
  });

  it("marks a meal containsUnverified when a candidate's allergen tags are unknown", async () => {
    candidateMocks.listCuratedCandidates.mockResolvedValue([
      candidate("c1", { allergenTags: null }),
      candidate("c2"),
      candidate("c3"),
    ]);
    const res = await app.handle(post());
    const parsed = await body(res);
    const meal = parsed.data.meals.find((m: any) =>
      m.items.some((i: any) => i.candidateId === "c1"),
    );
    expect(meal.containsUnverified).toBe(true);
    // The happy-path meals are not spuriously flagged unsafe.
    expect(meal.flaggedUnsafe).toBe(false);
  });

  it("flags a meal unsafe if a POOLED candidate fails the stage-3 avoidance re-run (pool/re-run divergence)", async () => {
    // Simulates the pool filter and the stage-3 re-run diverging: the model
    // composes from `c1`, but the user's preferences reject milk and c1 carries
    // an en:milk tag. Real assembly would filter c1 out and return
    // no_candidates, so it is FORCED through here to reach stage 3 — the test
    // proves the gate is REAL, not a no-op, if a future filter bug lets it slip.
    prefMocks.get.mockResolvedValue({ ...PREFS, avoidAllergens: ["milk"] });
    const milk = candidate("c1", { allergenTags: ["en:milk"] });
    assembleCandidatesMock.mockReturnValueOnce({
      candidates: [milk],
      stats: {
        fetched: 1,
        kept: 1,
        deduped: 0,
        capped: 0,
        rejectedByRule: {},
      },
    });
    composeDayPlanMock.mockResolvedValue({
      meals: [
        {
          name: "Cheesy",
          reason: "r",
          logSlot: "lunch",
          items: [{ candidateId: "c1", servings: 1 }],
        },
      ],
      usage: { modelId: "m", latencyMs: 1, inputTokens: 1, outputTokens: 1 },
    });
    const res = await app.handle(post());
    const parsed = await body(res);
    expect(parsed.data.meals[0].flaggedUnsafe).toBe(true);
  });

  it("re-sizes an oversized generated meal under its ceiling instead of flagging it", async () => {
    composeDayPlanMock.mockResolvedValue({
      meals: [
        {
          name: "Double dinner",
          reason: "r",
          logSlot: "dinner",
          items: [{ candidateId: "c1", servings: 2 }],
        },
      ],
      usage: { modelId: "m", latencyMs: 1, inputTokens: 1, outputTokens: 1 },
    });
    const parsed = await body(await app.handle(post()));
    // 2 x 600 = 1,200 is over the 900 kcal one-plate ceiling (2,000 / 3 x
    // 1.35); the server sizes it to 1.5 servings rather than asking for a swap.
    expect(parsed.data.meals[0].items[0].servings).toBe(1.5);
    expect(parsed.data.meals[0].kcal).toBe(900);
    expect(parsed.data.meals[0].flaggedPortion).toBe(false);
  });

  it("applies the lower calorie ceiling to a generated snack", async () => {
    composeDayPlanMock.mockResolvedValue({
      meals: [
        {
          name: "Oversized snack",
          reason: "r",
          logSlot: "snack",
          items: [{ candidateId: "c1", servings: 1 }],
        },
      ],
      usage: { modelId: "m", latencyMs: 1, inputTokens: 1, outputTokens: 1 },
    });

    const parsed = await body(await app.handle(post()));
    // c1 is 600 kcal: below the normal 900 kcal meal ceiling for this target
    // (a dinner would be grown to 1.5 servings, see above), but above the
    // 500 kcal snack ceiling (2,000 / 3 x 0.75) - so it is cut to 0.75.
    expect(parsed.data.meals[0].items[0].servings).toBe(0.75);
    expect(parsed.data.meals[0].kcal).toBe(450);
    expect(parsed.data.meals[0].flaggedPortion).toBe(false);
  });

  it("still flags a meal whose smallest portion is over its ceiling (safety net)", async () => {
    candidateMocks.listCuratedCandidates.mockResolvedValue([
      candidate("c1", { kcal: 1_800 }),
    ]);
    composeDayPlanMock.mockResolvedValue({
      meals: [
        {
          name: "Feast snack",
          reason: "r",
          logSlot: "snack",
          items: [{ candidateId: "c1", servings: 1 }],
        },
      ],
      usage: { modelId: "m", latencyMs: 1, inputTokens: 1, outputTokens: 1 },
    });
    const parsed = await body(await app.handle(post({ mealsPerDay: 6 })));
    // 0.25 x 1,800 = 450 > the 250 kcal snack ceiling of a six-meal day.
    expect(parsed.data.meals[0].items[0].servings).toBe(0.25);
    expect(parsed.data.meals[0].flaggedPortion).toBe(true);
  });

  // Staging review (10 Dec): Brad's 1,500 kcal day came back at 2,417 with
  // four of five meals flagged "needs a swap" — every flag was the one-plate
  // portion ceiling, none was an allergen.
  it("lands a five-meal 1,500 kcal day on target with no meal flagged", async () => {
    targetMocks.get.mockResolvedValue({
      ...TARGET,
      dailyKcal: 1500,
      proteinG: 150,
      carbsG: 113,
      fatG: 50,
    });
    candidateMocks.listCuratedCandidates.mockResolvedValue([
      candidate("oats", { kcal: 212, proteinG: 6, carbsG: 36, fatG: 4 }),
      candidate("whey", { kcal: 120, proteinG: 24, carbsG: 3, fatG: 1.5 }),
      candidate("tikka", { kcal: 420, proteinG: 38, carbsG: 45, fatG: 10 }),
      candidate("tuna", { kcal: 105, proteinG: 25, carbsG: 0, fatG: 1 }),
      candidate("bread", { kcal: 180, proteinG: 6, carbsG: 32, fatG: 3 }),
      candidate("wings", { kcal: 460, proteinG: 30, carbsG: 20, fatG: 29 }),
      candidate("lamb", { kcal: 440, proteinG: 42, carbsG: 0, fatG: 30 }),
      candidate("salad", { kcal: 151, proteinG: 3, carbsG: 6, fatG: 13 }),
    ]);
    const meals = [
      { name: "Breakfast", logSlot: "breakfast" },
      { name: "Lunch", logSlot: "lunch" },
      { name: "Snack", logSlot: "snack" },
      { name: "Pre-workout", logSlot: "snack" },
      { name: "Dinner", logSlot: "dinner" },
    ];
    const dish = (position: number, logSlot: string, items: any[]) => ({
      name: `Dish ${position}`,
      reason: "r",
      logSlot,
      position,
      items,
    });
    composeDayPlanMock.mockResolvedValue({
      meals: [
        dish(0, "breakfast", [
          { candidateId: "oats", servings: 1 },
          { candidateId: "whey", servings: 1 },
        ]),
        dish(1, "lunch", [{ candidateId: "tikka", servings: 1.25 }]),
        dish(2, "snack", [
          { candidateId: "tuna", servings: 1 },
          { candidateId: "bread", servings: 1 },
        ]),
        dish(3, "snack", [{ candidateId: "wings", servings: 1.25 }]),
        dish(4, "dinner", [
          { candidateId: "lamb", servings: 1 },
          { candidateId: "salad", servings: 1 },
        ]),
      ],
      outputCount: 5,
      usage: { modelId: "m", latencyMs: 1, inputTokens: 1, outputTokens: 1 },
    });

    const parsed = await body(await app.handle(post({ meals })));

    // As composed the day was 332 + 525 + 285 + 575 + 591 = 2,308 kcal.
    expect(Math.abs(parsed.data.totals.kcal - 1500)).toBeLessThanOrEqual(105);
    expect(parsed.data.meals).toHaveLength(5);
    for (const meal of parsed.data.meals) {
      expect(meal.flaggedPortion).toBe(false);
      expect(meal.flaggedUnsafe).toBe(false);
    }
    // Each meal's share was in the prompt: meals 375, snacks 187.5.
    expect(composeDayPlanMock.mock.calls[0]![0].mealKcalTargets).toEqual([
      375, 375, 187.5, 187.5, 375,
    ]);
  });
});

it.each(["chicken free-range", "chicken free of hormones"])(
  "forwards full saved context and request verbatim: %s",
  async (steer) => {
    const preferences = {
      ...PREFS,
      dietaryPatterns: ["halal"],
      avoidAllergens: ["peanuts"],
      avoidFoods: [
        "all fish except tinned tuna for sandwiches",
        "chicken free-range",
        "chicken free of hormones",
      ],
      likedFoods: ["yogurt with berries"],
    };
    prefMocks.get.mockResolvedValue(preferences);
    const notWantedMeals = [
      {
        name: "Grilled prawns and mushrooms",
        ingredients: ["Prawns", "Mushrooms"],
      },
    ];
    const response = await app.handle(post({ steer, notWantedMeals }));
    expect(response.status).toBe(200);
    expect(composeDayPlanMock).toHaveBeenCalledWith(
      expect.objectContaining({
        dietaryPatterns: preferences.dietaryPatterns,
        avoidAllergens: preferences.avoidAllergens,
        avoidFoods: preferences.avoidFoods,
        likedFoods: preferences.likedFoods,
        effortLevel: preferences.effortLevel,
        steer,
        notWantedMeals,
      }),
      expect.anything(),
    );
  },
);
it.each(
  [
    Array.from({ length: 21 }, () => ({
      name: "Rejected meal",
      ingredients: [],
    })),
    [{ name: "x".repeat(121), ingredients: [] }],
    [{ name: "Meal", ingredients: Array(13).fill("food") }],
    [{ name: "Meal", ingredients: ["x".repeat(121)] }],
  ].map((notWantedMeals) => ({ notWantedMeals })),
)(
  "rejects oversized session context before inference",
  async ({ notWantedMeals }) => {
    const steer = "quick meal";
    const response = await app.handle(post({ steer, notWantedMeals }));
    expect(response.status).toBe(422);
    expect(composeDayPlanMock).not.toHaveBeenCalled();
  },
);
it("preserves the entire bounded rejection history", async () => {
  const steer = "quick meal";
  const notWantedMeals = Array.from({ length: 20 }, (_, i) => ({
    name: `Rejected meal ${i}`,
    ingredients: Array.from({ length: 12 }, (_, j) => `Ingredient ${j}`),
  }));
  const response = await app.handle(post({ steer, notWantedMeals }));
  expect(response.status).toBe(200);
  expect(composeDayPlanMock.mock.calls[0][0].notWantedMeals).toEqual(
    notWantedMeals,
  );
});

// PER-119 (Design D) — `meals: [{name, logSlot}]` in place of `mealsPerDay`.
describe("POST /nutrition/ai/plan-generate with Your meals", () => {
  const MEALS = [
    { name: "Pre-gym", logSlot: "breakfast" },
    { name: "Desk lunch", logSlot: "lunch" },
    { name: "Family dinner", logSlot: "dinner" },
  ];
  const composed = (position: number, logSlot: string, id: string) => ({
    name: `Dish ${position}`,
    reason: "fits",
    logSlot,
    position,
    items: [{ candidateId: id, servings: 1 }],
  });
  const usage = {
    modelId: "m",
    latencyMs: 10,
    inputTokens: 1,
    outputTokens: 1,
  };

  it("composes one meal per named meal and labels each with its name and slot", async () => {
    composeDayPlanMock.mockResolvedValue({
      meals: [
        composed(0, "breakfast", "c1"),
        composed(1, "lunch", "c2"),
        composed(2, "dinner", "c3"),
      ],
      outputCount: 3,
      usage,
    });
    const res = await app.handle(post({ meals: MEALS, mealsPerDay: 5 }));
    expect(res.status).toBe(200);
    const parsed = await body(res);
    expect(parsed.data.mealsPerDay).toBe(3);
    expect(
      parsed.data.meals.map((m: any) => [m.label, m.logSlot, m.name]),
    ).toEqual([
      ["Pre-gym", "breakfast", "Dish 0"],
      ["Desk lunch", "lunch", "Dish 1"],
      ["Family dinner", "dinner", "Dish 2"],
    ]);
    const arg = composeDayPlanMock.mock.calls[0]![0];
    expect(arg.mealsPerDay).toBe(3);
    expect(arg.namedMeals).toEqual(MEALS);
  });

  it("keeps each label on its own meal when the composer dropped one (index kept)", async () => {
    // The model returned 3 meals; meal 2 was dropped for a non-member id.
    composeDayPlanMock.mockResolvedValue({
      meals: [composed(0, "breakfast", "c1"), composed(2, "dinner", "c3")],
      outputCount: 3,
      usage,
    });
    const parsed = await body(await app.handle(post({ meals: MEALS })));
    expect(parsed.data.meals.map((m: any) => [m.label, m.name])).toEqual([
      ["Pre-gym", "Dish 0"],
      ["Family dinner", "Dish 2"],
    ]);
  });

  it("realigns by slot when the model SKIPPED a meal", async () => {
    // Only 2 meals returned for 3: index 1 is really the dinner.
    composeDayPlanMock.mockResolvedValue({
      meals: [composed(0, "breakfast", "c1"), composed(1, "dinner", "c3")],
      outputCount: 2,
      usage,
    });
    const parsed = await body(await app.handle(post({ meals: MEALS })));
    expect(
      parsed.data.meals.map((m: any) => [m.label, m.logSlot, m.name]),
    ).toEqual([
      ["Pre-gym", "breakfast", "Dish 0"],
      ["Family dinner", "dinner", "Dish 1"],
    ]);
  });

  it("realigns by slot when the model REORDERED the meals", async () => {
    composeDayPlanMock.mockResolvedValue({
      meals: [
        composed(0, "dinner", "c3"),
        composed(1, "breakfast", "c1"),
        composed(2, "lunch", "c2"),
      ],
      outputCount: 3,
      usage,
    });
    const parsed = await body(await app.handle(post({ meals: MEALS })));
    expect(
      parsed.data.meals.map((m: any) => [m.label, m.logSlot, m.name]),
    ).toEqual([
      ["Pre-gym", "breakfast", "Dish 1"],
      ["Desk lunch", "lunch", "Dish 2"],
      ["Family dinner", "dinner", "Dish 0"],
    ]);
  });

  it.each([
    [
      "an ambiguous slot (two requested snacks) after a skip",
      [
        { name: "Morning snack", logSlot: "snack" },
        { name: "Lunch", logSlot: "lunch" },
        { name: "Evening snack", logSlot: "snack" },
      ],
      [composed(0, "snack", "c1"), composed(1, "lunch", "c2")],
      2,
    ],
    [
      "a slot no requested meal has",
      MEALS,
      [composed(0, "breakfast", "c1"), composed(1, "snack", "c2")],
      2,
    ],
    [
      "two meals claiming the same slot",
      MEALS,
      [
        composed(0, "breakfast", "c1"),
        composed(1, "breakfast", "c2"),
        composed(2, "dinner", "c3"),
      ],
      3,
    ],
    ["no meals left to label", MEALS, [], 2],
  ])(
    "422s ai_unreadable for %s, and still counts the call",
    async (_label, meals, composedMeals, outputCount) => {
      composeDayPlanMock.mockResolvedValue({
        meals: composedMeals,
        outputCount,
        usage,
      });
      const res = await app.handle(post({ meals }));
      expect(res.status).toBe(422);
      expect(await body(res)).toEqual({ error: "ai_unreadable" });
      // Same as every unreadable generate: the model was reached, so it
      // counts against the daily ceiling.
      expect(usageMocks.record).toHaveBeenCalledTimes(1);
    },
  );

  it("uses the snack ceiling for a named meal in the snack slot", async () => {
    candidateMocks.listCuratedCandidates.mockResolvedValue([
      candidate("c1", { kcal: 550 }),
    ]);
    composeDayPlanMock.mockResolvedValue({
      meals: [composed(0, "breakfast", "c1"), composed(2, "snack", "c1")],
      outputCount: 4,
      usage,
    });
    // 4 meals of 2,000 kcal: meal ceiling 675, snack ceiling 375.
    const parsed = await body(
      await app.handle(
        post({
          meals: [
            { name: "Big breakfast", logSlot: "breakfast" },
            { name: "Lunch", logSlot: "lunch" },
            { name: "Afternoon", logSlot: "snack" },
            { name: "Dinner", logSlot: "dinner" },
          ],
        }),
      ),
    );
    expect(parsed.data.meals.map((m: any) => m.logSlot)).toEqual([
      "breakfast",
      "snack",
    ]);
    // The 550 kcal snack is cut under the 375 kcal snack ceiling.
    expect(parsed.data.meals[1].kcal).toBeLessThanOrEqual(375);
    expect(parsed.data.meals.map((m: any) => m.flaggedPortion)).toEqual([
      false,
      false,
    ]);
  });

  it("leaves the 1.2.0 response unchanged without meals (no label)", async () => {
    const parsed = await body(await app.handle(post({})));
    expect(parsed.data.mealsPerDay).toBe(3);
    for (const meal of parsed.data.meals) {
      expect(meal).not.toHaveProperty("label");
    }
    expect(composeDayPlanMock.mock.calls[0]![0]).not.toHaveProperty(
      "namedMeals",
    );
  });

  it.each([
    [[{ name: "Only one", logSlot: "lunch" }]],
    [Array.from({ length: 7 }, () => ({ name: "M", logSlot: "lunch" }))],
    [
      [
        { name: "", logSlot: "lunch" },
        { name: "B", logSlot: "dinner" },
      ],
    ],
    [
      [
        { name: "x".repeat(41), logSlot: "lunch" },
        { name: "B", logSlot: "dinner" },
      ],
    ],
    [
      [
        { name: "A", logSlot: "brunch" },
        { name: "B", logSlot: "dinner" },
      ],
    ],
  ])("rejects an invalid meals list before inference", async (meals) => {
    expect((await app.handle(post({ meals }))).status).toBe(422);
    expect(composeDayPlanMock).not.toHaveBeenCalled();
  });
});

// ── PER-157: keep the day for reopening; a tap is always fresh ──────────────

describe("POST /nutrition/ai/plan-generate — kept for reopening (PER-157)", () => {
  const BODY = {
    planDate: "2026-11-30",
    effortLevel: "quick",
    steer: "high protein",
    meals: [
      { name: "Breakfast", logSlot: "breakfast" },
      { name: "Lunch", logSlot: "lunch" },
      { name: "Dinner", logSlot: "dinner" },
    ],
  };

  beforeEach(() => {
    composeDayPlanMock.mockResolvedValue({
      meals: [
        {
          name: "Oats",
          reason: "protein",
          logSlot: "breakfast",
          position: 0,
          items: [{ candidateId: "c1", servings: 1 }],
        },
        {
          name: "Wrap",
          reason: "carbs",
          logSlot: "lunch",
          position: 1,
          items: [{ candidateId: "c2", servings: 1 }],
        },
        {
          name: "Stew",
          reason: "fat",
          logSlot: "dinner",
          position: 2,
          items: [{ candidateId: "c3", servings: 1 }],
        },
      ],
      outputCount: 3,
      usage: { modelId: "m", latencyMs: 10, inputTokens: 1, outputTokens: 1 },
    });
  });

  it("keeps a finished day with the options that made it", async () => {
    const res = await app.handle(post(BODY));
    expect(res.status).toBe(200);
    const data = (await body(res)).data;
    expect(data).not.toHaveProperty("cachedAt");
    expect(fakeResultCache.store).toHaveBeenCalledTimes(1);
    const [userId, stored] = fakeResultCache.store.mock.calls[0]!;
    expect(userId).toBe("test-user-id");
    expect(stored).toMatchObject({
      kind: "plan_generate",
      localDate: "2026-11-30",
      request: {
        planDate: "2026-11-30",
        effortLevel: "quick",
        steer: "high protein",
        meals: BODY.meals,
        mealsPerDay: null,
        notWantedMeals: [],
      },
    });
    expect(stored.result).toEqual(data);
  });

  it("Brad, 30 Nov: Generate again within the window with identical inputs makes an AI call and charges usage", async () => {
    await app.handle(post(BODY));
    fakeResultCache.advance(60_000);
    for (const next of [BODY, { ...BODY, reuseRecent: true }]) {
      const res = await app.handle(post(next));
      expect(res.status).toBe(200);
      expect((await body(res)).data).not.toHaveProperty("cachedAt");
    }
    expect(composeDayPlanMock).toHaveBeenCalledTimes(3);
    expect(usageMocks.record).toHaveBeenCalledTimes(3);
    expect(aiBudget.calls).toHaveLength(3);
    expect(fakeResultCache.rows).toHaveLength(1);
  });

  it("without planDate (older phones), the day is the server's UTC day", async () => {
    const noDate = {
      effortLevel: BODY.effortLevel,
      steer: BODY.steer,
      meals: BODY.meals,
    };
    await app.handle(post(noDate));
    expect(fakeResultCache.store.mock.calls[0]![1].localDate).toBe(
      new Date().toISOString().slice(0, 10),
    );
  });

  it("empty answers are not kept", async () => {
    targetMocks.get.mockResolvedValue(null);
    const res = await app.handle(post(BODY));
    expect((await body(res)).data.emptyReason).toBe("no_targets");
    expect(fakeResultCache.store).not.toHaveBeenCalled();
  });

  it("a failed cache write never fails the request", async () => {
    fakeResultCache.store.mockRejectedValueOnce(new Error("db down"));
    const res = await app.handle(post(BODY));
    expect(res.status).toBe(200);
    expect((await body(res)).data.meals).toHaveLength(3);
  });
});
