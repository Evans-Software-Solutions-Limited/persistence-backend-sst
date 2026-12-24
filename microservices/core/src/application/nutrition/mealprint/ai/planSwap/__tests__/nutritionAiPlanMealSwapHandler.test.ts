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
    return { get: vi.fn() };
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
vi.mock("../../planModel", async () => {
  const actual =
    await vi.importActual<typeof import("../../planModel")>("../../planModel");
  return { ...actual, composeDayPlan: composeDayPlanMock };
});

import { nutritionAiPlanMealSwapHandler } from "../nutritionAiPlanMealSwapHandler";
import { coreErrorHandler } from "../../../../../../shared/errorHandler";
import Elysia from "elysia";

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
    kcal: 400,
    proteinG: 30,
    carbsG: 40,
    fatG: 12,
    servingLabel: "1 serving",
    servingBasis: "declared" as const,
    maxServings: 2,
    allergenTags: [] as string[] | null,
    categoryTags: null,
    isOwn: false,
    ...over,
  };
}

const app = new Elysia()
  .use(coreErrorHandler)
  .use(nutritionAiPlanMealSwapHandler);

function post(over: Record<string, unknown> = {}, auth = true) {
  const defaultBody = {
    dayTarget: { kcal: 2000, proteinG: 150, carbsG: 200, fatG: 60 },
    heldTotals: { kcal: 1400, proteinG: 110, carbsG: 150, fatG: 44 },
    logSlot: "dinner",
  };
  return new Request("http://localhost/nutrition/ai/plan-meal-swap", {
    method: "POST",
    body: JSON.stringify({ ...defaultBody, ...over }),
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
  assertEntitlementMock.mockResolvedValue({ allowed: true });
  usageMocks.countForUserToday.mockResolvedValue(0);
  usageMocks.record.mockResolvedValue(undefined);
  prefMocks.get.mockResolvedValue(PREFS);
  candidateMocks.listCuratedCandidates.mockResolvedValue([candidate("c1")]);
  candidateMocks.listOwnFoodCandidates.mockResolvedValue([]);
  candidateMocks.listOwnRecipeCandidates.mockResolvedValue([]);
  candidateMocks.listOwnMealCandidates.mockResolvedValue([]);
  composeDayPlanMock.mockResolvedValue({
    meals: [
      {
        name: "Salmon & rice",
        reason: "fills the gap",
        logSlot: "breakfast", // deliberately wrong — the handler must override
        items: [{ candidateId: "c1", servings: 1 }],
      },
    ],
    usage: { modelId: "m", latencyMs: 5, inputTokens: 1, outputTokens: 1 },
  });
});

describe("POST /nutrition/ai/plan-meal-swap", () => {
  it("402s an unentitled caller", async () => {
    assertEntitlementMock.mockResolvedValue({
      allowed: false,
      reason: "tier",
      currentTier: "premium",
      upgradeTo: "premium_plus",
      upgradePriceMonthly: 29.99,
    });
    expect((await app.handle(post())).status).toBe(402);
  });

  it("429s at the swap ceiling", async () => {
    usageMocks.countForUserToday.mockResolvedValue(10);
    expect((await app.handle(post())).status).toBe(429);
    expect(composeDayPlanMock).not.toHaveBeenCalled();
  });

  it("429s ai_budget_exhausted when the AI spend budget is spent, without calling the model", async () => {
    aiBudget.allowed = false;
    const res = await app.handle(post());
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "ai_budget_exhausted" });
    expect(composeDayPlanMock).not.toHaveBeenCalled();
    expect(usageMocks.record).not.toHaveBeenCalled();
    expect(aiBudget.calls.at(-1)?.[1]).toBe("/nutrition/ai/plan-meal-swap");
  });

  it("composes ONE meal against the REMAINING budget (day target minus held)", async () => {
    await app.handle(post());
    const arg = composeDayPlanMock.mock.calls[0]![0];
    // 2000-1400 = 600 kcal remaining; 150-110 = 40 protein.
    expect(arg.target.kcal).toBe(600);
    expect(arg.target.proteinG).toBe(40);
    expect(arg.mealsPerDay).toBe(1);
    expect(arg.maxMealKcal).toBe(600);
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

  it("re-sizes an oversized replacement to what is left of the day", async () => {
    composeDayPlanMock.mockResolvedValue({
      meals: [
        {
          name: "Too large",
          reason: "r",
          logSlot: "dinner",
          items: [{ candidateId: "c1", servings: 2 }],
        },
      ],
      usage: { modelId: "m", latencyMs: 1, inputTokens: 1, outputTokens: 1 },
    });
    const res = await app.handle(post());
    expect(res.status).toBe(200);
    const parsed = await body(res);
    // 2 x 400 = 800 against 600 kcal left: sized to 1.5 servings.
    expect(parsed.data.meal.items[0].servings).toBe(1.5);
    expect(parsed.data.meal.kcal).toBe(600);
  });

  it("rejects a replacement whose smallest portion is over the ceiling", async () => {
    candidateMocks.listCuratedCandidates.mockResolvedValue([
      candidate("c1", { kcal: 3000 }),
    ]);
    composeDayPlanMock.mockResolvedValue({
      meals: [
        {
          name: "Too large",
          reason: "r",
          logSlot: "dinner",
          items: [{ candidateId: "c1", servings: 2 }],
        },
      ],
      usage: { modelId: "m", latencyMs: 1, inputTokens: 1, outputTokens: 1 },
    });
    const res = await app.handle(post());
    expect(res.status).toBe(422);
    expect(await body(res)).toEqual({ error: "ai_unreadable" });
  });

  it("uses the lower snack ceiling for a snack replacement", async () => {
    candidateMocks.listCuratedCandidates.mockResolvedValue([
      candidate("c1", { kcal: 550 }),
    ]);
    const res = await app.handle(post({ logSlot: "snack", mealsPerDay: 4 }));

    expect(composeDayPlanMock.mock.calls[0]![0].maxMealKcal).toBe(375);
    // 550 kcal is cut under the 375 kcal snack ceiling (0.5 servings).
    expect(res.status).toBe(200);
    const parsed = await body(res);
    expect(parsed.data.meal.kcal).toBeLessThanOrEqual(375);
    expect(parsed.data.meal.items[0].servings).toBe(0.5);
  });

  it("keeps the slot the client asked to fill, not the model's choice", async () => {
    const res = await app.handle(post({ logSlot: "dinner" }));
    const parsed = await body(res);
    // The model returned logSlot 'breakfast'; the handler must force 'dinner'.
    expect(parsed.data.meal.logSlot).toBe("dinner");
  });

  it("recomputes the meal's macros from the candidate row", async () => {
    // Held so one serving exactly fills what is left (no re-size).
    const res = await app.handle(
      post({
        heldTotals: { kcal: 1600, proteinG: 120, carbsG: 160, fatG: 48 },
      }),
    );
    const parsed = await body(res);
    expect(parsed.data.meal.kcal).toBe(400);
    expect(parsed.data.meal.proteinG).toBe(30);
  });

  // Mealprint gaps 1+2: a swap-in item needs the same kind + per-serving
  // macros as generate, so a recipe/meal-kind replacement routes correctly
  // on accept and the draft can recompute servings edits client-side.
  it("carries the swapped item's candidate kind and per-serving macros", async () => {
    candidateMocks.listOwnRecipeCandidates.mockResolvedValue([
      candidate("r1", { kind: "recipe", kcal: 500, proteinG: 40 }),
    ]);
    composeDayPlanMock.mockResolvedValue({
      meals: [
        {
          name: "Chilli",
          reason: "fills the gap",
          logSlot: "breakfast",
          items: [{ candidateId: "r1", servings: 1 }],
        },
      ],
      usage: { modelId: "m", latencyMs: 5, inputTokens: 1, outputTokens: 1 },
    });

    const res = await app.handle(post());
    const parsed = await body(res);
    const [item] = parsed.data.meal.items;
    expect(item.kind).toBe("recipe");
    expect(item.kcal).toBe(500);
    expect(item.proteinG).toBe(40);
  });

  it("returns budget_exhausted (no model call) when held meals already meet the day", async () => {
    const res = await app.handle(
      post({
        heldTotals: { kcal: 1990, proteinG: 149, carbsG: 199, fatG: 59 },
      }),
    );
    expect(res.status).toBe(200);
    expect((await body(res)).data.emptyReason).toBe("budget_exhausted");
    expect(composeDayPlanMock).not.toHaveBeenCalled();
    expect(usageMocks.record).not.toHaveBeenCalled();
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

  it("returns no_candidates when the pool is empty after filtering", async () => {
    candidateMocks.listCuratedCandidates.mockResolvedValue([]);
    const res = await app.handle(post());
    expect((await body(res)).data.emptyReason).toBe("no_candidates");
    expect(composeDayPlanMock).not.toHaveBeenCalled();
  });

  it("records a usage row once the model was reached", async () => {
    composeDayPlanMock.mockImplementationOnce(
      billed(composeDayPlanMock.getMockImplementation()!),
    );
    await app.handle(post());
    expect(usageMocks.record).toHaveBeenCalledTimes(1);
    expect(usageMocks.record.mock.calls[0]![0].usage).toEqual(BILLED_USAGE);
    expect(usageMocks.record.mock.calls[0]![0].endpoint).toBe(
      "/nutrition/ai/plan-meal-swap",
    );
  });

  it("rejects a body missing dayTarget", async () => {
    const res = await app.handle(
      new Request("http://localhost/nutrition/ai/plan-meal-swap", {
        method: "POST",
        body: JSON.stringify({ heldTotals: {}, logSlot: "dinner" }),
        headers: {
          "Content-Type": "application/json",
          authorization: "Bearer token",
        },
      }),
    );
    expect(res.status).toBe(422);
  });
});

it("rejects a swap item when an allergen tag changes after assembly", async () => {
  prefMocks.get.mockResolvedValue({ ...PREFS, avoidAllergens: ["fish"] });
  const row = candidate("c1");
  candidateMocks.listCuratedCandidates.mockResolvedValue([row]);
  composeDayPlanMock.mockImplementationOnce(async () => {
    row.allergenTags = ["en:fish"];
    return {
      meals: [
        {
          name: "Dinner",
          reason: "r",
          logSlot: "dinner",
          items: [{ candidateId: "c1", servings: 1 }],
        },
      ],
      usage: { modelId: "m", latencyMs: 1, inputTokens: 1, outputTokens: 1 },
    };
  });
  expect((await app.handle(post())).status).toBe(422);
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

it("retains the original day request alongside swap feedback", async () => {
  const response = await app.handle(
    post({
      originalRequest: "Eggs for breakfast and chicken free-range for dinner",
      steer: "Make it quick",
      notWantedMeals: [
        { name: "Chicken stew", ingredients: ["Chicken", "Potatoes"] },
      ],
    }),
  );
  expect(response.status).toBe(200);
  expect(composeDayPlanMock.mock.calls[0][0]).toMatchObject({
    originalRequest: "Eggs for breakfast and chicken free-range for dinner",
    steer: "Make it quick",
    targetLogSlot: "dinner",
  });
});
it("bounds the original request before inference", async () => {
  expect(
    (await app.handle(post({ originalRequest: "x".repeat(201) }))).status,
  ).toBe(422);
  expect(composeDayPlanMock).not.toHaveBeenCalled();
});
