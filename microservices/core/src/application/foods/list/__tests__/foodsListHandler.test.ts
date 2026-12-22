/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const foodMocks = { search: vi.fn() };
const preferenceMocks = { getMarket: vi.fn() };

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
vi.mock("../../../repositories/foodRepository", () => ({
  FoodRepository: vi.fn().mockImplementation(function () {
    return foodMocks;
  }),
}));
vi.mock("../../../repositories/nutritionPreferenceRepository", () => ({
  NutritionPreferenceRepository: vi.fn().mockImplementation(function () {
    return preferenceMocks;
  }),
}));

describe("foodsListHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    foodMocks.search.mockResolvedValue([{ id: "f1" }]);
    preferenceMocks.getMarket.mockResolvedValue("de-DE");
  });

  it("requires auth", async () => {
    const { foodsListHandler } = await import("../foodsListHandler");
    const res = await foodsListHandler.handle(
      new Request("http://localhost/foods?query=oat"),
    );
    expect(res.status).toBe(401);
  });

  it("searches as the caller, in the caller's own market", async () => {
    const { foodsListHandler } = await import("../foodsListHandler");
    const res = await foodsListHandler.handle(
      new Request("http://localhost/foods?query=oat", {
        headers: { authorization: "Bearer token" },
      }),
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).data).toHaveLength(1);
    expect(preferenceMocks.getMarket).toHaveBeenCalledWith("test-user-id");
    expect(foodMocks.search).toHaveBeenCalledWith(
      "oat",
      "test-user-id",
      "de-DE",
    );
  });
});
