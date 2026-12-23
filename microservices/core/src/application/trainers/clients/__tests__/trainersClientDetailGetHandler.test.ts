/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (authHeader: string | undefined) => {
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    return {
      sub: "trainer-id",
      email: "t@example.com",
      email_verified: true,
      iat: 0,
      exp: 9999999999,
    };
  }),
  requireAuth: vi.fn((ctx: any) => {
    if (!ctx.user) {
      ctx.set.status = 401;
      return { message: "Unauthorized" };
    }
  }),
  getUser: vi.fn((ctx) => ctx.user || { sub: "trainer-id" }),
}));

const verdict = { value: { allowed: true } as any };
// PER-212: what the client shares with this coach (on the resolved scope).
const LEGACY = {
  workouts: true,
  food: true,
  body: true,
  habits: true,
  photos: false,
  sleep: false,
};
const sharing = { value: { ...LEGACY } };
vi.mock("../../../relationships/assertTrainerCanActForClient", () => ({
  assertTrainerCanActForClient: vi.fn(async () => verdict.value),
}));

// PER-114: the handler gates with resolveCoachScope, which runs the same
// assertTrainerCanActForClient verdict first. Delegate to the mocked verdict.
vi.mock("../../../relationships/resolveCoachScope", async () => {
  const gate =
    await import("../../../relationships/assertTrainerCanActForClient");
  return {
    resolveCoachScope: vi.fn(async (trainerId: string, clientId: string) => {
      const v: any = await gate.assertTrainerCanActForClient(
        trainerId,
        clientId,
      );
      return v.allowed
        ? {
            allowed: true,
            scope: { trainerId, clientId, sharing: sharing.value },
          }
        : v;
    }),
  };
});

// PER-114: the additive adherence fields come from the shared calculation
// (its own suites cover it); pinned here to one report.
const REPORT = vi.hoisted(() => ({
  asOf: "2026-11-20T10:00:00.000Z",
  windowDays: 7,
  calories: {
    from: "2026-11-13",
    to: "2026-11-19",
    daysOnTarget: 5,
    daysCounted: 7,
    daysNotLogged: 1,
    daysOver: 1,
    daysUnder: 0,
    perDay: [],
  },
}));
// PER-222: the band's other areas (`clientWeek.ts`, its own PGlite suite).
const safeClientWeek = vi.fn(async (): Promise<unknown> => null);
vi.mock("../../../adherence/clientWeek", () => ({
  safeClientWeek: (...a: unknown[]) => safeClientWeek(...(a as [])),
}));
vi.mock("../../../adherence/coachAdherence", async (original) => ({
  ...(await original<object>()),
  clientAdherenceReport: vi.fn(async () => REPORT),
}));

const getClientDetail = vi.fn();
vi.mock("../../../repositories/clientDetailRepository", () => ({
  ClientDetailRepository: vi.fn(function () {
    return { getClientDetail };
  }),
}));

const auditClientDataReadMock = vi.fn(async () => undefined);
vi.mock("../../../relationships/auditClientDataRead", () => ({
  auditClientDataRead: (...a: unknown[]) =>
    auditClientDataReadMock(...(a as [])),
}));

import { assertTrainerCanActForClient } from "../../../relationships/assertTrainerCanActForClient";

const auth = { authorization: "Bearer token" };

function get(clientId: string, headers: Record<string, string> = auth) {
  return new Request(`http://localhost/trainers/me/clients/${clientId}`, {
    method: "GET",
    headers,
  });
}

const FULL: any = {
  client: {
    id: "client-1",
    name: "Jane Doe",
    initials: "JD",
    avatarUrl: null,
    status: "active",
    ageYears: 30,
    heightCm: 170,
  },
  adherence: { overall: 90, band: "strong", categories: [] },
  prs: [],
  volume: { weekKg: 1500, daily: [] },
  calorieHit: null,
  goal: null,
  habits: null,
  aiSummary: {
    summary: null,
    coversDate: null,
    generatedAt: null,
    canManualRefresh: false,
  },
  thisWeek: {
    workoutsCompleted: 2,
    workoutsPlanned: 3,
    volumeKg: 1500,
    prs: 0,
    checkIns: null,
  },
  recentSessions: [],
  notes: [],
};

