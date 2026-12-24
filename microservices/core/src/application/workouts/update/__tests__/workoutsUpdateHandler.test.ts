/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const assertEntitlementMock = vi.hoisted(() => vi.fn());

const workoutRepositoryMocks = {
  getById: vi.fn(),
  list: vi.fn(),
  createWithExercises: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  getQuota: vi.fn(),
};

vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (authHeader: string | undefined) => {
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return null;
    }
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

vi.mock("../../../repositories/workoutRepository", () => ({
  WorkoutRepository: vi.fn().mockImplementation(function () {
    return workoutRepositoryMocks;
  }),
}));
vi.mock("../../../entitlement/assertEntitlement", async () => {
  const actual = await vi.importActual<
    typeof import("../../../entitlement/assertEntitlement")
  >("../../../entitlement/assertEntitlement");
  return { ...actual, assertEntitlement: assertEntitlementMock };
});

const updatedWorkout = {
  id: "workout-1",
  name: "Updated Workout",
  description: null,
  createdBy: "test-user-id",
  visibility: "private" as const,
  estimatedDurationMinutes: 45,
  exercises: [],
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("WorkoutsUpdateHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    assertEntitlementMock.mockResolvedValue({ allowed: true });
    workoutRepositoryMocks.update.mockResolvedValue(updatedWorkout);
  });

  describe("rep bounds validation (Sentry PERSISTENCE-BACKEND-5)", () => {
    it.each([
      ["targetRepsMin", -1],
      ["targetRepsMax", -1],
      ["targetRepsMin", 1.5],
      ["targetRepsMax", 20.5],
      ["targetRepsMin", 2147483648],
      ["targetRepsMax", 2147483648],
    ])("rejects %s=%s before database access", async (field, value) => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      const response = await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({
            name: "Rep validation",
            exercises: [
              {
                exerciseId: "valid-exercise",
                sortOrder: 0,
                targetRepsMin: 5,
                targetRepsMax: 10,
              },
              {
                exerciseId: "invalid-exercise",
                sortOrder: 1,
                targetRepsMin: 1,
                targetRepsMax: 20,
                [field]: value,
              },
            ],
          }),
        }),
      );
      expect(response.status).toBe(422);
      expect(workoutRepositoryMocks.update).not.toHaveBeenCalled();
      expect(workoutRepositoryMocks.getById).not.toHaveBeenCalled();
      expect(assertEntitlementMock).not.toHaveBeenCalled();
    });
  });

  describe("empty rep bounds", () => {
    it.each([
      [0, 20],
      [10, 0],
      [undefined, 20],
      [10, undefined],
      [null, 20],
      [10, null],
      [0, 0],
      [undefined, undefined],
      [null, null],
      [0, undefined],
      [undefined, 0],
      [8, 12],
      [1, 1],
    ])("accepts min=%s max=%s for backend normalization", async (min, max) => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      const response = await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({
            name: "Normalize",
            exercises: [
              {
                exerciseId: "ex-1",
                sortOrder: 0,
                targetRepsMin: min,
                targetRepsMax: max,
              },
            ],
          }),
        }),
      );
      expect(response.status).toBe(200);
    });
  });

  describe("unauthenticated requests", () => {
    it("should require authentication", async () => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      const response = await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/123", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "X" }),
        }),
      );
      expect(response.status).toBe(401);
    });
  });

  describe("authenticated metadata updates", () => {
    it("402s before mutating an adapted workout after entitlement loss", async () => {
      workoutRepositoryMocks.getById.mockResolvedValue({
        id: "workout-1",
        variationKind: "loadout",
      });
      assertEntitlementMock.mockResolvedValue({
        allowed: false,
        reason: "cancelled",
        currentTier: "free",
        upgradeTo: "premium_plus",
        upgradePriceMonthly: 1999,
      });
      const { default: Elysia } = await import("elysia");
      const { coreErrorHandler } =
        await import("../../../../shared/errorHandler");
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      const app = new Elysia().use(coreErrorHandler).use(workoutsUpdateHandler);

      const response = await app.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            authorization: "Bearer test-token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ name: "Locked" }),
        }),
      );

      expect(response.status).toBe(402);
      expect(workoutRepositoryMocks.update).not.toHaveBeenCalled();
    });
    it("should return 200 single-envelope on success", async () => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      const response = await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({ name: "Updated Workout" }),
        }),
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as any;
      expect(body.data.id).toBe("workout-1");
    });

    it("should return 404 when repository returns null (not owner / not found)", async () => {
      workoutRepositoryMocks.update.mockResolvedValue(null);
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      const response = await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/other-users-workout", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({ name: "Unauthorized" }),
        }),
      );
      expect(response.status).toBe(404);
    });

    it("should reject empty name with 400", async () => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      const response = await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({ name: "" }),
        }),
      );
      expect(response.status).toBe(400);
    });

    it("should reject whitespace-only name with 400", async () => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      const response = await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({ name: "   " }),
        }),
      );
      expect(response.status).toBe(400);
    });

    it("should accept all visibility enum values", async () => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      for (const visibility of ["private", "friends", "public"]) {
        const response = await workoutsUpdateHandler.handle(
          new Request("http://localhost/workouts/workout-1", {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              authorization: "Bearer test-token",
            },
            body: JSON.stringify({ visibility }),
          }),
        );
        expect(response.status).toBe(200);
      }
    });

    it("should pass partial metadata fields through to repo", async () => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({
            name: "X",
            description: "D",
            estimatedDurationMinutes: 60,
          }),
        }),
      );

      expect(workoutRepositoryMocks.update).toHaveBeenCalledWith(
        "workout-1",
        "test-user-id",
        expect.objectContaining({
          name: "X",
          description: "D",
          estimatedDurationMinutes: 60,
        }),
        "en",
      );
    });

    it("passes show_in_owner_library through when a coach toggles it", async () => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({ showInOwnerLibrary: true }),
        }),
      );

      expect(workoutRepositoryMocks.update).toHaveBeenCalledWith(
        "workout-1",
        "test-user-id",
        expect.objectContaining({ showInOwnerLibrary: true }),
        "en",
      );
    });

    it("omits show_in_owner_library from the update when not provided", async () => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({ name: "Renamed" }),
        }),
      );

      const updateArg = workoutRepositoryMocks.update.mock.calls[0][2];
      expect("showInOwnerLibrary" in updateArg).toBe(false);
    });
  });

  describe("nested-exercise updates", () => {
    it("should pass exercises array through to repo for full-replacement", async () => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({
            exercises: [
              {
                exerciseId: "ex-1",
                sortOrder: 0,
                targetRepsMin: 5,
                targetRepsMax: 8,
              },
            ],
          }),
        }),
      );

      expect(workoutRepositoryMocks.update).toHaveBeenCalledWith(
        "workout-1",
        "test-user-id",
        expect.objectContaining({
          exercises: expect.arrayContaining([
            expect.objectContaining({ exerciseId: "ex-1" }),
          ]),
        }),
        "en",
      );
    });

    it("should accept empty exercises array (full clear)", async () => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({ exercises: [] }),
        }),
      );

      expect(workoutRepositoryMocks.update).toHaveBeenCalledWith(
        "workout-1",
        "test-user-id",
        expect.objectContaining({ exercises: [] }),
        "en",
      );
    });

    it("should return 400 when targetRepsMin > targetRepsMax in any exercise", async () => {
      const { workoutsUpdateHandler } =
        await import("../workoutsUpdateHandler");
      const response = await workoutsUpdateHandler.handle(
        new Request("http://localhost/workouts/workout-1", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            authorization: "Bearer test-token",
          },
          body: JSON.stringify({
            exercises: [
              {
                exerciseId: "ex-1",
                sortOrder: 0,
                targetRepsMin: 12,
                targetRepsMax: 8,
              },
            ],
          }),
        }),
      );
      expect(response.status).toBe(400);
    });
  });
});
