/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Per-user AI spend budget (spec-29 Phase 1). Allowed by default; a test flips
// `aiBudget.allowed` to prove the 429 path.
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

const entryMocks = { listByDate: vi.fn() };
const targetMocks = { get: vi.fn() };
const prefMocks = { get: vi.fn() };
const usageMocks = { countForUserToday: vi.fn(), record: vi.fn() };
const candidateMocks = {
  listCuratedCandidates: vi.fn(),
  listOwnFoodCandidates: vi.fn(),
  listOwnRecipeCandidates: vi.fn(),
  listOwnMealCandidates: vi.fn(),
};
const assertEntitlementMock = vi.fn();
const composeSuggestionsMock = vi.fn();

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

vi.mock("../../../../../repositories/nutritionEntryRepository", () => ({
  NutritionEntryRepository: vi.fn().mockImplementation(function () {
    return entryMocks;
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
vi.mock("../../../../../repositories/aiUsageLogRepository", () => ({
  AiUsageLogRepository: vi.fn().mockImplementation(function () {
    return usageMocks;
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
import { fakeResultCache } from "../../__tests__/fakeResultCache";
import { MEALPRINT_CACHE_TTL_MS } from "../../resultCache";
vi.mock("../../suggestModel", async () => {
  const actual =
    await vi.importActual<typeof import("../../suggestModel")>(
      "../../suggestModel",
    );
  return { ...actual, composeSuggestions: composeSuggestionsMock };
});

const TARGET = {
  userId: "test-user-id",
  dailyKcal: 2200,
  proteinG: 170,
  carbsG: 240,
  fatG: 70,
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
  mealsPerDay: 4,
  effortLevel: "balanced" as const,
  locale: "en-GB",
  updatedAt: null,
  isDefault: true,
};

const CANDIDATE = {
  kind: "food" as const,
  id: "yog",
  name: "Greek Yogurt",
  kcal: 170,
  proteinG: 17,
  carbsG: 7,
  fatG: 1,
  servingLabel: "170 g",
  servingBasis: "declared" as const,
  maxServings: 2,
  allergenTags: [] as string[] | null,
  categoryTags: [] as string[] | null,
  isOwn: false,
};

function post(
  body: unknown = { shape: "either", date: "2026-08-03" },
  auth = true,
) {
  return new Request("http://localhost/nutrition/ai/meal-suggest", {
    method: "POST",
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      ...(auth ? { authorization: "Bearer token" } : {}),
    },
  });
}

/**
 * The handler mounted behind `coreErrorHandler`, because the `EntitlementError`
 * → **402** mapping lives in that error handler and not in the route. Testing the
 * route in isolation would report a 500 for a deny and quietly assert nothing
 * about the paywall's actual status code (the `workoutsCreateHandler` suite makes
 * the same point).
 */
async function handler() {
  const { default: Elysia } = await import("elysia");
  const { coreErrorHandler } =
    await import("../../../../../../shared/errorHandler");
  const mod = await import("../nutritionAiMealSuggestHandler");
  return new Elysia()
    .use(coreErrorHandler)
    .use(mod.nutritionAiMealSuggestHandler);
}

describe("nutritionAiMealSuggestHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fakeResultCache.reset();
    assertEntitlementMock.mockResolvedValue({ allowed: true });
    usageMocks.countForUserToday.mockResolvedValue(0);
    usageMocks.record.mockResolvedValue(undefined);
    entryMocks.listByDate.mockResolvedValue([]);
    targetMocks.get.mockResolvedValue(TARGET);
    prefMocks.get.mockResolvedValue(PREFS);
    candidateMocks.listCuratedCandidates.mockResolvedValue([CANDIDATE]);
    candidateMocks.listOwnFoodCandidates.mockResolvedValue([]);
    candidateMocks.listOwnRecipeCandidates.mockResolvedValue([]);
    candidateMocks.listOwnMealCandidates.mockResolvedValue([]);
    composeSuggestionsMock.mockResolvedValue({
      suggestions: [
        {
          name: "Yogurt bowl",
          reason: "fits your protein",
          items: [{ candidateId: "yog", servings: 2 }],
        },
      ],
      usage: {
        modelId: "test-model",
        latencyMs: 900,
        inputTokens: 3000,
        outputTokens: 400,
      },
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
      const h = await handler();
      const response = await h.handle(
        post({ shape: "meal", date: "2026-08-03", steer, notWantedMeals }),
      );
      expect(response.status).toBe(200);
      expect(composeSuggestionsMock).toHaveBeenCalledWith(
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
      const h = await handler();
      const response = await h.handle(
        post({ shape: "meal", date: "2026-08-03", steer, notWantedMeals }),
      );
      expect(response.status).toBe(422);
      expect(composeSuggestionsMock).not.toHaveBeenCalled();
    },
  );
  it("preserves the entire bounded rejection history", async () => {
    const steer = "quick meal";
    const notWantedMeals = Array.from({ length: 20 }, (_, i) => ({
      name: `Rejected meal ${i}`,
      ingredients: Array.from({ length: 12 }, (_, j) => `Ingredient ${j}`),
    }));
    const h = await handler();
    const response = await h.handle(
      post({ shape: "meal", date: "2026-08-03", steer, notWantedMeals }),
    );
    expect(response.status).toBe(200);
    expect(composeSuggestionsMock.mock.calls[0][0].notWantedMeals).toEqual(
      notWantedMeals,
    );
  });
  it("requires auth", async () => {
    const h = await handler();
    expect((await h.handle(post(undefined, false))).status).toBe(401);
  });

  // ── Guard order ───────────────────────────────────────────────────────────

  it("402s an unentitled caller BEFORE any read or inference", async () => {
    assertEntitlementMock.mockResolvedValue({
      allowed: false,
      reason: "tier",
      currentTier: "premium",
      upgradeTo: "premium_plus",
      upgradePriceMonthly: 29.99,
    });

    const h = await handler();
    const res = await h.handle(post());
    expect(res.status).toBe(402);
    // The paywall is above the reads: an unentitled caller gets neither the
    // feature nor free use of the pipeline's queries.
    expect(usageMocks.countForUserToday).not.toHaveBeenCalled();
    expect(targetMocks.get).not.toHaveBeenCalled();
    expect(composeSuggestionsMock).not.toHaveBeenCalled();
    // No usage row: nothing reached the model.
    expect(usageMocks.record).not.toHaveBeenCalled();
  });

  it("429s at the daily ceiling, without an inference or a usage row", async () => {
    usageMocks.countForUserToday.mockResolvedValue(20);
    const h = await handler();
    const res = await h.handle(post());
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "ai_daily_limit" });
    expect(composeSuggestionsMock).not.toHaveBeenCalled();
    expect(usageMocks.record).not.toHaveBeenCalled();
  });

  it("429s ai_budget_exhausted when the AI spend budget is spent, without calling the model", async () => {
    aiBudget.allowed = false;
    const h = await handler();
    const res = await h.handle(post());
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "ai_budget_exhausted" });
    expect(composeSuggestionsMock).not.toHaveBeenCalled();
    expect(usageMocks.record).not.toHaveBeenCalled();
    expect(aiBudget.calls.at(-1)?.[1]).toBe("/nutrition/ai/meal-suggest");
  });

  it("gates on meal_ai, not ai_access", async () => {
    // `ai_access` is true on every paid tier, so gating on it would hand Mealprint
    // to £12.99 Premium — the hard-gate decision (no taster) would be a no-op.
    const h = await handler();
    await h.handle(post());
    expect(assertEntitlementMock).toHaveBeenCalledWith(
      "test-user-id",
      "meal_ai",
    );
  });

  // ── The 200-with-emptyReason decisions ────────────────────────────────────

  it("returns 200 + no_targets when the user has no Fuel targets", async () => {
    targetMocks.get.mockResolvedValue(null);
    const h = await handler();
    const res = await h.handle(post());
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.emptyReason).toBe("no_targets");
    expect(body.data.suggestions).toEqual([]);
    // Not a failure — a state the client can explain precisely — and it must not
    // consume the daily ceiling.
    expect(usageMocks.record).not.toHaveBeenCalled();
  });

  it("returns 200 + budget_exhausted when almost nothing is left", async () => {
    entryMocks.listByDate.mockResolvedValue([
      { kcal: 2180, proteinG: 165, carbsG: 235, fatG: 68, mealSlot: "dinner" },
    ]);
    const h = await handler();
    const res = await h.handle(post());
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).data.emptyReason).toBe(
      "budget_exhausted",
    );
    expect(composeSuggestionsMock).not.toHaveBeenCalled();
  });

  // ── Occasions (amendment 2026-08 § A) ─────────────────────────────────────

  it("skips the budget_exhausted pre-check for a cheat meal (decision 1)", async () => {
    // ⚠ Without the occasion !== "cheat_meal" guard in the handler, this would
    // 200 with emptyReason=budget_exhausted and never reach the model — exactly
    // the failure this test is written to catch. The "Have it" tag is what
    // exempts this suggestion from the (still-active) kcal_overshoot check
    // downstream, so a genuine 200 with a real suggestion requires it.
    entryMocks.listByDate.mockResolvedValue([
      { kcal: 2180, proteinG: 165, carbsG: 235, fatG: 68, mealSlot: "dinner" },
    ]);
    composeSuggestionsMock.mockResolvedValue({
      suggestions: [
        {
          name: "Indulgent",
          reason: "you earned it",
          items: [{ candidateId: "yog", servings: 2 }],
          cheat: true,
          isOrder: false,
          tag: "Have it",
        },
      ],
      usage: {
        modelId: "test-model",
        latencyMs: 900,
        inputTokens: 3000,
        outputTokens: 400,
      },
    });
    const h = await handler();
    const res = await h.handle(
      post({ shape: "either", date: "2026-08-03", occasion: "cheat_meal" }),
    );
    expect(composeSuggestionsMock).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.emptyReason).toBeNull();
    expect(body.data.suggestions[0].kcal).toBe(340);
  });

  it("still applies budget_exhausted for on_plan and eating_out", async () => {
    entryMocks.listByDate.mockResolvedValue([
      { kcal: 2180, proteinG: 165, carbsG: 235, fatG: 68, mealSlot: "dinner" },
    ]);
    const h = await handler();

    const onPlanRes = await h.handle(
      post({ shape: "either", date: "2026-08-03", occasion: "on_plan" }),
    );
    expect(((await onPlanRes.json()) as any).data.emptyReason).toBe(
      "budget_exhausted",
    );

    const eatingOutRes = await h.handle(
      post({ shape: "either", date: "2026-08-03", occasion: "eating_out" }),
    );
    expect(((await eatingOutRes.json()) as any).data.emptyReason).toBe(
      "budget_exhausted",
    );
    expect(composeSuggestionsMock).not.toHaveBeenCalled();
  });

  it("defaults occasion to on_plan when omitted", async () => {
    const h = await handler();
    await h.handle(post({ shape: "either", date: "2026-08-03" }));
    expect(composeSuggestionsMock.mock.calls[0][0].occasion).toBe("on_plan");
  });

  it("threads the requested occasion into composeSuggestions", async () => {
    const h = await handler();
    await h.handle(
      post({ shape: "either", date: "2026-08-03", occasion: "eating_out" }),
    );
    expect(composeSuggestionsMock.mock.calls[0][0].occasion).toBe("eating_out");
  });

  it("rejects an unknown occasion", async () => {
    const h = await handler();
    const res = await h.handle(
      post({ shape: "either", date: "2026-08-03", occasion: "brunch" }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(composeSuggestionsMock).not.toHaveBeenCalled();
  });

  it("widens the candidate kcal ceiling for a cheat meal so indulgent options are not pre-filtered", async () => {
    // Decision 1's "Have it" card can only ever include something over budget if
    // candidate assembly actually FETCHED it — a ceiling pinned to `remaining.kcal`
    // would silently defeat the feature.
    entryMocks.listByDate.mockResolvedValue([
      { kcal: 2100, proteinG: 160, carbsG: 230, fatG: 65, mealSlot: "dinner" },
    ]); // remaining.kcal = 100
    const h = await handler();
    await h.handle(
      post({ shape: "either", date: "2026-08-03", occasion: "cheat_meal" }),
    );
    const args = candidateMocks.listCuratedCandidates.mock.calls[0][0];
    expect(args.maxServingKcal).toBeGreaterThan(100);
  });

  it("returns cheat/isOrder/tag on the final response, verbatim from verification", async () => {
    composeSuggestionsMock.mockResolvedValue({
      suggestions: [
        {
          name: "Have it",
          reason: "you earned it",
          items: [{ candidateId: "yog", servings: 1 }],
          cheat: true,
          isOrder: false,
          tag: "Have it",
        },
      ],
      usage: {
        modelId: "test-model",
        latencyMs: 900,
        inputTokens: 3000,
        outputTokens: 400,
      },
    });
    const h = await handler();
    const res = await h.handle(
      post({ shape: "either", date: "2026-08-03", occasion: "cheat_meal" }),
    );
    const body = (await res.json()) as any;
    expect(body.data.suggestions[0]).toMatchObject({
      cheat: true,
      isOrder: false,
      tag: "Have it",
    });
  });

  it("returns 200 + no_candidates when the pool filters to nothing", async () => {
    // ⚠ The EXPECTED early state while the `foods` tag backfill is outstanding, so
    // it must be a legible answer rather than a generic error.
    candidateMocks.listCuratedCandidates.mockResolvedValue([]);
    const h = await handler();
    const res = await h.handle(post());
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).data.emptyReason).toBe("no_candidates");
    expect(composeSuggestionsMock).not.toHaveBeenCalled();
    expect(usageMocks.record).not.toHaveBeenCalled();
  });

  it("excludes an unsafe candidate before the model ever sees it", async () => {
    prefMocks.get.mockResolvedValue({
      ...PREFS,
      avoidAllergens: ["peanuts"],
    });
    candidateMocks.listCuratedCandidates.mockResolvedValue([
      {
        ...CANDIDATE,
        id: "pb",
        name: "Peanut Butter",
        allergenTags: ["en:peanuts"],
      },
      CANDIDATE,
    ]);

    const h = await handler();
    await h.handle(post());
    const offered = composeSuggestionsMock.mock.calls[0][0].candidates;
    expect(offered.map((c: any) => c.id)).toEqual(["yog"]);
  });

  it("passes the requested allergen constraint down to the SQL layer", async () => {
    prefMocks.get.mockResolvedValue({ ...PREFS, avoidAllergens: ["milk"] });
    const h = await handler();
    await h.handle(post());
    const args = candidateMocks.listCuratedCandidates.mock.calls[0][0];
    expect(args.requireKnownAllergens).toBe(true);
    expect(args.forbiddenAllergenTags).toContain("en:milk");
  });

  it("does not require known allergens when no chip is set", async () => {
    const h = await handler();
    await h.handle(post());
    const args = candidateMocks.listCuratedCandidates.mock.calls[0][0];
    expect(args.requireKnownAllergens).toBe(false);
    expect(args.forbiddenAllergenTags).toEqual([]);
  });

  // ── Success ───────────────────────────────────────────────────────────────

  it("returns verified suggestions with server-computed macros", async () => {
    const h = await handler();
    const res = await h.handle(post());
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.emptyReason).toBeNull();
    expect(body.data.suggestions).toHaveLength(1);
    // 2 × the row's 170 kcal — recomputed here, never taken from the model.
    expect(body.data.suggestions[0].kcal).toBe(340);
    expect(body.data.remaining.kcal).toBe(2200);
  });

  it("writes exactly one usage row for a successful inference", async () => {
    const h = await handler();
    await h.handle(post());
    expect(usageMocks.record).toHaveBeenCalledTimes(1);
    expect(usageMocks.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "test-user-id",
        endpoint: "/nutrition/ai/meal-suggest",
      }),
    );
  });

  it("verifies against the EXACT list handed to the model", async () => {
    // A wider list at verification time would let a filtered-out food back in
    // through the model's selection.
    const h = await handler();
    await h.handle(post());
    const offered = composeSuggestionsMock.mock.calls[0][0].candidates;
    expect(offered).toHaveLength(1);
  });

  // ── Failures ──────────────────────────────────────────────────────────────

  it("422s when every suggestion fails verification, and still bills the inference", async () => {
    // An inference happened, so the ceiling IS consumed — unlike the pre-model
    // empty states above. Retrying is the sensible client action.
    composeSuggestionsMock.mockResolvedValue({
      suggestions: [
        {
          name: "Too big",
          reason: "r",
          items: [{ candidateId: "yog", servings: 6 }],
        },
      ],
      usage: {
        modelId: "test-model",
        latencyMs: 900,
        inputTokens: 3000,
        outputTokens: 400,
      },
    });
    entryMocks.listByDate.mockResolvedValue([
      { kcal: 2000, proteinG: 150, carbsG: 200, fatG: 60, mealSlot: "dinner" },
    ]);

    const h = await handler();
    const res = await h.handle(post());
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "ai_unreadable" });
    expect(usageMocks.record).toHaveBeenCalledTimes(1);
  });

  it("503s on a model outage — no deterministic fallback", async () => {
    // Shipping mechanically-assembled output under a Premium+ badge is worse
    // product than a visible outage (the Loadout precedent).
    const { AiUnavailableError } =
      await import("../../../../services/aiBedrockClient");
    composeSuggestionsMock.mockRejectedValue(
      new AiUnavailableError("bedrock down"),
    );
    const h = await handler();
    const res = await h.handle(post());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "ai_unavailable" });
  });

  it("422s on an unreadable model response", async () => {
    const { AiUnreadableError } =
      await import("../../../../services/aiBedrockClient");
    composeSuggestionsMock.mockRejectedValue(
      new AiUnreadableError("ai_non_member_candidate_id: ghost"),
    );
    const h = await handler();
    expect((await h.handle(post())).status).toBe(422);
  });

  it("does not fail the response when the usage-log write fails", async () => {
    usageMocks.record.mockRejectedValue(new Error("pooler gone"));
    const h = await handler();
    expect((await h.handle(post())).status).toBe(200);
  });

  // ── Body validation ───────────────────────────────────────────────────────

  it.each([
    ["missing date", { shape: "either" }],
    ["malformed date", { shape: "either", date: "03-08-2026" }],
    ["unknown shape", { shape: "brunch", date: "2026-08-03" }],
    [
      "over-long steer",
      { shape: "either", date: "2026-08-03", steer: "x".repeat(500) },
    ],
  ])("rejects %s", async (_label, body) => {
    const h = await handler();
    const res = await h.handle(post(body));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(composeSuggestionsMock).not.toHaveBeenCalled();
  });

  it("accepts an optional steer", async () => {
    const h = await handler();
    const res = await h.handle(
      post({ shape: "snack", date: "2026-08-03", steer: "something sweet" }),
    );
    expect(res.status).toBe(200);
    expect(composeSuggestionsMock.mock.calls[0][0].steer).toBe(
      "something sweet",
    );
  });
});

