import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  or,
  sql,
} from "drizzle-orm";
import {
  exerciseSets,
  exercises,
  sessionExercises,
  workoutSessions,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import {
  estimateOneRepMax,
  ExercisePerformanceRepository,
  isWeightedSet,
  setEstimate,
  setVolume,
  type ExercisePerformanceSummary,
} from "./exercisePerformanceRepository";

export type ExerciseHistorySet = {
  id: string;
  weightKg: number | null;
  reps: number | null;
  /** Null when the set doesn't count towards a 1RM (as performance-summary). */
  estimatedOneRepMaxKg: number | null;
  volumeKg: number | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
};

export type ExerciseHistoryWorkout = {
  id: string;
  name: string | null;
  startedAt: string;
  sets: ExerciseHistorySet[];
};

/** One workout on the chart. */
export type ExerciseHistoryPoint = {
  sessionId: string;
  startedAt: string;
  /** Heaviest set. */
  weightKg: number | null;
  /** Most reps in a set. */
  reps: number | null;
  /** Best estimated 1RM. */
  estimatedOneRepMaxKg: number | null;
  /** Every set's weight × reps, added up. */
  volumeKg: number | null;
  /** The longest in one set: what counts for a jump. */
  bestDistanceMeters: number | null;
  /** Added up over the workout. */
  distanceMeters: number | null;
  durationSeconds: number | null;
};

export type ExerciseHistoryOverview = {
  workouts: number;
  longestDistanceMeters: number | null;
  longestDurationSeconds: number | null;
  /** The same figures the exercise page shows. */
  performance: ExercisePerformanceSummary | null;
  /** The last 12 months, oldest first. */
  points: ExerciseHistoryPoint[];
};

/** The last workout of a page: the next page starts after it. */
export type ExerciseHistoryCursor = { startedAt: Date; id: string };

/** The app's longest range is 365 days, plus a day for time zones. */
export const HISTORY_CHART_DAYS = 366;

const num = (value: unknown): number | null => {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** A completed set with something logged in it. */
const isLoggedSet = and(
  eq(exerciseSets.isCompleted, true),
  or(
    gt(exerciseSets.reps, 0),
    gt(exerciseSets.durationSeconds, 0),
    gt(exerciseSets.distanceMeters, "0"),
  ),
)!;

/** One owner's finished workouts. */
const finishedBy = (userId: string) =>
  and(
    eq(workoutSessions.userId, userId),
    eq(workoutSessions.status, "completed"),
    isNotNull(workoutSessions.startedAt),
  )!;

/**
 * One exercise across the signed-in user's finished workouts. Every query
 * filters by the workout's owner. A page is two queries however long it is:
 * its workouts, then all their sets.
 */
export class ExerciseHistoryRepository {
  /** Newest first. `next` is null on the last page. */
  async getWorkouts(
    userId: string,
    exerciseId: string,
    page: { limit: number; after?: ExerciseHistoryCursor },
  ): Promise<{
    workouts: ExerciseHistoryWorkout[];
    next: ExerciseHistoryCursor | null;
  }> {
    const db = getDb();
    // A cursor is a JavaScript date, so workouts are ordered to its precision.
    const startedMs = sql`date_trunc('milliseconds', ${workoutSessions.startedAt})`;
    const found = await db
      .select({
        id: workoutSessions.id,
        name: workoutSessions.name,
        startedAt: workoutSessions.startedAt,
      })
      .from(workoutSessions)
      .where(
        and(
          finishedBy(userId),
          exists(
            db
              .select({ one: sql`1` })
              .from(sessionExercises)
              .innerJoin(
                exerciseSets,
                eq(exerciseSets.sessionExerciseId, sessionExercises.id),
              )
              .where(
                and(
                  eq(sessionExercises.sessionId, workoutSessions.id),
                  eq(sessionExercises.exerciseId, exerciseId),
                  isLoggedSet,
                ),
              ),
          ),
          // The ISO string, not the Date: a raw Date in a template reaches
          // postgres-js unserialised and throws.
          page.after
            ? sql`(${startedMs}, ${workoutSessions.id}) < (${page.after.startedAt.toISOString()}::timestamptz, ${page.after.id}::uuid)`
            : undefined,
        ),
      )
      .orderBy(desc(startedMs), desc(workoutSessions.id))
      .limit(page.limit + 1);

    const shown = found.slice(0, page.limit);
    if (shown.length === 0) return { workouts: [], next: null };

    const sets = await db
      .select({
        sessionId: sessionExercises.sessionId,
        id: exerciseSets.id,
        weightKg: exerciseSets.weightKg,
        reps: exerciseSets.reps,
        durationSeconds: exerciseSets.durationSeconds,
        distanceMeters: exerciseSets.distanceMeters,
        isWeighted: sql<boolean>`coalesce(${isWeightedSet}, false)`,
      })
      .from(exerciseSets)
      .innerJoin(
        sessionExercises,
        eq(sessionExercises.id, exerciseSets.sessionExerciseId),
      )
      .innerJoin(
        workoutSessions,
        eq(workoutSessions.id, sessionExercises.sessionId),
      )
      .innerJoin(exercises, eq(exercises.id, sessionExercises.exerciseId))
      .where(
        and(
          finishedBy(userId),
          inArray(
            workoutSessions.id,
            shown.map((w) => w.id),
          ),
          eq(sessionExercises.exerciseId, exerciseId),
          isLoggedSet,
        ),
      )
      .orderBy(
        asc(sessionExercises.sortOrder),
        asc(sessionExercises.id),
        asc(exerciseSets.setNumber),
      );

    const bySession = new Map<string, ExerciseHistorySet[]>();
    for (const { sessionId, isWeighted, ...set } of sets) {
      const weightKg = num(set.weightKg);
      const list = bySession.get(sessionId) ?? [];
      const lift =
        isWeighted && weightKg != null && set.reps != null
          ? { weightKg, reps: set.reps }
          : null;
      list.push({
        id: set.id,
        weightKg,
        reps: set.reps,
        estimatedOneRepMaxKg: lift
          ? estimateOneRepMax(lift.weightKg, lift.reps)
          : null,
        volumeKg: lift ? lift.weightKg * lift.reps : null,
        durationSeconds: set.durationSeconds,
        distanceMeters: num(set.distanceMeters),
      });
      bySession.set(sessionId, list);
    }

    const last = shown[shown.length - 1]!;
    return {
      workouts: shown.map((w) => ({
        id: w.id,
        name: w.name,
        startedAt: w.startedAt!.toISOString(),
        sets: bySession.get(w.id) ?? [],
      })),
      next:
        found.length > page.limit
          ? { startedAt: last.startedAt!, id: last.id }
          : null,
    };
  }

  /** What stands above the list: the facts, and the chart's 12 months. */
  async getOverview(
    userId: string,
    exerciseId: string,
    now: Date = new Date(),
  ): Promise<ExerciseHistoryOverview> {
    const from = new Date(now.getTime() - HISTORY_CHART_DAYS * 86_400_000);
    const inHistory = and(
      finishedBy(userId),
      eq(sessionExercises.exerciseId, exerciseId),
      isLoggedSet,
    );
    const [totals, points, performance] = await Promise.all([
      getDb()
        .select({
          workouts: sql<string>`count(distinct ${workoutSessions.id})`,
          distance: sql<string | null>`max(${exerciseSets.distanceMeters})`,
          duration: sql<number | null>`max(${exerciseSets.durationSeconds})`,
        })
        .from(exerciseSets)
        .innerJoin(
          sessionExercises,
          eq(sessionExercises.id, exerciseSets.sessionExerciseId),
        )
        .innerJoin(
          workoutSessions,
          eq(workoutSessions.id, sessionExercises.sessionId),
        )
        .where(inHistory),
      getDb()
        .select({
          sessionId: workoutSessions.id,
          startedAt: workoutSessions.startedAt,
          weightKg: sql<
            string | null
          >`max(${exerciseSets.weightKg}) filter (where ${isWeightedSet})`,
          reps: sql<number | null>`max(${exerciseSets.reps})`,
          estimate: sql<
            string | null
          >`max(${setEstimate}) filter (where ${isWeightedSet} and ${exerciseSets.reps} between 1 and 10)`,
          volume: sql<
            string | null
          >`sum(${setVolume}) filter (where ${isWeightedSet})`,
          bestDistance: sql<string | null>`max(${exerciseSets.distanceMeters})`,
          distance: sql<string | null>`sum(${exerciseSets.distanceMeters})`,
          duration: sql<string | null>`sum(${exerciseSets.durationSeconds})`,
        })
        .from(exerciseSets)
        .innerJoin(
          sessionExercises,
          eq(sessionExercises.id, exerciseSets.sessionExerciseId),
        )
        .innerJoin(
          workoutSessions,
          eq(workoutSessions.id, sessionExercises.sessionId),
        )
        .innerJoin(exercises, eq(exercises.id, sessionExercises.exerciseId))
        .where(and(inHistory, gte(workoutSessions.startedAt, from)))
        .groupBy(workoutSessions.id, workoutSessions.startedAt)
        .orderBy(asc(workoutSessions.startedAt), asc(workoutSessions.id)),
      new ExercisePerformanceRepository().getSummary(userId, exerciseId),
    ]);

    return {
      workouts: num(totals[0]?.workouts) ?? 0,
      longestDistanceMeters: num(totals[0]?.distance) || null,
      longestDurationSeconds: num(totals[0]?.duration) || null,
      performance,
      points: points.map((p) => ({
        sessionId: p.sessionId,
        startedAt: p.startedAt!.toISOString(),
        weightKg: num(p.weightKg),
        reps: num(p.reps) || null,
        estimatedOneRepMaxKg: num(p.estimate),
        volumeKg: num(p.volume),
        bestDistanceMeters: num(p.bestDistance) || null,
        distanceMeters: num(p.distance) || null,
        durationSeconds: num(p.duration) || null,
      })),
    };
  }
}
