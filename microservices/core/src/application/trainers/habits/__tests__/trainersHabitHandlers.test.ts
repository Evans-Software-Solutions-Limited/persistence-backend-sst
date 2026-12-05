/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const configRepoMock = {
  listForUser: vi.fn(async () => []),
  isHabitCoachLocked: vi.fn(async () => false),
};
const habitRepoMock = { list: vi.fn(async () => []) };
const nutritionTargetRepoMock = {
  get: vi.fn(async () => null as { dailyKcal: number } | null),
};
const configureMock = vi.fn();
const disableMock = vi.fn();
const assertMock = vi.fn();
const auditClientDataReadMock = vi.fn(async () => undefined);

vi.mock("../../../repositories/habitConfigRepository", () => ({
  HabitConfigRepository: vi.fn(function () {
    return configRepoMock;
  }),
}));
vi.mock("../../../repositories/nutritionTargetRepository", () => ({
  NutritionTargetRepository: vi.fn(function () {
    return nutritionTargetRepoMock;
  }),
}));
vi.mock("../../../repositories/habitRepository", () => ({
  HabitRepository: vi.fn(function () {
    return habitRepoMock;
  }),
}));
vi.mock("../configureClientHabit", () => ({
  configureClientHabitOnBehalf: (...a: unknown[]) => configureMock(...a),
}));
vi.mock("../disableClientHabit", () => ({
  disableClientHabitOnBehalf: (...a: unknown[]) => disableMock(...a),
}));
vi.mock("../../../relationships/assertTrainerCanActForClient", () => ({
  assertTrainerCanActForClient: (...a: unknown[]) => assertMock(...a),
}));
// PER-212: what the client shares with this coach, and the habits hidden.
const LEGACY = {
  workouts: true,
  food: true,
  body: true,
  habits: true,
  photos: false,
  sleep: false,
};
const sharingMock = vi.hoisted(() => vi.fn());
const hiddenHabitsMock = vi.hoisted(() => vi.fn());
vi.mock("@persistence/db/client", () => ({ getDb: () => ({}) }));
vi.mock("../../../relationships/sharingAreas", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../../relationships/sharingAreas")
  >()),
  sharingForTrainerClients: sharingMock,
  unsharedHabitGoalIds: hiddenHabitsMock,
}));
vi.mock("../../../relationships/auditClientDataRead", () => ({
  auditClientDataRead: (...a: unknown[]) =>
    auditClientDataReadMock(...(a as [])),
}));
vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (h: string | undefined) =>
    h?.startsWith("Bearer ")
      ? {
          sub: "trainer-1",
          email: "t@e.com",
          email_verified: true,
          iat: 0,
          exp: 9e9,
        }
      : null,
  ),
  requireAuth: vi.fn((ctx: any) => {
    if (!ctx.user) {
      ctx.set.status = 401;
      return { message: "Unauthorized" };
    }
  }),
  getUser: vi.fn((ctx: any) => ctx.user ?? { sub: "trainer-1" }),
}));

