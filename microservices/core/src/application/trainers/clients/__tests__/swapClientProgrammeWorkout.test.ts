/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../../clientWorkouts/clientVersions", () => ({
  lockCoachClient: vi.fn(async () => true),
}));
vi.mock("@persistence/db/client", () => ({
  getDb: vi.fn(),
}));

vi.mock("../../../relationships/assertTrainerCanActForClient", () => ({
  assertTrainerCanActForClient: vi.fn(),
}));

vi.mock("../../../relationships/auditTrainerAction", () => ({
  auditTrainerAction: vi.fn(),
}));

const repoSwap = vi.fn();
vi.mock("../../../repositories/programAssignmentRepository", () => ({
  ProgramAssignmentRepository: vi.fn(function () {
    return { swapProgrammeWorkouts: repoSwap };
  }),
}));

vi.mock("../../onBehalfNotifications", () => ({
  emitTrainerOnBehalfNotification: vi.fn(async () => {}),
}));

import { getDb } from "@persistence/db/client";
import { assertTrainerCanActForClient } from "../../../relationships/assertTrainerCanActForClient";
import { auditTrainerAction } from "../../../relationships/auditTrainerAction";
import { emitTrainerOnBehalfNotification } from "../../onBehalfNotifications";
import { swapClientProgrammeWorkoutOnBehalf } from "../swapClientProgrammeWorkout";

function makeDb(txStub: unknown = {}) {
  return {
    transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(txStub),
    ),
  };
}

const ARGS = {
  trainerId: "trainer-1",
  clientId: "client-1",
  programAssignmentId: "pa-1",
  body: { fromAssignmentId: "wa-next", toWorkoutId: "w-new" },
};

