import { and, desc, eq } from "drizzle-orm";
import { profiles, workoutAssignments } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { WorkoutWithExercises } from "../repositories/workoutRepository";
import { sameWorkoutIds } from "./clientVersions";
import { lastFinished, planAt, planDone } from "./finishedWorkout";
import { changedExerciseIds, diffPlans } from "./planDiff";

export interface CoachChange {
  coachId: string;
  coachName: string | null;
  exerciseIds: string[];
}

/**
 * "Changed by Ellie" (PER-262, C15g): the exercises a coach has changed since
 * this client last did the workout, or in a copy made for them, since the
 * Library one. Worked out from the plans themselves, so doing the workout
 * once clears it. Null for someone's own workout, or one a coach didn't give
 * them.
 */
export async function coachChangeFor(
  clientId: string,
  workout: WorkoutWithExercises,
): Promise<CoachChange | null> {
  if (workout.createdBy === clientId) return null;
  const db = getDb();
  const [given] = await db
    .select({
      coachId: workoutAssignments.trainerId,
      coachName: profiles.fullName,
    })
    .from(workoutAssignments)
    .leftJoin(profiles, eq(profiles.id, workoutAssignments.trainerId))
    .where(
      and(
        eq(workoutAssignments.workoutId, workout.id),
        eq(workoutAssignments.clientId, clientId),
      ),
    )
    .orderBy(desc(workoutAssignments.createdAt))
    .limit(1);
  // Only the coach who wrote it changes it: not a public workout's author.
  if (!given || given.coachId !== workout.createdBy) return null;

  const same = await sameWorkoutIds(db, clientId, workout.id);
  const [last] = await lastFinished(db, clientId, same.ids);
  const before = last
    ? await planDone(db, { ...last, id: last.sessionId })
    : same.libraryWorkoutId === workout.id
      ? null
      : await planAt(db, same.libraryWorkoutId, null);
  if (!before) return null;
  const exerciseIds = changedExerciseIds(
    diffPlans(before, workout.exercises, () => ""),
  );
  return exerciseIds.length > 0 ? { ...given, exerciseIds } : null;
}
