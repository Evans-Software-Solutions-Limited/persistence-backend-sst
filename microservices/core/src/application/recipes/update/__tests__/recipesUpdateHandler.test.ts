/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NutritionSourceUnavailableError } from "../../../repositories/nutritionDataValidity";

const recipeMocks = { update: vi.fn() };
const foodMocks = { getByIds: vi.fn() };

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
vi.mock("../../../repositories/recipeRepository", () => ({
  RecipeRepository: vi.fn().mockImplementation(function () {
    return recipeMocks;
  }),
}));
vi.mock("../../../repositories/foodRepository", () => ({
  FoodRepository: vi.fn().mockImplementation(function () {
    return foodMocks;
  }),
}));

function put(body: unknown, auth = true) {
  return new Request("http://localhost/recipes/r1", {
    method: "PUT",
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      ...(auth ? { authorization: "Bearer token" } : {}),
    },
  });
}

const oats = {
  id: "f1",
  kcal: 380,
  proteinG: 13,
  carbsG: 60,
  fatG: 7,
  servingSize: 100,
  servingUnit: "g",
};

describe("recipesUpdateHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    foodMocks.getByIds.mockResolvedValue([oats]);
  });

  it("requires auth", async () => {
    const { recipesUpdateHandler } = await import("../recipesUpdateHandler");
    expect(
      (await recipesUpdateHandler.handle(put({ name: "x" }, false))).status,
    ).toBe(401);
  });

  it("an old client's name-only body is a metadata update (no food lookup)", async () => {
    recipeMocks.update.mockResolvedValue({ id: "r1", name: "New" });
    const { recipesUpdateHandler } = await import("../recipesUpdateHandler");
    const res = await recipesUpdateHandler.handle(put({ name: "New" }));
    expect(res.status).toBe(200);
    expect(foodMocks.getByIds).not.toHaveBeenCalled();
    expect(recipeMocks.update).toHaveBeenCalledWith(
      "r1",
      "test-user-id",
      { name: "New" },
      { derivedTotals: undefined, providedTotals: undefined },
    );
  });

  it("replaces ingredients and passes totals materialised from the new list", async () => {
    recipeMocks.update.mockResolvedValue({ id: "r1" });
    const { recipesUpdateHandler } = await import("../recipesUpdateHandler");
    const ingredients = [
      { foodId: "f1", quantity: 150, unit: "g", sortOrder: 0 },
      { customName: "pinch of salt", quantity: 1, unit: "", sortOrder: 1 },
    ];
    const res = await recipesUpdateHandler.handle(
      put({ name: "Oats", servings: 2, ingredients }),
    );
    expect(res.status).toBe(200);
    expect(foodMocks.getByIds).toHaveBeenCalledWith(["f1"], "test-user-id");
    expect(recipeMocks.update).toHaveBeenCalledWith(
      "r1",
      "test-user-id",
      { name: "Oats", servings: 2, ingredients },
      {
        derivedTotals: { kcal: 570, proteinG: 19.5, carbsG: 90, fatG: 10.5 },
        providedTotals: undefined,
      },
    );
  });

  it("passes rounded providedTotals through", async () => {
    recipeMocks.update.mockResolvedValue({ id: "r1" });
    const { recipesUpdateHandler } = await import("../recipesUpdateHandler");
    await recipesUpdateHandler.handle(
      put({
        ingredients: [],
        providedTotals: { kcal: 100.04, proteinG: 1, carbsG: 2, fatG: 3 },
      }),
    );
    expect(recipeMocks.update.mock.calls[0][3].providedTotals).toEqual({
      kcal: 100,
      proteinG: 1,
      carbsG: 2,
      fatG: 3,
    });
  });

  it("400 unresolvable_items for a food the caller can't use; nothing written", async () => {
    foodMocks.getByIds.mockResolvedValue([]);
    const { recipesUpdateHandler } = await import("../recipesUpdateHandler");
    const res = await recipesUpdateHandler.handle(
      put({
        ingredients: [{ foodId: "fX", quantity: 1, unit: "g", sortOrder: 0 }],
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "unresolvable_items",
      items: ["food:fX"],
    });
    expect(recipeMocks.update).not.toHaveBeenCalled();
  });

  it("409 nutrition_source_changed when a food is withdrawn before the write", async () => {
    recipeMocks.update.mockRejectedValue(
      new NutritionSourceUnavailableError(["food:f1"]),
    );
    const { recipesUpdateHandler } = await import("../recipesUpdateHandler");
    const res = await recipesUpdateHandler.handle(
      put({
        ingredients: [{ foodId: "f1", quantity: 1, unit: "g", sortOrder: 0 }],
      }),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: "nutrition_source_changed",
      items: ["food:f1"],
    });
  });

  it("rethrows other repository errors", async () => {
    recipeMocks.update.mockRejectedValue(new Error("boom"));
    const { recipesUpdateHandler } = await import("../recipesUpdateHandler");
    const res = await recipesUpdateHandler.handle(put({ name: "x" }));
    expect(res.status).toBe(500);
  });

  it("422 for a negative quantity or a bad servings value", async () => {
    const { recipesUpdateHandler } = await import("../recipesUpdateHandler");
    expect(
      (
        await recipesUpdateHandler.handle(
          put({
            ingredients: [
              { foodId: "f1", quantity: -1, unit: "g", sortOrder: 0 },
            ],
          }),
        )
      ).status,
    ).toBe(422);
    expect(
      (await recipesUpdateHandler.handle(put({ servings: 0 }))).status,
    ).toBe(422);
    expect(recipeMocks.update).not.toHaveBeenCalled();
  });

  it("404s when not owned", async () => {
    recipeMocks.update.mockResolvedValue(null);
    const { recipesUpdateHandler } = await import("../recipesUpdateHandler");
    const res = await recipesUpdateHandler.handle(
      put({
        name: "x",
        ingredients: [{ foodId: "f1", quantity: 1, unit: "g", sortOrder: 0 }],
      }),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "recipe_not_found" });
  });
});
