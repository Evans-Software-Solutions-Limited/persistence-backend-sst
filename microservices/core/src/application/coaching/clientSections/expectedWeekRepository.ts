import { and, eq, inArray } from "drizzle-orm";
import {
  coachFormRequests,
  workoutAssignments,
  workouts,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { ProgramAssignmentRepository } from "../../repositories/programAssignmentRepository";
import type { NextWorkout, PendingRequestRow } from "./expectedWeekModel";

/**
 * PER-221: the two reads "Expected this week" needs beyond the adherence
 * report and the client's forms. Both are scoped to the calling coach AND
 * the client, so a second coach of the same athlete never sees them.
 */
export class ExpectedWeekRepository {
  /**
   * The Next workout of this coach's live programme for the client (the
   * one the athlete's plan shows). Null for a dated programme, a finished
   * one, or none.
   */
  async nextWorkout(
    trainerId: string,
    clientId: string,
    today: string,
  ): Promise<NextWorkout | null> {
    const programme =
      await new ProgramAssignmentRepository().getActiveProgrammeForRelationship(
        trainerId,
        clientId,
        today,
      );
    if (!programme?.nextAssignmentId) return null;
    const rows = await getDb()
      .select({ name: workouts.name })
      .from(workoutAssignments)
      .innerJoin(workouts, eq(workouts.id, workoutAssignments.workoutId))
      .where(
        and(
          eq(workoutAssignments.id, programme.nextAssignmentId),
          eq(workoutAssignments.trainerId, trainerId),
          eq(workoutAssignments.clientId, clientId),
        ),
      )
      .limit(1);
    const row = rows[0];
    return row
      ? { workoutName: row.name, programmeName: programme.name }
      : null;
  }

  /** The open requests behind the client's forms, by id. */
  async pendingRequests(
    trainerId: string,
    clientId: string,
    ids: string[],
  ): Promise<Map<string, PendingRequestRow>> {
    if (ids.length === 0) return new Map();
    const rows = await getDb()
      .select({
        id: coachFormRequests.id,
        scheduleId: coachFormRequests.scheduleId,
        status: coachFormRequests.status,
        sentAt: coachFormRequests.sentAt,
        dueAt: coachFormRequests.dueAt,
        remindersSent: coachFormRequests.remindersSent,
      })
      .from(coachFormRequests)
      .where(
        and(
          inArray(coachFormRequests.id, ids),
          eq(coachFormRequests.trainerId, trainerId),
          eq(coachFormRequests.clientId, clientId),
        ),
      );
    return new Map(rows.map((r) => [r.id, r]));
  }
}
