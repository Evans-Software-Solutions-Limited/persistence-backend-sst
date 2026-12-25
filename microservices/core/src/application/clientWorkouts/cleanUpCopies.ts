import {
  and,
  eq,
  inArray,
  isNull,
  lt,
  ne,
  not,
  notExists,
  or,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  clientWorkouts,
  programAssignments,
  programWorkouts,
  workoutAssignments,
  workoutPrograms,
  workouts,
  workoutSessions,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import { LIVE_ASSIGNMENT_STATUSES } from "../repositories/programRepository";

/**
 * How long an unused copy is kept. A phone that was offline may still send a
 * workout done from it.
 */
export const KEEP_UNUSED_DAYS = 30;
/** How often a copy in use is marked as such (`updated_at`). */
const MARK_USED_DAYS = 7;
const DAY_MS = 86_400_000;
const BATCH = 200;

/**
 * Nothing uses the copy: no assignment, open or done, no workout anyone has
 * done, no programme, no gym setup made from it. The client's own version also
 * counts as used while an ongoing programme will bring that workout back.
 */
function unused(db: DbOrTx) {
  const id = clientWorkouts.workoutId;
  const child = alias(workouts, "child");
  return and(
    notExists(
      db
        .select({ id: workoutAssignments.id })
        .from(workoutAssignments)
        .where(
          or(
            eq(workoutAssignments.workoutId, id),
            eq(workoutAssignments.swappedFromWorkoutId, id),
          ),
        ),
    ),
    notExists(
      db
        .select({ id: workoutSessions.id })
        .from(workoutSessions)
        .where(eq(workoutSessions.workoutId, id)),
    ),
    notExists(
      db
        .select({ id: programWorkouts.id })
        .from(programWorkouts)
        .where(eq(programWorkouts.workoutId, id)),
    ),
    notExists(
      db
        .select({ id: child.id })
        .from(child)
        .where(eq(child.parentWorkoutId, id)),
    ),
    or(
      ne(clientWorkouts.scope, "ongoing"),
      isNull(clientWorkouts.clientId),
      notExists(
        db
          .select({ id: programAssignments.id })
          .from(programAssignments)
          .innerJoin(
            workoutPrograms,
            eq(workoutPrograms.id, programAssignments.programId),
          )
          .innerJoin(
            programWorkouts,
            eq(programWorkouts.programId, programAssignments.programId),
          )
          .where(
            and(
              eq(programAssignments.clientId, clientWorkouts.clientId),
              eq(programAssignments.assignedBy, clientWorkouts.trainerId),
              inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
              isNull(workoutPrograms.durationWeeks),
              eq(programWorkouts.workoutId, clientWorkouts.libraryWorkoutId),
            ),
          ),
      ),
    ),
  );
}

/**
 * Delete the copies nothing has used for a while (PER-231). Many things can
 * take the last workout off a copy, so none of them has to say so: copies in
 * use are marked here every week, and one that goes unmarked for that week and
 * `KEEP_UNUSED_DAYS` more is deleted.
 */
export async function cleanUpClientCopies(now: Date): Promise<number> {
  const before = new Date(
    now.getTime() - (KEEP_UNUSED_DAYS + MARK_USED_DAYS) * DAY_MS,
  );
  const marked = new Date(now.getTime() - MARK_USED_DAYS * DAY_MS);
  return getDb().transaction(async (tx) => {
    await tx
      .update(clientWorkouts)
      .set({ updatedAt: now })
      .where(and(lt(clientWorkouts.updatedAt, marked), not(unused(tx)!)));
    const found = await tx
      .select({ id: clientWorkouts.workoutId })
      .from(clientWorkouts)
      .where(and(lt(clientWorkouts.updatedAt, before), unused(tx)))
      .orderBy(clientWorkouts.updatedAt)
      .limit(BATCH);
    if (found.length === 0) return 0;
    // Locked, then checked again: nobody can start using one in between.
    const locked = await tx
      .select({ id: workouts.id })
      .from(workouts)
      .where(
        inArray(
          workouts.id,
          found.map((f) => f.id),
        ),
      )
      .orderBy(workouts.id)
      .for("update");
    const still = await tx
      .select({ id: clientWorkouts.workoutId })
      .from(clientWorkouts)
      .where(
        and(
          inArray(
            clientWorkouts.workoutId,
            locked.map((l) => l.id),
          ),
          lt(clientWorkouts.updatedAt, before),
          unused(tx),
        ),
      );
    if (still.length === 0) return 0;
    const gone = await tx
      .delete(workouts)
      .where(
        inArray(
          workouts.id,
          still.map((s) => s.id),
        ),
      )
      .returning({ id: workouts.id });
    return gone.length;
  });
}
