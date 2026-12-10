/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NutritionSourceUnavailableError } from "../../../repositories/nutritionDataValidity";

const mealMocks = { update: vi.fn() };
const foodMocks = { getByIds: vi.fn() };
const recipeMocks = { getMacroSummaries: vi.fn() };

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
vi.mock("../../../repositories/mealRepository", () => ({
  MealRepository: vi.fn().mockImplementation(function () {
    return mealMocks;
  }),
}));
vi.mock("../../../repositories/foodRepository", () => ({
  FoodRepository: vi.fn().mockImplementation(function () {
    return foodMocks;
  }),
}));
vi.mock("../../../repositories/recipeRepository", () => ({
  RecipeRepository: vi.fn().mockImplementation(function () {
    return recipeMocks;
  }),
}));

function put(body: unknown, auth = true) {
  return new Request("http://localhost/meals/m1", {
    method: "PUT",
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      ...(auth ? { authorization: "Bearer token" } : {}),
    },
  });
}

const milk = { id: "f1", kcal: 64, proteinG: 3, carbsG: 5, fatG: 4 };
const bowl = {
  totalKcal: 800,
  totalProteinG: 40,
  totalCarbsG: 100,
  totalFatG: 20,
  servings: 4,
};

describe("mealsUpdateHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    foodMocks.getByIds.mockResolvedValue([milk]);
    recipeMocks.getMacroSummaries.mockResolvedValue(new Map([["r1", bowl]]));
  });

  it("requires auth", async () => {
    const { mealsUpdateHandler } = await import("../mealsUpdateHandler");
    expect(
      (await mealsUpdateHandler.handle(put({ name: "x" }, false))).status,
    ).toBe(401);
  });

  it("an old client's name-only body is a rename (no lookups, no totals)", async () => {
    mealMocks.update.mockResolvedValue({ id: "m1", name: "New" });
    const { mealsUpdateHandler } = await import("../mealsUpdateHandler");
    const res = await mealsUpdateHandler.handle(put({ name: "New" }));
    expect(res.status).toBe(200);
    expect(foodMocks.getByIds).not.toHaveBeenCalled();
    expect(mealMocks.update).toHaveBeenCalledWith(
      "m1",
      "test-user-id",
      { name: "New" },
      undefined,
    );
  });

  it("replaces items with foods and own recipes; totals from the new list", async () => {
    mealMocks.update.mockResolvedValue({ id: "m1" });
    const { mealsUpdateHandler } = await import("../mealsUpdateHandler");
    const items = [
      { foodId: "f1", servings: 2, sortOrder: 0 },
      { recipeId: "r1", servings: 1, sortOrder: 1 },
    ];
    const res = await mealsUpdateHandler.handle(put({ name: "Lunch", items }));
    expect(res.status).toBe(200);
    expect(recipeMocks.getMacroSummaries).toHaveBeenCalledWith(
      ["r1"],
      "test-user-id",
    );
    // 2 × milk + 1 of 4 bowl portions.
    expect(mealMocks.update).toHaveBeenCalledWith(
      "m1",
      "test-user-id",
      { name: "Lunch", items },
      { kcal: 328, proteinG: 16, carbsG: 35, fatG: 13 },
    );
  });

  it("400 unresolvable_items names foods and recipes the caller can't use", async () => {
    foodMocks.getByIds.mockResolvedValue([]);
    recipeMocks.getMacroSummaries.mockResolvedValue(new Map());
    const { mealsUpdateHandler } = await import("../mealsUpdateHandler");
    const res = await mealsUpdateHandler.handle(
      put({
        items: [
          { foodId: "f1", servings: 1, sortOrder: 0 },
          { recipeId: "rX", servings: 1, sortOrder: 1 },
        ],
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "unresolvable_items",
      items: ["food:f1", "recipe:rX"],
    });
    expect(mealMocks.update).not.toHaveBeenCalled();
  });

  it("409 nutrition_source_changed from the transaction", async () => {
    mealMocks.update.mockRejectedValue(
      new NutritionSourceUnavailableError(["recipe:r1"]),
    );
    const { mealsUpdateHandler } = await import("../mealsUpdateHandler");
    const res = await mealsUpdateHandler.handle(
      put({ items: [{ recipeId: "r1", servings: 1, sortOrder: 0 }] }),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "nutrition_source_changed",
      items: ["recipe:r1"],
    });
  });

  it("rethrows other repository errors", async () => {
    mealMocks.update.mockRejectedValue(new Error("boom"));
    const { mealsUpdateHandler } = await import("../mealsUpdateHandler");
    expect((await mealsUpdateHandler.handle(put({ name: "x" }))).status).toBe(
      500,
    );
  });

  it("422 for negative servings", async () => {
    const { mealsUpdateHandler } = await import("../mealsUpdateHandler");
    const res = await mealsUpdateHandler.handle(
      put({ items: [{ foodId: "f1", servings: -1, sortOrder: 0 }] }),
    );
    expect(res.status).toBe(422);
    expect(mealMocks.update).not.toHaveBeenCalled();
  });

  it("404s when not owned", async () => {
    mealMocks.update.mockResolvedValue(null);
    const { mealsUpdateHandler } = await import("../mealsUpdateHandler");
    const res = await mealsUpdateHandler.handle(
      put({ items: [{ foodId: "f1", servings: 1, sortOrder: 0 }] }),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "meal_not_found" });
  });
});