describe("swapClientProgrammeWorkoutOnBehalf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (getDb as any).mockReturnValue(makeDb());
    repoSwap.mockResolvedValue({
      result: "swapped",
      toWorkoutId: "w-new",
      assignmentIds: ["wa-1", "wa-2"],
      fromWorkoutId: "w-old",
      slotWorkoutId: "w-template",
      nextKept: false,
      keptDifferent: 0,
    });
    (auditTrainerAction as any).mockResolvedValue(undefined);
  });

  it("403s for a coach who can't act for the client — no swap, audit or notification", async () => {
    (assertTrainerCanActForClient as any).mockResolvedValue({
      allowed: false,
      reason: "no_relationship",
      status: 403,
      body: { code: "not_your_client", message: "nope" },
    });
    const result = await swapClientProgrammeWorkoutOnBehalf(ARGS);
    expect(result).toEqual({
      ok: false,
      status: 403,
      body: { code: "not_your_client", message: "nope" },
    });
    expect(assertTrainerCanActForClient).toHaveBeenCalledWith(
      "trainer-1",
      "client-1",
    );
    expect(repoSwap).not.toHaveBeenCalled();
    expect(auditTrainerAction).not.toHaveBeenCalled();
    expect(emitTrainerOnBehalfNotification).not.toHaveBeenCalled();
  });

  it("swaps on the tx, writes one audit row for the programme, then notifies", async () => {
    (assertTrainerCanActForClient as any).mockResolvedValue({ allowed: true });
    const txStub = { marker: "tx" };
    (getDb as any).mockReturnValue(makeDb(txStub));

    const result = await swapClientProgrammeWorkoutOnBehalf(ARGS);

    expect(result).toEqual({
      ok: true,
      data: {
        programAssignmentId: "pa-1",
        assignmentIds: ["wa-1", "wa-2"],
        nextKept: false,
        keptDifferent: 0,
      },
    });
    // Next's row goes to the repository, which works out what moves.
    expect(repoSwap).toHaveBeenCalledWith(
      "trainer-1",
      "client-1",
      "pa-1",
      "wa-next",
      "w-new",
      txStub,
    );
    expect(auditTrainerAction).toHaveBeenCalledTimes(1);
    expect(auditTrainerAction).toHaveBeenCalledWith({
      trainerId: "trainer-1",
      clientId: "client-1",
      actionType: "workout_swapped",
      targetTable: "program_assignments",
      targetRowId: "pa-1",
      payload: {
        fromWorkoutId: "w-old",
        slotWorkoutId: "w-template",
        fromAssignmentId: "wa-next",
        toWorkoutId: "w-new",
        assignmentIds: ["wa-1", "wa-2"],
        nextKept: false,
        keptDifferent: 0,
      },
      tx: txStub,
    });
    const note = (emitTrainerOnBehalfNotification as any).mock.calls[0][0];
    expect(note).toMatchObject({
      clientId: "client-1",
      trainerId: "trainer-1",
      type: "workout_assigned",
      action: "programmeChanged",
      deepLink: "/workouts/w-new",
      relatedEntityType: "program_assignment",
      relatedEntityId: "pa-1",
    });
  });

  it("says when Next was already started and kept its version", async () => {
    (assertTrainerCanActForClient as any).mockResolvedValue({ allowed: true });
    repoSwap.mockResolvedValue({
      result: "swapped",
      toWorkoutId: "w-new",
      assignmentIds: ["wa-2"],
      fromWorkoutId: "w-old",
      slotWorkoutId: "w-old",
      nextKept: true,
      keptDifferent: 0,
    });
    const result = await swapClientProgrammeWorkoutOnBehalf(ARGS);
    expect(result).toEqual({
      ok: true,
      data: {
        programAssignmentId: "pa-1",
        assignmentIds: ["wa-2"],
        nextKept: true,
        keptDifferent: 0,
      },
    });
    expect((auditTrainerAction as any).mock.calls[0][0].payload).toMatchObject({
      fromWorkoutId: "w-old",
      nextKept: true,
      keptDifferent: 0,
    });
  });

  it("passes on the later workouts kept on a different version, and audits them", async () => {
    (assertTrainerCanActForClient as any).mockResolvedValue({ allowed: true });
    repoSwap.mockResolvedValue({
      result: "swapped",
      toWorkoutId: "w-new",
      assignmentIds: ["wa-next"],
      fromWorkoutId: "w-c2",
      slotWorkoutId: "w-template",
      nextKept: false,
      keptDifferent: 3,
    });
    const result = await swapClientProgrammeWorkoutOnBehalf(ARGS);
    expect(result).toMatchObject({ ok: true, data: { keptDifferent: 3 } });
    expect((auditTrainerAction as any).mock.calls[0][0].payload).toMatchObject({
      keptDifferent: 3,
    });
  });

  it("409 nothing_to_swap says how many later workouts are on a different version", async () => {
    (assertTrainerCanActForClient as any).mockResolvedValue({ allowed: true });
    repoSwap.mockResolvedValue({ result: "nothing_to_swap", keptDifferent: 2 });
    expect(await swapClientProgrammeWorkoutOnBehalf(ARGS)).toEqual({
      ok: false,
      status: 409,
      body: {
        code: "nothing_to_swap",
        message:
          "No later workouts in this programme use this version of the workout",
        keptDifferent: 2,
      },
    });
    expect(auditTrainerAction).not.toHaveBeenCalled();
  });

  it.each([
    ["not_found", 404],
    ["nothing_to_swap", 409],
    ["invalid_workout", 422],
    ["same_workout", 422],
  ] as const)(
    "maps %s to %d without auditing or notifying",
    async (code, status) => {
      (assertTrainerCanActForClient as any).mockResolvedValue({
        allowed: true,
      });
      repoSwap.mockResolvedValue({ result: code });
      const result = await swapClientProgrammeWorkoutOnBehalf(ARGS);
      expect(result.ok).toBe(false);
      expect((result as any).status).toBe(status);
      expect((result as any).body.code).toBe(code);
      expect(auditTrainerAction).not.toHaveBeenCalled();
      expect(emitTrainerOnBehalfNotification).not.toHaveBeenCalled();
    },
  );

  it("doesn't notify when the audit write fails (the tx rolls back)", async () => {
    (assertTrainerCanActForClient as any).mockResolvedValue({ allowed: true });
    (auditTrainerAction as any).mockRejectedValue(new Error("audit failed"));
    await expect(swapClientProgrammeWorkoutOnBehalf(ARGS)).rejects.toThrow(
      "audit failed",
    );
    expect(emitTrainerOnBehalfNotification).not.toHaveBeenCalled();
  });
});
