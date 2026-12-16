/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = { getById: vi.fn(), addSet: vi.fn() };

vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (authHeader: string | undefined) => {
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    return {
      sub: "test-user-id",
      email: "test@example.com",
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
  getUser: vi.fn((ctx) => ctx.user || { sub: "test-user-id" }),
}));

vi.mock("../../../../repositories/sessionRepository", () => ({
  SessionRepository: vi.fn().mockImplementation(function () {
    return mocks;
  }),
}));

describe("SetsCreateHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.addSet.mockResolvedValue({
      id: "set-1",
      sessionExerciseId: "se-1",
      setNumber: 1,
      reps: 10,
      weightKg: "50",
      createdAt: new Date(),
    });
  });

  it("should require authentication", async () => {
    const { setsCreateHandler } = await import("../setsCreateHandler");
    const response = await setsCreateHandler.handle(
      new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(401);
  });

  it("should return 404 when session not found", async () => {
    mocks.getById.mockResolvedValue(null);
    const { setsCreateHandler } = await import("../setsCreateHandler");
    const response = await setsCreateHandler.handle(
      new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
        method: "POST",
        body: JSON.stringify({ reps: 10 }),
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
      }),
    );
    expect(response.status).toBe(404);
  });

  it("should return 404 when exercise not found in session", async () => {
    mocks.getById.mockResolvedValue({ id: "s1", exercises: [] });
    const { setsCreateHandler } = await import("../setsCreateHandler");
    const response = await setsCreateHandler.handle(
      new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
        method: "POST",
        body: JSON.stringify({ reps: 10 }),
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
      }),
    );
    expect(response.status).toBe(404);
  });

  it("should return 201 on success", async () => {
    mocks.getById.mockResolvedValue({
      id: "s1",
      exercises: [
        {
          id: "se-1",
          sessionId: "s1",
          exerciseId: "ex1",
          sortOrder: 1,
          notes: null,
          createdAt: new Date(),
        },
      ],
    });
    const { setsCreateHandler } = await import("../setsCreateHandler");
    const response = await setsCreateHandler.handle(
      new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
        method: "POST",
        body: JSON.stringify({ reps: 10 }),
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
      }),
    );
    expect(response.status).toBe(201);
    const data = (await response.json()) as any;
    expect(data).toHaveProperty("data");
    expect(data.data).toHaveProperty("id");
  });

  // Sentry PERSISTENCE-BACKEND-8: `weight_kg` numeric(6,2) / `distance_meters`
  // numeric(8,2). Oversized values 422 at the validator instead of reaching
  // Postgres as a `numeric field overflow` 500.
  it.each([
    ["weightKg above numeric(6,2)", { weightKg: 10000 }],
    ["weightKg string above numeric(6,2)", { weightKg: "12345.6" }],
    ["negative weightKg", { weightKg: -0.5 }],
    ["distanceMeters above numeric(8,2)", { distanceMeters: 1000000 }],
    ["distanceMeters non-numeric string", { distanceMeters: "far" }],
    // PERSISTENCE-BACKEND-C: these overflow personal_records, not the set row.
    ["reps above the limit", { reps: 10001 }],
    ["fractional reps", { reps: 8.5 }],
    ["negative reps", { reps: -1 }],
    ["durationSeconds above 24 hours", { durationSeconds: 86401 }],
  ])("should 422 %s without touching the repository", async (_label, body) => {
    const { setsCreateHandler } = await import("../setsCreateHandler");
    const response = await setsCreateHandler.handle(
      new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
        method: "POST",
        body: JSON.stringify({ reps: 10, ...body }),
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
      }),
    );
    expect(response.status).toBe(422);
    expect(mocks.getById).not.toHaveBeenCalled();
    expect(mocks.addSet).not.toHaveBeenCalled();
  });

  it("should handle all optional set parameters", async () => {
    mocks.getById.mockResolvedValue({
      id: "s1",
      exercises: [
        {
          id: "se-1",
          sessionId: "s1",
          exerciseId: "ex1",
          sortOrder: 1,
          notes: null,
          createdAt: new Date(),
        },
      ],
    });
    mocks.addSet.mockResolvedValue({
      id: "set-1",
      sessionExerciseId: "se-1",
      setNumber: 2,
      reps: 12,
      weightKg: "60",
      durationSeconds: 45,
      distanceMeters: "100",
      rpe: 8,
      restAfterSeconds: 90,
      isPersonalRecord: true,
      createdAt: new Date(),
    });
    const { setsCreateHandler } = await import("../setsCreateHandler");
    const response = await setsCreateHandler.handle(
      new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
        method: "POST",
        body: JSON.stringify({
          setNumber: 2,
          reps: 12,
          weightKg: 60,
          durationSeconds: 45,
          distanceMeters: "100",
          rpe: 8,
          restAfterSeconds: 90,
          isPersonalRecord: true,
        }),
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
      }),
    );
    expect(response.status).toBe(201);
    const data = (await response.json()) as any;
    expect(data.data).toBeDefined();
  });

  it("should handle numeric weightKg parameter", async () => {
    mocks.getById.mockResolvedValue({
      id: "s1",
      exercises: [
        {
          id: "se-1",
          sessionId: "s1",
          exerciseId: "ex1",
          sortOrder: 1,
          notes: null,
          createdAt: new Date(),
        },
      ],
    });
    const { setsCreateHandler } = await import("../setsCreateHandler");
    const response = await setsCreateHandler.handle(
      new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
        method: "POST",
        body: JSON.stringify({ reps: 10, weightKg: 75 }),
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
      }),
    );
    expect(response.status).toBe(201);
  });

  it("should handle string weightKg parameter", async () => {
    mocks.getById.mockResolvedValue({
      id: "s1",
      exercises: [
        {
          id: "se-1",
          sessionId: "s1",
          exerciseId: "ex1",
          sortOrder: 1,
          notes: null,
          createdAt: new Date(),
        },
      ],
    });
    const { setsCreateHandler } = await import("../setsCreateHandler");
    const response = await setsCreateHandler.handle(
      new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
        method: "POST",
        body: JSON.stringify({ reps: 10, weightKg: "75.5" }),
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
      }),
    );
    expect(response.status).toBe(201);
  });

  it("should handle distanceMeters parameter", async () => {
    mocks.getById.mockResolvedValue({
      id: "s1",
      exercises: [
        {
          id: "se-1",
          sessionId: "s1",
          exerciseId: "ex1",
          sortOrder: 1,
          notes: null,
          createdAt: new Date(),
        },
      ],
    });
    const { setsCreateHandler } = await import("../setsCreateHandler");
    const response = await setsCreateHandler.handle(
      new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
        method: "POST",
        body: JSON.stringify({ durationSeconds: 600, distanceMeters: 1000 }),
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
      }),
    );
    expect(response.status).toBe(201);
  });

  it("should use default setNumber when not provided", async () => {
    mocks.getById.mockResolvedValue({
      id: "s1",
      exercises: [
        {
          id: "se-1",
          sessionId: "s1",
          exerciseId: "ex1",
          sortOrder: 1,
          notes: null,
          createdAt: new Date(),
        },
      ],
    });
    const { setsCreateHandler } = await import("../setsCreateHandler");
    const response = await setsCreateHandler.handle(
      new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
        method: "POST",
        body: JSON.stringify({ reps: 10 }),
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
      }),
    );
    expect(response.status).toBe(201);
  });

  describe("isCompleted / completedAt invariant (bugbot)", () => {
    function setupSession() {
      mocks.getById.mockResolvedValue({
        id: "s1",
        exercises: [
          {
            id: "se-1",
            sessionId: "s1",
            exerciseId: "ex1",
            sortOrder: 1,
            notes: null,
            createdAt: new Date(),
          },
        ],
      });
    }

    it("auto-stamps completedAt = now when isCompleted: true and completedAt is null", async () => {
      // The bugbot scenario: client sends an explicit `completedAt: null`
      // alongside `isCompleted: true`. Old logic checked `!== undefined`
      // which is true for null and bypassed the auto-stamp, producing a
      // row with isCompleted=true / completedAt=null. New logic stamps
      // server-side regardless.
      setupSession();
      const before = Date.now();
      const { setsCreateHandler } = await import("../setsCreateHandler");
      await setsCreateHandler.handle(
        new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
          method: "POST",
          body: JSON.stringify({
            reps: 5,
            weightKg: 100,
            isCompleted: true,
            completedAt: null,
          }),
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
        }),
      );
      const persisted = mocks.addSet.mock.calls[0]?.[0];
      expect(persisted?.isCompleted).toBe(true);
      expect(persisted?.completedAt).toBeInstanceOf(Date);
      expect(persisted?.completedAt.getTime()).toBeGreaterThanOrEqual(before);
    });

    it("auto-stamps when isCompleted: true and completedAt is omitted", async () => {
      setupSession();
      const before = Date.now();
      const { setsCreateHandler } = await import("../setsCreateHandler");
      await setsCreateHandler.handle(
        new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
          method: "POST",
          body: JSON.stringify({ reps: 5, weightKg: 100, isCompleted: true }),
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
        }),
      );
      const persisted = mocks.addSet.mock.calls[0]?.[0];
      expect(persisted?.isCompleted).toBe(true);
      expect(persisted?.completedAt).toBeInstanceOf(Date);
      expect(persisted?.completedAt.getTime()).toBeGreaterThanOrEqual(before);
    });

    it("uses the client-provided completedAt when an ISO string is sent", async () => {
      setupSession();
      const explicitTime = "2026-05-04T10:30:00.000Z";
      const { setsCreateHandler } = await import("../setsCreateHandler");
      await setsCreateHandler.handle(
        new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
          method: "POST",
          body: JSON.stringify({
            reps: 5,
            weightKg: 100,
            isCompleted: true,
            completedAt: explicitTime,
          }),
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
        }),
      );
      const persisted = mocks.addSet.mock.calls[0]?.[0];
      expect(persisted?.isCompleted).toBe(true);
      expect(persisted?.completedAt).toEqual(new Date(explicitTime));
    });

    it("leaves completedAt null when isCompleted is omitted (default false)", async () => {
      setupSession();
      const { setsCreateHandler } = await import("../setsCreateHandler");
      await setsCreateHandler.handle(
        new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
          method: "POST",
          body: JSON.stringify({ reps: 10, weightKg: 50 }),
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
        }),
      );
      const persisted = mocks.addSet.mock.calls[0]?.[0];
      expect(persisted?.isCompleted).toBe(false);
      expect(persisted?.completedAt).toBeNull();
    });

    it("leaves completedAt null when isCompleted: false with explicit null", async () => {
      setupSession();
      const { setsCreateHandler } = await import("../setsCreateHandler");
      await setsCreateHandler.handle(
        new Request("http://localhost/sessions/s1/exercises/se-1/sets", {
          method: "POST",
          body: JSON.stringify({
            reps: 10,
            weightKg: 50,
            isCompleted: false,
            completedAt: null,
          }),
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
        }),
      );
      const persisted = mocks.addSet.mock.calls[0]?.[0];
      expect(persisted?.isCompleted).toBe(false);
      expect(persisted?.completedAt).toBeNull();
    });
  });
});