// ── PER-157: reuse a recent result when nothing changed ─────────────────────

describe("nutritionAiMealSuggestHandler — result cache (PER-157)", () => {
  const BODY = {
    shape: "meal",
    date: "2026-08-03",
    steer: "something warm",
    occasion: "on_plan",
  };
  const ENTRY = {
    id: "e1",
    userId: "test-user-id",
    foodId: "f1",
    recipeId: null,
    mealId: null,
    mealSlot: "breakfast",
    servings: 1,
    kcal: 300,
    proteinG: 20,
    carbsG: 30,
    fatG: 10,
    loggedAt: "2026-08-03T08:00:00.000Z",
    loggedByUserId: null,
    aiEstimated: false,
    aiConfidence: null,
    customName: null,
    userMealId: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    fakeResultCache.reset();
    assertEntitlementMock.mockResolvedValue({ allowed: true });
    usageMocks.countForUserToday.mockResolvedValue(0);
    usageMocks.record.mockResolvedValue(undefined);
    entryMocks.listByDate.mockResolvedValue([ENTRY]);
    targetMocks.get.mockResolvedValue(TARGET);
    prefMocks.get.mockResolvedValue(PREFS);
    candidateMocks.listCuratedCandidates.mockResolvedValue([CANDIDATE]);
    candidateMocks.listOwnFoodCandidates.mockResolvedValue([]);
    candidateMocks.listOwnRecipeCandidates.mockResolvedValue([]);
    candidateMocks.listOwnMealCandidates.mockResolvedValue([]);
    composeSuggestionsMock.mockResolvedValue({
      suggestions: [
        {
          name: "Yogurt bowl",
          reason: "fits your protein",
          items: [{ candidateId: "yog", servings: 2 }],
        },
      ],
      usage: {
        modelId: "test-model",
        latencyMs: 900,
        inputTokens: 3000,
        outputTokens: 400,
      },
    });
  });

  it("keeps a finished result with the options that made it, before replying", async () => {
    const h = await handler();
    const res = await h.handle(post(BODY));
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(fakeResultCache.store).toHaveBeenCalledTimes(1);
    const [userId, stored] = fakeResultCache.store.mock.calls[0]!;
    expect(userId).toBe("test-user-id");
    expect(stored).toMatchObject({
      kind: "meal_suggest",
      localDate: "2026-08-03",
      request: {
        shape: "meal",
        occasion: "on_plan",
        date: "2026-08-03",
        steer: "something warm",
        notWantedMeals: [],
      },
    });
    expect(stored.result).toEqual(body.data);
    // A fresh answer reads exactly as before PER-157.
    expect(body.data).not.toHaveProperty("cachedAt");
  });

  it("cache hit: the same inputs with reuseRecent return the stored result, with no AI call and no charge", async () => {
    const h = await handler();
    const first = (await (await h.handle(post(BODY))).json()) as any;
    expect(composeSuggestionsMock).toHaveBeenCalledTimes(1);
    expect(usageMocks.record).toHaveBeenCalledTimes(1);
    const ceilingChecks = usageMocks.countForUserToday.mock.calls.length;
    const budgetChecks = aiBudget.calls.length;

    const res = await h.handle(post({ ...BODY, reuseRecent: true }));
    expect(res.status).toBe(200);
    const second = (await res.json()) as any;
    const { cachedAt, ...rest } = second.data;
    expect(rest).toEqual(first.data);
    expect(typeof cachedAt).toBe("string");
    // No AI call, no usage row (so nothing is charged against the AI budget
    // or the daily ceiling), and neither guard is even consulted.
    expect(composeSuggestionsMock).toHaveBeenCalledTimes(1);
    expect(usageMocks.record).toHaveBeenCalledTimes(1);
    expect(usageMocks.countForUserToday.mock.calls.length).toBe(ceilingChecks);
    expect(aiBudget.calls.length).toBe(budgetChecks);
    expect(fakeResultCache.store).toHaveBeenCalledTimes(1);
  });

  it("a hit still answers when the daily ceiling and the AI budget are spent", async () => {
    const h = await handler();
    await h.handle(post(BODY));
    usageMocks.countForUserToday.mockResolvedValue(999);
    aiBudget.allowed = false;
    const res = await h.handle(post({ ...BODY, reuseRecent: true }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).data.cachedAt).toEqual(
      expect.any(String),
    );
  });

  it("a hit still needs Premium+ (402 before any read)", async () => {
    const h = await handler();
    await h.handle(post(BODY));
    assertEntitlementMock.mockResolvedValue({
      allowed: false,
      reason: "tier",
      currentTier: "premium",
      upgradeTo: "premium_plus",
      upgradePriceMonthly: 29.99,
    });
    const res = await h.handle(post({ ...BODY, reuseRecent: true }));
    expect(res.status).toBe(402);
    expect(fakeResultCache.findFresh).not.toHaveBeenCalled();
  });

  it.each([
    ["the steer", () => ({ body: { ...BODY, steer: "something cold" } })],
    ["the shape", () => ({ body: { ...BODY, shape: "snack" } })],
    ["the occasion", () => ({ body: { ...BODY, occasion: "cheat_meal" } })],
    [
      "the meals already shown",
      () => ({
        body: {
          ...BODY,
          notWantedMeals: [{ name: "Yogurt bowl", ingredients: ["Yogurt"] }],
        },
      }),
    ],
    ["the day", () => ({ body: { ...BODY, date: "2026-08-04" } })],
    [
      "the target",
      () => {
        targetMocks.get.mockResolvedValue({ ...TARGET, dailyKcal: 2400 });
        return { body: BODY };
      },
    ],
    [
      "the preferences",
      () => {
        prefMocks.get.mockResolvedValue({
          ...PREFS,
          avoidFoods: ["mushrooms"],
        });
        return { body: BODY };
      },
    ],
    [
      "the day's logged food (a new entry)",
      () => {
        entryMocks.listByDate.mockResolvedValue([
          ENTRY,
          { ...ENTRY, id: "e2", kcal: 150 },
        ]);
        return { body: BODY };
      },
    ],
    [
      "the day's logged food (an edited entry)",
      () => {
        entryMocks.listByDate.mockResolvedValue([{ ...ENTRY, servings: 2 }]);
        return { body: BODY };
      },
    ],
  ])("cache miss when %s changed: a fresh AI call", async (_label, change) => {
    const h = await handler();
    await h.handle(post(BODY));
    const { body } = change();
    const res = await h.handle(post({ ...body, reuseRecent: true }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).data).not.toHaveProperty("cachedAt");
    expect(composeSuggestionsMock).toHaveBeenCalledTimes(2);
    expect(usageMocks.record).toHaveBeenCalledTimes(2);
  });

  it("the order logged food was read in doesn't matter", async () => {
    entryMocks.listByDate.mockResolvedValue([
      ENTRY,
      { ...ENTRY, id: "e2", kcal: 150 },
    ]);
    const h = await handler();
    await h.handle(post(BODY));
    entryMocks.listByDate.mockResolvedValue([
      { ...ENTRY, id: "e2", kcal: 150 },
      ENTRY,
    ]);
    const res = await h.handle(post({ ...BODY, reuseRecent: true }));
    expect(((await res.json()) as any).data.cachedAt).toEqual(
      expect.any(String),
    );
    expect(composeSuggestionsMock).toHaveBeenCalledTimes(1);
  });

  it("an expired entry (over 3 hours old) is a miss: a fresh AI call", async () => {
    const h = await handler();
    await h.handle(post(BODY));
    fakeResultCache.advance(MEALPRINT_CACHE_TTL_MS + 1000);
    const res = await h.handle(post({ ...BODY, reuseRecent: true }));
    expect(((await res.json()) as any).data).not.toHaveProperty("cachedAt");
    expect(composeSuggestionsMock).toHaveBeenCalledTimes(2);
    expect(usageMocks.record).toHaveBeenCalledTimes(2);
  });

  it("just inside 3 hours is still a hit", async () => {
    const h = await handler();
    await h.handle(post(BODY));
    fakeResultCache.advance(MEALPRINT_CACHE_TTL_MS - 60_000);
    const res = await h.handle(post({ ...BODY, reuseRecent: true }));
    expect(((await res.json()) as any).data.cachedAt).toEqual(
      expect.any(String),
    );
    expect(composeSuggestionsMock).toHaveBeenCalledTimes(1);
  });

  it("without reuseRecent (1.2.0's 'Show me something else'), the same request always makes a fresh call", async () => {
    const h = await handler();
    await h.handle(post(BODY));
    const res = await h.handle(post(BODY));
    expect(((await res.json()) as any).data).not.toHaveProperty("cachedAt");
    expect(composeSuggestionsMock).toHaveBeenCalledTimes(2);
    expect(fakeResultCache.findFresh).not.toHaveBeenCalled();
    // The newer answer replaces the older one for these inputs.
    expect(fakeResultCache.rows).toHaveLength(1);
  });

  it("empty answers (no AI call) are not kept", async () => {
    targetMocks.get.mockResolvedValue(null);
    const h = await handler();
    const res = await h.handle(post({ ...BODY, reuseRecent: true }));
    expect(((await res.json()) as any).data.emptyReason).toBe("no_targets");
    expect(fakeResultCache.store).not.toHaveBeenCalled();
  });

  it("a failed AI call is not kept", async () => {
    composeSuggestionsMock.mockRejectedValue(
      new (
        await import("../../../../services/aiBedrockClient")
      ).AiUnavailableError("down"),
    );
    const h = await handler();
    const res = await h.handle(post(BODY));
    expect(res.status).toBe(503);
    expect(fakeResultCache.store).not.toHaveBeenCalled();
  });

  it("a failed cache read falls back to a fresh call; a failed write still answers", async () => {
    fakeResultCache.findFresh.mockRejectedValueOnce(new Error("db down"));
    fakeResultCache.store.mockRejectedValueOnce(new Error("db down"));
    const h = await handler();
    const res = await h.handle(post({ ...BODY, reuseRecent: true }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).data.suggestions).toHaveLength(1);
    expect(composeSuggestionsMock).toHaveBeenCalledTimes(1);
  });

  it("reads the day's state once on a miss with reuseRecent", async () => {
    const h = await handler();
    await h.handle(post({ ...BODY, reuseRecent: true }));
    expect(entryMocks.listByDate).toHaveBeenCalledTimes(1);
    expect(targetMocks.get).toHaveBeenCalledTimes(1);
    expect(prefMocks.get).toHaveBeenCalledTimes(1);
  });
});
