import { getDb } from "@persistence/db/client";
import { lockCoachClient } from "../../clientWorkouts/clientVersions";
import { assertTrainerCanActForClient } from "../../relationships/assertTrainerCanActForClient";
import { auditTrainerAction } from "../../relationships/auditTrainerAction";
import { ProgramAssignmentRepository } from "../../repositories/programAssignmentRepository";
import { emitTrainerOnBehalfNotification } from "../onBehalfNotifications";

/**
 * Body shape — Next's own row (`workout_assignments.id`), and the
 * replacement. The server works out which workouts move from that row, so
 * the app can never name the wrong ones.
 */
export interface SwapClientProgrammeWorkoutBody {
  fromAssignmentId: string;
  toWorkoutId: string;
}

export interface SwapClientProgrammeWorkoutArgs {
  trainerId: string;
  clientId: string;
  programAssignmentId: string;
  body: SwapClientProgrammeWorkoutBody;
}

export type SwapClientProgrammeWorkoutResult =
  | {
      ok: true;
      data: {
        programAssignmentId: string;
        assignmentIds: string[];
        /** Next was already started, so it keeps its current version. */
        nextKept: boolean;
        /** Later open workouts left alone: on a different version. */
        keptDifferent: number;
      };
    }
  | {
      ok: false;
      status: 403 | 404 | 409 | 422;
      body: { code: string; message: string; keptDifferent?: number };
    };

const ERRORS = {
  not_found: {
    status: 404,
    code: "not_found",
    message: "Programme assignment or workout not found",
  },
  nothing_to_swap: {
    status: 409,
    code: "nothing_to_swap",
    message:
      "No later workouts in this programme use this version of the workout",
  },
  invalid_workout: {
    status: 422,
    code: "invalid_workout",
    message: "The replacement workout must be your own or public",
  },
  same_workout: {
    status: 422,
    code: "same_workout",
    message: "The replacement is the same workout",
  },
} as const;

/**
 * PER-214 (C5e): the coach's Quick edit applied to the rest of ONE client's
 * programme. Moves the open workouts of the programme assignment that are on
 * the same version as Next onto the copy, and reports any left on a
 * different version (see `ProgramAssignmentRepository.swapProgrammeWorkouts`).
 *
 *   1. `assertTrainerCanActForClient` (active coach of this client, coach role).
 *   2. The swap and one `trainer_actions_audit` row (`workout_swapped`, on the
 *      programme assignment, listing the rows) in ONE transaction. A 404/409/
 *      422 short-circuits before the audit, so nothing is written.
 *   3. A best-effort notification to the client after commit (the Workouts
 *      opt-out bucket, as the single swap).
 */
export async function swapClientProgrammeWorkoutOnBehalf({
  trainerId,
  clientId,
  programAssignmentId,
  body,
}: SwapClientProgrammeWorkoutArgs): Promise<SwapClientProgrammeWorkoutResult> {
  const verdict = await assertTrainerCanActForClient(trainerId, clientId);
  if (!verdict.allowed) {
    return { ok: false, status: verdict.status, body: verdict.body };
  }

  const repository = new ProgramAssignmentRepository();

  const outcome = await getDb().transaction(async (tx) => {
    // First, as a save of the client's workout does (PER-262): one at a time.
    await lockCoachClient(tx, trainerId, clientId);
    const swap = await repository.swapProgrammeWorkouts(
      trainerId,
      clientId,
      programAssignmentId,
      body.fromAssignmentId,
      body.toWorkoutId,
      tx,
    );
    if (swap.result !== "swapped") return swap;

    await auditTrainerAction({
      trainerId,
      clientId,
      actionType: "workout_swapped",
      targetTable: "program_assignments",
      targetRowId: programAssignmentId,
      // `fromWorkoutId` (the first, Next's own) is what the Coach changes
      // feed names; the slot it stands in is kept for the record.
      payload: {
        fromWorkoutId: swap.fromWorkoutId,
        slotWorkoutId: swap.slotWorkoutId,
        fromAssignmentId: body.fromAssignmentId,
        toWorkoutId: swap.toWorkoutId,
        assignmentIds: swap.assignmentIds,
        nextKept: swap.nextKept,
        keptDifferent: swap.keptDifferent,
      },
      tx,
    });

    return swap;
  });

  if (outcome.result !== "swapped") {
    const e = ERRORS[outcome.result];
    return {
      ok: false,
      status: e.status,
      body: {
        code: e.code,
        message: e.message,
        ...(outcome.result === "nothing_to_swap"
          ? { keptDifferent: outcome.keptDifferent }
          : {}),
      },
    };
  }

  await emitTrainerOnBehalfNotification({
    clientId,
    trainerId,
    type: "workout_assigned",
    action: "programmeChanged",
    deepLink: `/workouts/${outcome.toWorkoutId}`,
    relatedEntityType: "program_assignment",
    relatedEntityId: programAssignmentId,
  });

  return {
    ok: true,
    data: {
      programAssignmentId,
      assignmentIds: outcome.assignmentIds,
      nextKept: outcome.nextKept,
      keptDifferent: outcome.keptDifferent,
    },
  };
}
