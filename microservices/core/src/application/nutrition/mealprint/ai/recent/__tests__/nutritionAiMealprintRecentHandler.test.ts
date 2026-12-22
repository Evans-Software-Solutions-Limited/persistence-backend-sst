/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const entryMocks = vi.hoisted(() => ({ listByDate: vi.fn() }));
const targetMocks = vi.hoisted(() => ({ get: vi.fn() }));
const prefMocks = vi.hoisted(() => ({ get: vi.fn() }));
const assertEntitlementMock = vi.hoisted(() => vi.fn());

vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (h: string | undefined) =>
    !h || !h.startsWith("Bearer ") ? null : { sub: h.slice(7) },
  ),
  requireAuth: vi.fn((ctx: any) => {
    if (!ctx.user) {
      ctx.set.status = 401;
      return { message: "Unauthorized" };
    }
  }),
  getUser: vi.fn((ctx) => ctx.user),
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

import Elysia from "elysia";
import { coreErrorHandler } from "../../../../../../shared/errorHandler";
import { nutritionAiMealprintRecentHandler } from "../nutritionAiMealprintRecentHandler";
import { fakeResultCache } from "../../__tests__/fakeResultCache";
import {
  MEALPRINT_CACHE_TTL_MS,
  keepResult,
  mealSuggestCacheKey,
  planGenerateCacheKey,
} from "../../resultCache";

const app = new Elysia()
  .use(coreErrorHandler)
  .use(nutritionAiMealprintRecentHandler);

const USER_A = "user-a";
const USER_B = "user-b";
const DAY = "2026-11-30";

const TARGET = {
  userId: USER_A,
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
  userId: USER_A,
  dietaryPatterns: [] as string[],
  avoidAllergens: [] as string[],
  avoidFoods: [] as string[],
  likedFoods: [] as string[],
  mealsPerDay: 4,
  effortLevel: "balanced" as const,
  locale: "en-GB" as const,
  updatedAt: null,
  isDefault: false,
};
const ENTRY = {
  id: "e1",
  userId: USER_A,
  foodId: "f1",
  recipeId: null,
  mealId: null,
  mealSlot: "breakfast" as const,
  servings: 1,
  kcal: 300,
  proteinG: 20,
  carbsG: 30,
  fatG: 10,
  loggedAt: `${DAY}T08:00:00.000Z`,
  loggedByUserId: null,
  aiEstimated: false,
  aiConfidence: null,
  customName: null,
  userMealId: null,
};

const SUGGEST_BODY = { shape: "meal", date: DAY, steer: "warm" };
const SUGGEST_DATA = { suggestions: [{ name: "Soup" }], emptyReason: null };
const PLAN_BODY = { planDate: DAY, effortLevel: "quick" };
const PLAN_DATA = { meals: [{ name: "Oats" }], emptyReason: null };

function get(query: string, user: string | null = USER_A) {
  return new Request(
    `http://localhost/nutrition/ai/mealprint/recent?${query}`,
    {
      headers: user ? { authorization: `Bearer ${user}` } : {},
    },
  );
}

async function seedSuggest(userId = USER_A) {
  await keepResult(
    fakeResultCache,
    userId,
    mealSuggestCacheKey({
      body: SUGGEST_BODY,
      target: TARGET,
      preferences: PREFS,
      entries: [ENTRY],
    }),
    SUGGEST_DATA,
  );
}

async function seedPlan(userId = USER_A) {
  await keepResult(
    fakeResultCache,
    userId,
    planGenerateCacheKey({
      body: PLAN_BODY,
      target: TARGET,
      preferences: PREFS,
    }),
    PLAN_DATA,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  fakeResultCache.reset();
  assertEntitlementMock.mockResolvedValue({ allowed: true });
  entryMocks.listByDate.mockResolvedValue([ENTRY]);
  targetMocks.get.mockResolvedValue(TARGET);
  prefMocks.get.mockResolvedValue(PREFS);
});

