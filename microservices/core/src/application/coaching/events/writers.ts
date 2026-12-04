import { and, eq, isNull } from "drizzle-orm";
import {
  exerciseSets,
  exercises,
  personalRecords,
  profiles,
  ptClientRelationships,
  sessionExercises,
  workoutSessions,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { DbOrTx } from "../../repositories/personalRecordsRepository";
import { coachesSharingPhotos } from "../../media/photoSharing";
import { deliverCoachEvents, recordCoachEvent } from "./coachEvents";

/**
 * Event writers that hook into existing code paths (PER-117, design C D4).
 * Each is a side effect only: it never changes the response of the path it is
 * called from, and the session hook never fails the request.
 */

interface ActiveCoach {
  trainerId: string;
  relationshipId: string;
  activatedAt: Date | null;
}

/** The athlete's active, human coaches whose accounts aren't deleted. */
export async function activeCoachesOf(
  db: DbOrTx,
  clientId: string,
): Promise<ActiveCoach[]> {
  return db
    .select({
      trainerId: ptClientRelationships.trainerId,
      relationshipId: ptClientRelationships.id,
      activatedAt: ptClientRelationships.activatedAt,
    })
    .from(ptClientRelationships)
    .innerJoin(profiles, eq(profiles.id, ptClientRelationships.trainerId))
    .where(
      and(
        eq(ptClientRelationships.clientId, clientId),
        eq(ptClientRelationships.status, "active"),
        eq(ptClientRelationships.isAiTrainer, false),
        isNull(profiles.deletedAt),
      ),
    );
}

/**
 * A completed workout: one `workout_completed` event per active coach, with
 * the athlete's rating and note, plus one `record_hit` event per coach when
 * the workout set records. Called after the session write has committed
 * (`PATCH /sessions/:id` → completed, `POST /sessions/record`). Keyed by the
 * session, so a replay or a second completion writes nothing new. A workout
 * finished before this coach's coaching started is not theirs to hear about.
 */
export async function recordWorkoutCompleted(
  userId: string,
  sessionId: string,
): Promise<string[]> {
  const db = getDb();
  const sessions = await db
    .select({
      id: workoutSessions.id,
      name: workoutSessions.name,
      status: workoutSessions.status,
      completedAt: workoutSessions.completedAt,
      rating: workoutSessions.sessionRating,
      difficulty: workoutSessions.difficultyRanking,
      note: workoutSessions.userNotes,
      durationSeconds: workoutSessions.totalDurationSeconds,
    })
    .from(workoutSessions)
    .where(
      and(
        eq(workoutSessions.id, sessionId),
        eq(workoutSessions.userId, userId),
      ),
    )
    .limit(1);
  const session = sessions[0];
  if (!session || session.status !== "completed") return [];
  const coaches = await activeCoachesOf(db, userId);
  if (coaches.length === 0) return [];

  const records = await db
    .select({
      exerciseId: personalRecords.exerciseId,
      exerciseName: exercises.name,
      recordType: personalRecords.recordType,
      value: personalRecords.value,
    })
    .from(personalRecords)
    .innerJoin(exerciseSets, eq(exerciseSets.id, personalRecords.setId))
    .innerJoin(
      sessionExercises,
      eq(sessionExercises.id, exerciseSets.sessionExerciseId),
    )
    .innerJoin(exercises, eq(exercises.id, personalRecords.exerciseId))
    .where(
      and(
        eq(personalRecords.userId, userId),
        eq(sessionExercises.sessionId, sessionId),
      ),
    );

  const occurredAt = session.completedAt ?? new Date();
  const pending: string[] = [];
  for (const coach of coaches) {
    if (coach.activatedAt && occurredAt < coach.activatedAt) continue;
    const base = {
      trainerId: coach.trainerId,
      clientId: userId,
      relationshipId: coach.relationshipId,
      entityType: "workout_session",
      entityId: sessionId,
      occurredAt,
    };
    const workout = await recordCoachEvent(db, {
      ...base,
      kind: "workout_completed",
      payload: {
        sessionId,
        workoutName: session.name,
        rating: session.rating,
        difficulty: session.difficulty,
        note: session.note,
        durationSeconds: session.durationSeconds,
      },
      dedupeKey: `workout_completed:${sessionId}`,
    });
    if (workout) pending.push(workout);
    if (records.length > 0) {
      const record = await recordCoachEvent(db, {
        ...base,
        kind: "record_hit",
        payload: {
          sessionId,
          workoutName: session.name,
          records: records.map((r) => ({
            exerciseId: r.exerciseId,
            exerciseName: r.exerciseName,
            recordType: r.recordType,
            value: Number(r.value),
          })),
        },
        dedupeKey: `record_hit:${sessionId}`,
      });
      if (record) pending.push(record);
    }
  }
  return pending;
}

/**
 * `recordWorkoutCompleted` then the pushes, for the two session handlers.
 * Never throws: the session is already saved.
 */
export async function safeRecordWorkoutCompleted(
  userId: string,
  sessionId: string,
): Promise<void> {
  try {
    await deliverCoachEvents(await recordWorkoutCompleted(userId, sessionId));
  } catch (err) {
    console.error("[coach-events] workout completed event failed", {
      userId,
      sessionId,
      error: err,
    });
  }
}

/**
 * A client accepted this coach (inside the accept transaction). Keyed by the
 * coaching cycle, so a replayed accept writes nothing new and a client who
 * rejoins later is announced again. `noPush` where the accept path already
 * pushes the coach itself.
 */
export async function recordClientAccepted(
  tx: DbOrTx,
  ref: { trainerId: string; clientId: string; relationshipId: string },
  options: { noPush?: boolean } = {},
  now: Date = new Date(),
): Promise<string | null> {
  const rows = await tx
    .select({ activatedAt: ptClientRelationships.activatedAt })
    .from(ptClientRelationships)
    .where(eq(ptClientRelationships.id, ref.relationshipId))
    .limit(1);
  const cycle = rows[0]?.activatedAt?.getTime() ?? now.getTime();
  return recordCoachEvent(
    tx,
    {
      ...ref,
      kind: "client_accepted",
      entityType: "relationship",
      entityId: ref.relationshipId,
      payload: {},
      dedupeKey: `client_accepted:${ref.relationshipId}:c${cycle}`,
      noPush: options.noPush,
    },
    now,
  );
}

/**
 * A client left this coach (PER-201, "Client joined or left"), inside the
 * end-coaching transaction. Keyed by the coaching cycle, like the accept.
 * `noPush`: the leave path already pushes the coach (`notifyRelationshipEnded`);
 * the coach's channel still decides the email.
 */
export async function recordClientLeft(
  tx: DbOrTx,
  ref: { trainerId: string; clientId: string; relationshipId: string },
  now: Date = new Date(),
): Promise<string | null> {
  const rows = await tx
    .select({ activatedAt: ptClientRelationships.activatedAt })
    .from(ptClientRelationships)
    .where(eq(ptClientRelationships.id, ref.relationshipId))
    .limit(1);
  const cycle = rows[0]?.activatedAt?.getTime() ?? now.getTime();
  return recordCoachEvent(
    tx,
    {
      ...ref,
      kind: "client_left",
      entityType: "relationship",
      entityId: ref.relationshipId,
      payload: {},
      dedupeKey: `client_left:${ref.relationshipId}:c${cycle}`,
      noPush: true,
    },
    now,
  );
}

/**
 * Someone couldn't join because the coach's plan is full (PER-201, "Seat
 * limit reached"). At most one event a UTC day. `noPush`: the reject path
 * already pushes the coach (`notifyTrainerClientLimitReached`). Best-effort,
 * after the reject has committed; never throws.
 */
export async function safeRecordSeatLimitReached(
  trainerId: string,
  now: Date = new Date(),
): Promise<void> {
  try {
    const id = await recordCoachEvent(
      getDb(),
      {
        trainerId,
        clientId: null,
        relationshipId: null,
        kind: "seat_limit_reached",
        payload: {},
        dedupeKey: `seat_limit_reached:${now.toISOString().slice(0, 10)}`,
        noPush: true,
      },
      now,
    );
    if (id) await deliverCoachEvents([id]);
  } catch (err) {
    console.error("[coach-events] seat limit event failed", {
      trainerId,
      error: err,
    });
  }
}

/**
 * A client finished a set of progress photos (PER-201, "Progress photos
 * added"): one event per active coach who may see their photos. Keyed by the
 * set, so a repeated complete writes nothing new. Best-effort, after the set
 * is ready; never throws.
 */
export async function safeRecordPhotosAdded(
  clientId: string,
  setId: string,
  photoCount: number,
  now: Date = new Date(),
): Promise<void> {
  try {
    const db = getDb();
    const coaches = await activeCoachesOf(db, clientId);
    if (coaches.length === 0) return;
    const sharing = await coachesSharingPhotos(db, clientId);
    const ids: string[] = [];
    for (const coach of coaches) {
      if (!sharing.has(coach.trainerId)) continue;
      const id = await recordCoachEvent(
        db,
        {
          trainerId: coach.trainerId,
          clientId,
          relationshipId: coach.relationshipId,
          kind: "progress_photos_added",
          entityType: "progress_photo_set",
          entityId: setId,
          payload: { setId, photoCount },
          dedupeKey: `progress_photos_added:${setId}`,
        },
        now,
      );
      if (id) ids.push(id);
    }
    await deliverCoachEvents(ids);
  } catch (err) {
    console.error("[coach-events] photos added event failed", {
      clientId,
      setId,
      error: err,
    });
  }
}

/**
 * A habit streak broke in the nightly sweep (PER-201, "Habit streak
 * broken"): one event per active coach. `streak` is the length it reached.
 * Keyed by the streak and the period it broke on. The sweep runs outside the
 * coach scheduler, so delivery is left to its pending sweep. Never throws.
 */
export async function safeRecordHabitStreakBroken(
  clientId: string,
  ref: { streakId: string; streak: number; brokeOn: string },
  now: Date = new Date(),
): Promise<void> {
  try {
    const db = getDb();
    for (const coach of await activeCoachesOf(db, clientId)) {
      await recordCoachEvent(
        db,
        {
          trainerId: coach.trainerId,
          clientId,
          relationshipId: coach.relationshipId,
          kind: "habit_streak_broken",
          entityType: "user_streak",
          entityId: ref.streakId,
          payload: { streakId: ref.streakId, streak: ref.streak },
          dedupeKey: `habit_streak_broken:${ref.streakId}:${ref.brokeOn}`,
        },
        now,
      );
    }
  } catch (err) {
    console.error("[coach-events] habit streak event failed", {
      clientId,
      streakId: ref.streakId,
      error: err,
    });
  }
}
