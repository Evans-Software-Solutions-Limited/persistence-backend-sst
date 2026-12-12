/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const entryMocks = { listByDateWithRefs: vi.fn() };
const userMealMocks = { listActive: vi.fn(async () => [] as any[]) };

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

vi.mock("../../../../repositories/nutritionEntryRepository", () => ({
  NutritionEntryRepository: vi.fn().mockImplementation(function () {
    return entryMocks;
  }),
}));
vi.mock("../../../../repositories/userMealRepository", () => ({
  UserMealRepository: vi.fn().mockImplementation(function () {
    return userMealMocks;
  }),
}));

describe("nutritionEntriesListHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    entryMocks.listByDateWithRefs.mockResolvedValue([
      { id: "e1", kcal: 300, customName: "Mum's lasagne" },
    ]);
  });

  it("requires auth", async () => {
    const { nutritionEntriesListHandler } =
      await import("../nutritionEntriesListHandler");
    const res = await nutritionEntriesListHandler.handle(
      new Request("http://localhost/nutrition/entries?date=2026-06-21"),
    );
    expect(res.status).toBe(401);
  });

  it("returns the day's entries for the user", async () => {
    const { nutritionEntriesListHandler } =
      await import("../nutritionEntriesListHandler");
    const res = await nutritionEntriesListHandler.handle(
      new Request("http://localhost/nutrition/entries?date=2026-06-21", {
        headers: { authorization: "Bearer token" },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data).toHaveLength(1);
    expect(body.data[0].customName).toBe("Mum's lasagne");
    expect(entryMocks.listByDateWithRefs).toHaveBeenCalledWith(
      "test-user-id",
      "2026-06-21",
    );
  });
});