describe("GET /nutrition/ai/mealprint/recent (PER-157)", () => {
  it("401 without a session", async () => {
    const res = await app.handle(get(`kind=meal_suggest&date=${DAY}`, null));
    expect(res.status).toBe(401);
  });

  it("402 without Premium+, before reading anything", async () => {
    assertEntitlementMock.mockResolvedValue({
      allowed: false,
      reason: "tier",
      currentTier: "premium",
      upgradeTo: "premium_plus",
      upgradePriceMonthly: 29.99,
    });
    const res = await app.handle(get(`kind=meal_suggest&date=${DAY}`));
    expect(res.status).toBe(402);
    expect(fakeResultCache.findLatest).not.toHaveBeenCalled();
  });

  it.each([
    "kind=other&date=2026-11-30",
    "kind=meal_suggest&date=30-11-2026",
    "kind=meal_suggest",
  ])("rejects a bad query: %s", async (query) => {
    const res = await app.handle(get(query));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });

  it("nothing stored → data null", async () => {
    const res = await app.handle(get(`kind=meal_suggest&date=${DAY}`));
    expect(res.status).toBe(200);
    expect((await res.json()) as any).toEqual({ data: null });
  });

  it("returns the last One meal result with the options that made it, so reopening shows it", async () => {
    await seedSuggest();
    const res = await app.handle(get(`kind=meal_suggest&date=${DAY}`));
    const { data } = (await res.json()) as any;
    expect(data.kind).toBe("meal_suggest");
    expect(data.request).toEqual({
      shape: "meal",
      occasion: "on_plan",
      date: DAY,
      steer: "warm",
      notWantedMeals: [],
    });
    expect(data.result).toEqual({ ...SUGGEST_DATA, cachedAt: data.cachedAt });
    expect(typeof data.cachedAt).toBe("string");
  });

  it("returns the last Whole day", async () => {
    await seedPlan();
    const res = await app.handle(get(`kind=plan_generate&date=${DAY}`));
    const { data } = (await res.json()) as any;
    expect(data.kind).toBe("plan_generate");
    expect(data.result.meals).toEqual(PLAN_DATA.meals);
    // A day plan never reads the log.
    expect(entryMocks.listByDate).not.toHaveBeenCalled();
  });

  it("user isolation: another person's result is never returned", async () => {
    await seedSuggest(USER_B);
    await seedPlan(USER_B);
    for (const kind of ["meal_suggest", "plan_generate"]) {
      const res = await app.handle(get(`kind=${kind}&date=${DAY}`, USER_A));
      expect((await res.json()) as any).toEqual({ data: null });
    }
    expect(fakeResultCache.findLatest).toHaveBeenCalledWith(
      USER_A,
      "meal_suggest",
      DAY,
    );
  });

  it("a stored result over 3 hours old isn't shown", async () => {
    await seedSuggest();
    fakeResultCache.advance(MEALPRINT_CACHE_TTL_MS + 1000);
    const res = await app.handle(get(`kind=meal_suggest&date=${DAY}`));
    expect((await res.json()) as any).toEqual({ data: null });
  });

  it("another day's result isn't shown", async () => {
    await seedSuggest();
    const res = await app.handle(get("kind=meal_suggest&date=2026-12-01"));
    expect((await res.json()) as any).toEqual({ data: null });
  });

  it.each([
    [
      "the target",
      () => targetMocks.get.mockResolvedValue({ ...TARGET, fatG: 80 }),
    ],
    [
      "the preferences",
      () => prefMocks.get.mockResolvedValue({ ...PREFS, likedFoods: ["eggs"] }),
    ],
    [
      "the day's logged food",
      () => entryMocks.listByDate.mockResolvedValue([]),
    ],
  ])("One meal: not shown once %s changed", async (_label, change) => {
    await seedSuggest();
    change();
    const res = await app.handle(get(`kind=meal_suggest&date=${DAY}`));
    expect((await res.json()) as any).toEqual({ data: null });
  });

  it("Whole day: not shown once the target changed, but still shown after logging food", async () => {
    await seedPlan();
    entryMocks.listByDate.mockResolvedValue([]);
    let res = await app.handle(get(`kind=plan_generate&date=${DAY}`));
    expect(((await res.json()) as any).data).not.toBeNull();
    targetMocks.get.mockResolvedValue({ ...TARGET, dailyKcal: 1800 });
    res = await app.handle(get(`kind=plan_generate&date=${DAY}`));
    expect((await res.json()) as any).toEqual({ data: null });
  });
});
