/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (authHeader: string | undefined) => {
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    return {
      sub: "trainer-id",
      email: "t@x.com",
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

const swapCore = vi.fn();
vi.mock("../swapClientProgrammeWorkout", () => ({
  swapClientProgrammeWorkoutOnBehalf: (...args: unknown[]) => swapCore(...args),
}));

import { trainersClientProgrammeWorkoutSwapHandler } from "../trainersClientProgrammeWorkoutSwapHandler";

const auth = {
  authorization: "Bearer token",
  "Content-Type": "application/json",
};

function patch(body: unknown, headers: Record<string, string> = auth) {
  return new Request(
    "http://localhost/trainers/me/clients/client-1/program-assignments/pa-1/workouts",
    { method: "PATCH", headers, body: JSON.stringify(body) },
  );
}

const BODY = { fromAssignmentId: "wa-next", toWorkoutId: "w-new" };

describe("trainersClientProgrammeWorkoutSwapHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    swapCore.mockResolvedValue({
      ok: true,
      data: {
        programAssignmentId: "pa-1",
        assignmentIds: ["wa-1", "wa-2"],
        nextKept: false,
        keptDifferent: 2,
      },
    });
  });

  it("requires auth and never reaches the core", async () => {
    const res = await trainersClientProgrammeWorkoutSwapHandler.handle(
      patch(BODY, { "Content-Type": "application/json" }),
    );
    expect(res.status).toBe(401);
    expect(swapCore).not.toHaveBeenCalled();
  });

  it("rejects a body without Next's row and the replacement", async () => {
    for (const body of [
      { toWorkoutId: "w-new" },
      { fromAssignmentId: "wa-next" },
      // The old shape: the app no longer names the workouts to move.
      { fromWorkoutIds: ["w-old"], toWorkoutId: "w-new" },
    ]) {
      const res = await trainersClientProgrammeWorkoutSwapHandler.handle(
        patch(body),
      );
      expect(res.status).toBe(422);
    }
    expect(swapCore).not.toHaveBeenCalled();
  });

  it("returns the core's 403 when the caller isn't the client's active coach", async () => {
    swapCore.mockResolvedValue({
      ok: false,
      status: 403,
      body: { code: "not_your_client", message: "x" },
    });
    const res = await trainersClientProgrammeWorkoutSwapHandler.handle(
      patch(BODY),
    );
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).code).toBe("not_your_client");
  });

  it("200s with the swapped rows, threading params and body through", async () => {
    const res = await trainersClientProgrammeWorkoutSwapHandler.handle(
      patch(BODY),
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).data).toEqual({
      programAssignmentId: "pa-1",
      assignmentIds: ["wa-1", "wa-2"],
      nextKept: false,
      keptDifferent: 2,
    });
    expect(swapCore).toHaveBeenCalledWith({
      trainerId: "trainer-id",
      clientId: "client-1",
      programAssignmentId: "pa-1",
      body: BODY,
    });
  });
});
