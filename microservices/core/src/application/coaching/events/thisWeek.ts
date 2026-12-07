import {
  and,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  coachFormRequests,
  coachFormResponses,
  personalRecords,
  profiles,
  programAssignments,
  ptClientRelationships,
  workoutPrograms,
  workoutSessions,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { todayAdherence } from "../../adherence/coachAdherence";
import { sharesArea } from "../../relationships/sharingAreas";
import {
  addDays,
  type AreaOnTrack,
  type PracticeAdherence,
} from "../../adherence/computeAdherence";
import {
  coachHabitsOnTrack,
  type HabitOnTrack,
} from "../../adherence/habitsOnTrack";
import {
  PROGRAMME_ENDING_DAYS,
  SEQUENCE_ENDING_REMAINING,
} from "../scheduler/jobs/coachChecks";

/**
 * PER-223 (canvas K1a): the "This week" panel under Schedule on the coach's
 * web Today — check-ins reviewed, sessions clients logged, clients on track
 * and programmes ending.
 *
 * "This week" is the rolling last 7 days, like every other coach number
 * (design B: never a Monday-to-Sunday week). Every count covers only the
 * caller's own ACTIVE, non-AI clients (the same rule as `resolveCoachScope`
 * and the adherence roster), and every query filters by `trainer_id =
 * caller`; a co-coach's forms, programmes or clients never count.
 *
 *  - `checkIns`: answers to this coach's forms submitted in the window on the
 *    client's current relationship, and how many of them the coach has
 *    reviewed. Exit forms and cancelled requests are left out (as on the
 *    roster's check-in line).
 *  - `sessionsLogged`: completed workouts the clients logged in the window,
 *    since they started with this coach. Every logged workout counts, not
 *    just this coach's (as in training adherence).
 *  - `onTrack`: per area, never blended, and only against targets the coach
 *    set: Training from the sessions-per-week target (`trainingOnTrack`);
 *    Calories, Water, Gym, Steps and Sleep from the habits the coach set up
 *    (`habitsOnTrack.ts`). A client with no coach-set target for an area, or
 *    with the area switched off, is left out of it.
 *  - `programmesEnding`: live programmes this coach assigned that the
 *    programme-ending check would raise now: a dated one ending in the next
 *    7 days, or a finite sequence with two or fewer workouts left.
 */

const DAY_MS = 86_400_000;
export const THIS_WEEK_DAYS = 7;

/** Clients on track per area; an area no client counts in is absent. */
export type ClientsOnTrack = { training?: AreaOnTrack } & HabitOnTrack;

export interface ThisWeek {
  checkIns: { reviewed: number; total: number };
  sessionsLogged: number;
  onTrack: ClientsOnTrack;
  programmesEnding: number;
}

/** The caller's active, non-AI relationships with a live client account. */
const activeClientOf = (trainerId: string) =>
  and(
    eq(ptClientRelationships.trainerId, trainerId),
    eq(ptClientRelationships.status, "active"),
    eq(ptClientRelationships.isAiTrainer, false),
    isNull(profiles.deletedAt),
  );

export async function checkInsThisWeek(
  trainerId: string,
  now: Date,
): Promise<ThisWeek["checkIns"]> {
  const since = new Date(now.getTime() - THIS_WEEK_DAYS * DAY_MS);
  const rows = await getDb()
    .select({
      total: sql<number>`count(*)::int`,
      reviewed: sql<number>`count(${coachFormResponses.reviewedAt})::int`,
    })
    .from(coachFormResponses)
    .innerJoin(
      coachFormRequests,
      eq(coachFormRequests.id, coachFormResponses.requestId),
    )
    .innerJoin(
      ptClientRelationships,
      eq(ptClientRelationships.id, coachFormRequests.relationshipId),
    )
    .innerJoin(profiles, eq(profiles.id, ptClientRelationships.clientId))
    .where(
      and(
        eq(coachFormRequests.trainerId, trainerId),
        activeClientOf(trainerId),
        ne(coachFormRequests.trigger, "on_end"),
        ne(coachFormRequests.status, "cancelled"),
        gte(coachFormResponses.submittedAt, since),
        lte(coachFormResponses.submittedAt, now),
      ),
    );
  // An aggregate without GROUP BY always returns one row.
  const row = rows[0]!;
  return { reviewed: Number(row.reviewed), total: Number(row.total) };
}

export async function sessionsLoggedThisWeek(
  trainerId: string,
  now: Date,
): Promise<number> {
  const since = new Date(now.getTime() - THIS_WEEK_DAYS * DAY_MS);
  const rows = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(workoutSessions)
    .innerJoin(
      ptClientRelationships,
      eq(ptClientRelationships.clientId, workoutSessions.userId),
    )
    .innerJoin(profiles, eq(profiles.id, ptClientRelationships.clientId))
    .where(
      and(
        activeClientOf(trainerId),
        // PER-212: only clients sharing Workouts and records.
        sharesArea(ptClientRelationships.id, "workouts"),
        eq(workoutSessions.status, "completed"),
        gte(workoutSessions.completedAt, since),
        lte(workoutSessions.completedAt, now),
        or(
          isNull(ptClientRelationships.activatedAt),
          gte(workoutSessions.completedAt, ptClientRelationships.activatedAt),
        ),
      ),
    );
  return Number(rows[0]!.n);
}

export async function programmesEndingThisWeek(
  trainerId: string,
  now: Date,
): Promise<number> {
  // The same day and rules as the daily programme-ending check.
  const today = now.toISOString().slice(0, 10);
  const remaining = sql<number>`(select count(*)::int from workout_assignments wa_left where wa_left.program_assignment_id = ${programAssignments.id} and wa_left.status in ('assigned', 'started'))`;
  const rows = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(programAssignments)
    .innerJoin(
      workoutPrograms,
      eq(workoutPrograms.id, programAssignments.programId),
    )
    .innerJoin(
      ptClientRelationships,
      and(
        eq(ptClientRelationships.trainerId, programAssignments.assignedBy),
        eq(ptClientRelationships.clientId, programAssignments.clientId),
      ),
    )
    .innerJoin(profiles, eq(profiles.id, ptClientRelationships.clientId))
    .where(
      and(
        eq(programAssignments.assignedBy, trainerId),
        activeClientOf(trainerId),
        inArray(programAssignments.status, ["assigned", "started"]),
        or(
          and(
            isNotNull(programAssignments.endDate),
            gte(programAssignments.endDate, today),
            lte(
              programAssignments.endDate,
              addDays(today, PROGRAMME_ENDING_DAYS),
            ),
          ),
          and(
            eq(programAssignments.scheduleMode, "sequence"),
            isNotNull(workoutPrograms.durationWeeks),
            sql`${remaining} between 1 and ${SEQUENCE_ENDING_REMAINING}`,
          ),
        ),
      ),
    );
  return Number(rows[0]!.n);
}

/**
 * PER-200 (K1a "Client PRs this week", the gold strip cell): the personal
 * records the caller's active clients currently hold that were set in the
 * last 7 days.
 *
 * `personal_records` keeps one row per client, exercise and record type: a
 * record that is beaten is replaced by the new one, so a superseded record
 * is never counted. Only clients sharing Workouts and records with this
 * coach count (PER-212, `sharesArea`), and only records set since the
 * client started with this coach, as for `sessionsLogged`.
 */
export async function clientPrsThisWeek(
  trainerId: string,
  now: Date,
): Promise<number> {
  const since = new Date(now.getTime() - THIS_WEEK_DAYS * DAY_MS);
  const rows = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(personalRecords)
    .innerJoin(
      ptClientRelationships,
      eq(ptClientRelationships.clientId, personalRecords.userId),
    )
    .innerJoin(profiles, eq(profiles.id, ptClientRelationships.clientId))
    .where(
      and(
        activeClientOf(trainerId),
        sharesArea(ptClientRelationships.id, "workouts"),
        gte(personalRecords.achievedAt, since),
        lte(personalRecords.achievedAt, now),
        or(
          isNull(ptClientRelationships.activatedAt),
          gte(personalRecords.achievedAt, ptClientRelationships.activatedAt),
        ),
      ),
    );
  return Number(rows[0]!.n);
}

/**
 * The strip's PRs cell, or undefined when the count can't be read: Today
 * still loads, and the web leaves the cell out.
 */
export async function safeClientPrsThisWeek(
  trainerId: string,
  now: Date = new Date(),
): Promise<number | undefined> {
  try {
    return await clientPrsThisWeek(trainerId, now);
  } catch (err) {
    console.error("[coach-today] Client PRs this week failed", {
      trainerId,
      err,
    });
    return undefined;
  }
}

/** The panel's own reads, or null when any of them fails. */
async function weekCounts(
  trainerId: string,
  now: Date,
): Promise<(Omit<ThisWeek, "onTrack"> & { habits: HabitOnTrack }) | null> {
  try {
    const [checkIns, sessionsLogged, programmesEnding, habits] =
      await Promise.all([
        checkInsThisWeek(trainerId, now),
        sessionsLoggedThisWeek(trainerId, now),
        programmesEndingThisWeek(trainerId, now),
        coachHabitsOnTrack(trainerId, now),
      ]);
    return { checkIns, sessionsLogged, programmesEnding, habits };
  } catch (err) {
    console.error("[coach-today] This week counts failed", {
      trainerId,
      err,
    });
    return null;
  }
}

/**
 * `/trainers/me/today`'s strip and This week panel together, so the
 * adherence reports are built once per request.
 *
 * The panel is extra: if its counts can't be read, `thisWeek` is left out
 * (the web then hides the panel) and Today still loads with its queue,
 * schedule and strip. The strip fails exactly as it did before PER-223.
 */
export async function todayStripAndWeek(
  trainerId: string,
  now: Date = new Date(),
): Promise<{ strip: PracticeAdherence; thisWeek?: ThisWeek }> {
  const [adherence, counts] = await Promise.all([
    todayAdherence(trainerId, now),
    weekCounts(trainerId, now),
  ]);
  if (!counts) return { strip: adherence.strip };
  return {
    strip: adherence.strip,
    thisWeek: {
      checkIns: counts.checkIns,
      sessionsLogged: counts.sessionsLogged,
      onTrack: adherence.training
        ? { training: adherence.training, ...counts.habits }
        : counts.habits,
      programmesEnding: counts.programmesEnding,
    },
  };
}
