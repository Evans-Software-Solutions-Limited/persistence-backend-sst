/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const mealMocks = { getDetail: vi.fn() };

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

const MEAL_ID = "8f6d2c1e-3b4a-4c5d-9e8f-0a1b2c3d4e5f";
const req = (auth = true, id = MEAL_ID) =>
  new Request(`http://localhost/meals/${id}`, {
    headers: auth ? { authorization: "Bearer token" } : {},
  });

describe("mealsGetHandler", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requires auth", async () => {
    const { mealsGetHandler } = await import("../mealsGetHandler");
    expect((await mealsGetHandler.handle(req(false))).status).toBe(401);
  });

  it("returns the meal", async () => {
    mealMocks.getDetail.mockResolvedValue({ id: MEAL_ID, name: "Lunch" });
    const { mealsGetHandler } = await import("../mealsGetHandler");
    const res = await mealsGetHandler.handle(req());
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).data.id).toBe(MEAL_ID);
    expect(mealMocks.getDetail).toHaveBeenCalledWith(MEAL_ID, "test-user-id");
  });

  it("404s a malformed id (e.g. an offline local- id) without querying", async () => {
    const { mealsGetHandler } = await import("../mealsGetHandler");
    for (const id of ["local-abc123", "not-a-uuid", "m1"]) {
      const res = await mealsGetHandler.handle(req(true, id));
      expect(res.status).toBe(404);
      expect(((await res.json()) as any).error).toBe("meal_not_found");
    }
    expect(mealMocks.getDetail).not.toHaveBeenCalled();
  });

  it("404s when missing or not owned", async () => {
    mealMocks.getDetail.mockResolvedValue(null);
    const { mealsGetHandler } = await import("../mealsGetHandler");
    const res = await mealsGetHandler.handle(req());
    expect(res.status).toBe(404);
    expect(((await res.json()) as any).error).toBe("meal_not_found");
  });
});