describe("trainersClientDetailGetHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verdict.value = { allowed: true };
    sharing.value = { ...LEGACY };
    getClientDetail.mockResolvedValue(FULL);
    auditClientDataReadMock.mockResolvedValue(undefined);
  });

  it("requires auth (401 without a bearer token)", async () => {
    const { trainersClientDetailGetHandler } =
      await import("../trainersClientDetailGetHandler");
    const res = await trainersClientDetailGetHandler.handle(
      get("client-1", {}),
    );
    expect(res.status).toBe(401);
    expect(getClientDetail).not.toHaveBeenCalled();
  });

  it("403 wrong_role when the caller is not a trainer (gate verdict mapped)", async () => {
    verdict.value = {
      allowed: false,
      reason: "wrong_role",
      status: 403,
      body: { code: "not_a_trainer", message: "…" },
    };
    const { trainersClientDetailGetHandler } =
      await import("../trainersClientDetailGetHandler");
    const res = await trainersClientDetailGetHandler.handle(get("client-1"));
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).code).toBe("not_a_trainer");
    expect(getClientDetail).not.toHaveBeenCalled();
  });

  it("403 no_relationship when there is no active relationship", async () => {
    verdict.value = {
      allowed: false,
      reason: "no_relationship",
      status: 403,
      body: { code: "not_your_client", message: "…" },
    };
    const { trainersClientDetailGetHandler } =
      await import("../trainersClientDetailGetHandler");
    const res = await trainersClientDetailGetHandler.handle(get("client-1"));
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).code).toBe("not_your_client");
    expect(getClientDetail).not.toHaveBeenCalled();
  });

  it("200 returns { data: ClientDetail } for an active client; gate is called with (trainer, client)", async () => {
    const { trainersClientDetailGetHandler } =
      await import("../trainersClientDetailGetHandler");
    const res = await trainersClientDetailGetHandler.handle(get("client-1"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.client.id).toBe("client-1");
    expect(body.data.adherence.band).toBe("strong");
    // aiSummary stub shape passes straight through (module g not built).
    expect(body.data.aiSummary).toEqual({
      summary: null,
      coversDate: null,
      generatedAt: null,
      canManualRefresh: false,
    });
    expect(assertTrainerCanActForClient).toHaveBeenCalledWith(
      "trainer-id",
      "client-1",
    );
    expect(getClientDetail).toHaveBeenCalledWith(
      "trainer-id",
      "client-1",
      undefined,
      "en",
    );
  });

  it("adds adherenceByArea and last7Days from the shared calculation (PER-114)", async () => {
    const { trainersClientDetailGetHandler } =
      await import("../trainersClientDetailGetHandler");
    const res = await trainersClientDetailGetHandler.handle(get("client-1"));
    const body = (await res.json()) as any;
    // Legacy modules pass through untouched.
    expect(body.data.adherence).toEqual(FULL.adherence);
    expect(body.data.calorieHit).toBe(null);
    expect(body.data.adherenceByArea).toEqual({
      calories: { daysOnTarget: 5, daysCounted: 7, daysNotLogged: 1 },
    });
    expect(body.data.last7Days).toEqual({
      training: null,
      calories: REPORT.calories,
      checkIn: null,
      forms: null,
      expected: [],
      nextWorkout: null,
      messages: null,
      caloriesOnTrack: null,
    });
  });

  it("PER-222: fills last7Days' check-in, forms, Next, messages and calories pill from the client's week", async () => {
    const week = {
      nextWorkout: "Upper B",
      checkIn: {
        state: "missed",
        formTitle: "Weekly check-in",
        sentAt: "2026-11-15T09:00:00.000Z",
        dueAt: "2026-11-16T09:00:00.000Z",
        submittedAt: null,
        late: false,
        reviewed: false,
      },
      forms: { outstanding: 0, newest: null },
      messages: { waiting: 2, oldestAt: "2026-11-18T08:00:00.000Z" },
      caloriesOnTrack: false,
    };
    safeClientWeek.mockResolvedValueOnce(week);
    const { trainersClientDetailGetHandler } =
      await import("../trainersClientDetailGetHandler");
    const res = await trainersClientDetailGetHandler.handle(get("client-1"));
    const body = (await res.json()) as any;
    expect(body.data.last7Days).toEqual({
      training: null,
      calories: REPORT.calories,
      checkIn: week.checkIn,
      forms: week.forms,
      expected: [],
      nextWorkout: "Upper B",
      messages: week.messages,
      caloriesOnTrack: false,
    });
    // Read for the scoped relationship, with the same 7-day report.
    expect(safeClientWeek).toHaveBeenCalledWith(
      expect.objectContaining({
        trainerId: "trainer-id",
        clientId: "client-1",
      }),
      REPORT,
    );
  });

  it("logs a coach read-audit row (category=client_detail_aggregate) after the gate passes", async () => {
    const { trainersClientDetailGetHandler } =
      await import("../trainersClientDetailGetHandler");
    const res = await trainersClientDetailGetHandler.handle(get("client-1"));
    expect(res.status).toBe(200);
    expect(auditClientDataReadMock).toHaveBeenCalledWith({
      trainerId: "trainer-id",
      clientId: "client-1",
      dataCategory: "client_detail_aggregate",
      route: "/trainers/me/clients/:clientId",
    });
  });

  it("still returns 200 with the client detail aggregate if the read-audit write throws", async () => {
    auditClientDataReadMock.mockRejectedValue(new Error("audit db down"));
    const { trainersClientDetailGetHandler } =
      await import("../trainersClientDetailGetHandler");
    const res = await trainersClientDetailGetHandler.handle(get("client-1"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.client.id).toBe("client-1");
  });

  it("PER-212: returns data.sharing and empties the modules of an unshared area", async () => {
    sharing.value = { ...LEGACY, workouts: false };
    const { trainersClientDetailGetHandler } =
      await import("../trainersClientDetailGetHandler");
    const res = await trainersClientDetailGetHandler.handle(get("client-1"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.sharing).toEqual({ ...LEGACY, workouts: false });
    expect(body.data.adherence.overall).toBeNull();
    expect(body.data.volume.weekKg).toBeNull();
    expect(body.data.thisWeek.workoutsCompleted).toBe(0);
    expect(body.data.recentSessions).toEqual([]);
    expect(body.data.client.id).toBe("client-1");
  });
});