function req(path: string, method: string, body?: unknown, auth = true) {
  return new Request(`http://localhost${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(auth ? { authorization: "Bearer token" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  sharingMock.mockResolvedValue(new Map([["c1", { ...LEGACY }]]));
  hiddenHabitsMock.mockResolvedValue(new Set());
  configRepoMock.listForUser.mockResolvedValue([]);
  configRepoMock.isHabitCoachLocked.mockResolvedValue(false);
  habitRepoMock.list.mockResolvedValue([]);
  nutritionTargetRepoMock.get.mockResolvedValue(null);
  assertMock.mockResolvedValue({ allowed: true });
  auditClientDataReadMock.mockResolvedValue(undefined);
});

describe("GET /trainers/me/clients/:clientId/habits/config", () => {
  it("401 without auth", async () => {
    const { trainersMeGetClientHabitConfigHandler } =
      await import("../trainersMeGetClientHabitConfigHandler");
    const res = await trainersMeGetClientHabitConfigHandler.handle(
      req("/trainers/me/clients/c1/habits/config", "GET", undefined, false),
    );
    expect(res.status).toBe(401);
  });

  it("403 when the gate denies", async () => {
    assertMock.mockResolvedValue({
      allowed: false,
      status: 403,
      body: { code: "not_your_client", message: "no" },
    });
    const { trainersMeGetClientHabitConfigHandler } =
      await import("../trainersMeGetClientHabitConfigHandler");
    const res = await trainersMeGetClientHabitConfigHandler.handle(
      req("/trainers/me/clients/c1/habits/config", "GET"),
    );
    expect(res.status).toBe(403);
  });

  it("returns five categories with lock state for the client", async () => {
    configRepoMock.listForUser.mockResolvedValue([
      {
        category: "water",
        goalId: "g1",
        enabled: true,
        assignedByUserId: "trainer-1",
        targetValue: 3,
        unit: "l",
        period: "daily",
        completionRule: "value_gte",
        daysPerWeek: 5,
        tolerancePct: null,
        pending: null,
      },
    ] as any);
    configRepoMock.isHabitCoachLocked.mockResolvedValue(true);
    const { trainersMeGetClientHabitConfigHandler } =
      await import("../trainersMeGetClientHabitConfigHandler");
    const res = await trainersMeGetClientHabitConfigHandler.handle(
      req("/trainers/me/clients/c1/habits/config", "GET"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: any[] };
    expect(body.data.map((d) => d.category)).toEqual([
      "water",
      "gym",
      "steps",
      "sleep",
      "calories",
    ]);
    const water = body.data.find((d) => d.category === "water");
    expect(water.locked).toBe(true);
    expect(water.assignedByCoach).toBe(true);
  });

  it("resolves the client's Calories target from their Fuel target", async () => {
    nutritionTargetRepoMock.get.mockResolvedValue({ dailyKcal: 2800 });
    const { trainersMeGetClientHabitConfigHandler } =
      await import("../trainersMeGetClientHabitConfigHandler");
    const res = await trainersMeGetClientHabitConfigHandler.handle(
      req("/trainers/me/clients/c1/habits/config", "GET"),
    );
    const body = (await res.json()) as { data: any[] };
    const calories = body.data.find((d) => d.category === "calories");
    expect(calories.targetValue).toBe(2800);
    expect(nutritionTargetRepoMock.get).toHaveBeenCalledWith("c1");
  });

  it("logs a coach read-audit row (category=habits) after the gate passes", async () => {
    const { trainersMeGetClientHabitConfigHandler } =
      await import("../trainersMeGetClientHabitConfigHandler");
    const res = await trainersMeGetClientHabitConfigHandler.handle(
      req("/trainers/me/clients/c1/habits/config", "GET"),
    );
    expect(res.status).toBe(200);
    expect(auditClientDataReadMock).toHaveBeenCalledWith({
      trainerId: "trainer-1",
      clientId: "c1",
      dataCategory: "habits",
      route: "/trainers/me/clients/:clientId/habits/config",
    });
  });

  it("still returns 200 if the read-audit write throws", async () => {
    auditClientDataReadMock.mockRejectedValue(new Error("audit db down"));
    const { trainersMeGetClientHabitConfigHandler } =
      await import("../trainersMeGetClientHabitConfigHandler");
    const res = await trainersMeGetClientHabitConfigHandler.handle(
      req("/trainers/me/clients/c1/habits/config", "GET"),
    );
    expect(res.status).toBe(200);
  });
});

describe("PUT /trainers/me/clients/:clientId/habits/:category/config", () => {
  it("delegates and returns the view", async () => {
    configureMock.mockResolvedValue({
      ok: true,
      view: { goalId: "g1", category: "water" },
    });
    const { trainersMeSetClientHabitConfigHandler } =
      await import("../trainersMeSetClientHabitConfigHandler");
    const res = await trainersMeSetClientHabitConfigHandler.handle(
      req("/trainers/me/clients/c1/habits/water/config", "PUT", {
        targetValue: 2.5,
        daysPerWeek: 5,
      }),
    );
    expect(res.status).toBe(200);
    expect(configureMock).toHaveBeenCalledWith(
      expect.objectContaining({
        trainerId: "trainer-1",
        clientId: "c1",
        category: "water",
      }),
    );
  });

  it("surfaces the core's status on failure", async () => {
    configureMock.mockResolvedValue({
      ok: false,
      status: 403,
      body: { code: "not_your_habit" },
    });
    const { trainersMeSetClientHabitConfigHandler } =
      await import("../trainersMeSetClientHabitConfigHandler");
    const res = await trainersMeSetClientHabitConfigHandler.handle(
      req("/trainers/me/clients/c1/habits/water/config", "PUT", {
        targetValue: 2.5,
      }),
    );
    expect(res.status).toBe(403);
  });
});

describe("DELETE /trainers/me/clients/:clientId/habits/:category", () => {
  it("delegates and confirms disable", async () => {
    disableMock.mockResolvedValue({ ok: true, goalId: "g1" });
    const { trainersMeDeleteClientHabitHandler } =
      await import("../trainersMeDeleteClientHabitHandler");
    const res = await trainersMeDeleteClientHabitHandler.handle(
      req("/trainers/me/clients/c1/habits/water", "DELETE"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { disabled: boolean } };
    expect(body.data.disabled).toBe(true);
  });

  it("surfaces a 403 from the core", async () => {
    disableMock.mockResolvedValue({
      ok: false,
      status: 403,
      body: { code: "not_your_habit" },
    });
    const { trainersMeDeleteClientHabitHandler } =
      await import("../trainersMeDeleteClientHabitHandler");
    const res = await trainersMeDeleteClientHabitHandler.handle(
      req("/trainers/me/clients/c1/habits/water", "DELETE"),
    );
    expect(res.status).toBe(403);
  });
});

describe("GET /trainers/me/clients/:clientId/habit-completions", () => {
  it("403 when the gate denies", async () => {
    assertMock.mockResolvedValue({
      allowed: false,
      status: 403,
      body: { code: "not_your_client" },
    });
    const { trainersMeListClientHabitCompletionsHandler } =
      await import("../trainersMeListClientHabitCompletionsHandler");
    const res = await trainersMeListClientHabitCompletionsHandler.handle(
      req("/trainers/me/clients/c1/habit-completions", "GET"),
    );
    expect(res.status).toBe(403);
    expect(habitRepoMock.list).not.toHaveBeenCalled();
  });

  it("reads the client's completions from the DB", async () => {
    habitRepoMock.list.mockResolvedValue([{ id: "hc1" }] as any);
    const { trainersMeListClientHabitCompletionsHandler } =
      await import("../trainersMeListClientHabitCompletionsHandler");
    const res = await trainersMeListClientHabitCompletionsHandler.handle(
      req("/trainers/me/clients/c1/habit-completions?window=14d", "GET"),
    );
    expect(res.status).toBe(200);
    expect(habitRepoMock.list).toHaveBeenCalledWith("c1", {
      goalId: undefined,
      windowDays: 14,
    });
  });

  it("logs a coach read-audit row (category=habits) after the gate passes", async () => {
    const { trainersMeListClientHabitCompletionsHandler } =
      await import("../trainersMeListClientHabitCompletionsHandler");
    const res = await trainersMeListClientHabitCompletionsHandler.handle(
      req("/trainers/me/clients/c1/habit-completions", "GET"),
    );
    expect(res.status).toBe(200);
    expect(auditClientDataReadMock).toHaveBeenCalledWith({
      trainerId: "trainer-1",
      clientId: "c1",
      dataCategory: "habits",
      route: "/trainers/me/clients/:clientId/habit-completions",
    });
  });

  it("PER-212: 403 not_shared when Habits and steps is off; nothing read or audited", async () => {
    sharingMock.mockResolvedValue(
      new Map([["c1", { ...LEGACY, habits: false }]]),
    );
    const { trainersMeListClientHabitCompletionsHandler } =
      await import("../trainersMeListClientHabitCompletionsHandler");
    const res = await trainersMeListClientHabitCompletionsHandler.handle(
      req("/trainers/me/clients/c1/habit-completions", "GET"),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      code: "not_shared",
      area: "habits",
      message: "Not shared",
    });
    expect(sharingMock).toHaveBeenCalledWith(expect.anything(), "trainer-1", [
      "c1",
    ]);
    expect(habitRepoMock.list).not.toHaveBeenCalled();
    expect(auditClientDataReadMock).not.toHaveBeenCalled();
  });

  it("PER-212: leaves out completions of habits that need an unshared area", async () => {
    const sharing = { ...LEGACY, workouts: false };
    sharingMock.mockResolvedValue(new Map([["c1", sharing]]));
    hiddenHabitsMock.mockResolvedValue(new Set(["goal-gym"]));
    habitRepoMock.list.mockResolvedValue([
      { id: "hc1", goalId: "goal-water" },
      { id: "hc2", goalId: "goal-gym" },
      { id: "hc3", goalId: null },
    ] as any);
    const { trainersMeListClientHabitCompletionsHandler } =
      await import("../trainersMeListClientHabitCompletionsHandler");
    const res = await trainersMeListClientHabitCompletionsHandler.handle(
      req("/trainers/me/clients/c1/habit-completions", "GET"),
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).data.map((c: any) => c.id)).toEqual([
      "hc1",
      "hc3",
    ]);
    expect(hiddenHabitsMock).toHaveBeenCalledWith(
      expect.anything(),
      "c1",
      sharing,
    );
  });

  it("still returns 200 if the read-audit write throws", async () => {
    auditClientDataReadMock.mockRejectedValue(new Error("audit db down"));
    const { trainersMeListClientHabitCompletionsHandler } =
      await import("../trainersMeListClientHabitCompletionsHandler");
    const res = await trainersMeListClientHabitCompletionsHandler.handle(
      req("/trainers/me/clients/c1/habit-completions", "GET"),
    );
    expect(res.status).toBe(200);
  });
});
