import { describe, expect, it } from "vitest";
import {
  canonicalJson,
  mealSuggestCacheKey,
  planGenerateCacheKey,
  stateHashFor,
  mealSuggestState,
} from "../resultCache";

const TARGET = {
  userId: "u",
  dailyKcal: 2000,
  proteinG: 150,
  carbsG: 200,
  fatG: 60,
  waterCups: 8,
  preset: null,
  setByUserId: null,
  setByName: null,
  updatedAt: "2026-11-01T00:00:00.000Z",
};
const PREFS = {
  userId: "u",
  dietaryPatterns: ["halal", "dairy_free"],
  avoidAllergens: [] as string[],
  avoidFoods: [] as string[],
  likedFoods: [] as string[],
  mealsPerDay: 3,
  effortLevel: "balanced" as const,
  locale: "en-GB",
  updatedAt: null,
  isDefault: false,
};

describe("canonicalJson", () => {
  it("sorts object keys at every depth, keeps array order, drops undefined", () => {
    expect(
      canonicalJson({ b: 1, a: { d: [2, 1], c: undefined, b: null } }),
    ).toBe('{"a":{"b":null,"d":[2,1]},"b":1}');
    expect(canonicalJson(undefined)).toBe("null");
    expect(canonicalJson("x")).toBe('"x"');
  });
});

describe("cache keys", () => {
  const body = { shape: "meal", date: "2026-11-30" };

  it("are stable: key order, chip order and bookkeeping fields don't matter", () => {
    const a = mealSuggestCacheKey({
      body,
      target: TARGET,
      preferences: PREFS,
      entries: [],
    });
    const b = mealSuggestCacheKey({
      body: { date: "2026-11-30", shape: "meal", occasion: "on_plan" },
      target: { ...TARGET, updatedAt: "2026-11-29T00:00:00.000Z" },
      preferences: {
        ...PREFS,
        dietaryPatterns: ["dairy_free", "halal"],
        updatedAt: "x",
      },
      entries: [],
    });
    expect(b.inputHash).toBe(a.inputHash);
    expect(b.stateHash).toBe(a.stateHash);
    expect(a.inputHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("the state hash ignores the request options; the input hash doesn't", () => {
    const a = mealSuggestCacheKey({
      body,
      target: TARGET,
      preferences: PREFS,
      entries: [],
    });
    const b = mealSuggestCacheKey({
      body: { ...body, steer: "warm" },
      target: TARGET,
      preferences: PREFS,
      entries: [],
    });
    expect(b.stateHash).toBe(a.stateHash);
    expect(b.inputHash).not.toBe(a.inputHash);
    expect(
      stateHashFor(
        "meal_suggest",
        "2026-11-30",
        mealSuggestState({ target: TARGET, preferences: PREFS, entries: [] }),
      ),
    ).toBe(a.stateHash);
  });

  it("One meal and Whole day never share a key, and no target is its own state", () => {
    const meal = mealSuggestCacheKey({
      body,
      target: null,
      preferences: PREFS,
      entries: [],
    });
    const day = planGenerateCacheKey({
      body: { planDate: "2026-11-30" },
      target: null,
      preferences: PREFS,
    });
    expect(day.inputHash).not.toBe(meal.inputHash);
    expect(
      planGenerateCacheKey({
        body: { planDate: "2026-11-30" },
        target: TARGET,
        preferences: PREFS,
      }).stateHash,
    ).not.toBe(day.stateHash);
  });

  it("a Whole day without planDate uses the given day", () => {
    const key = planGenerateCacheKey({
      body: {},
      target: TARGET,
      preferences: PREFS,
      now: new Date("2026-11-30T23:30:00.000Z"),
    });
    expect(key.localDate).toBe("2026-11-30");
    expect(key.request.planDate).toBeNull();
  });
});
