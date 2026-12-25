import { and, asc, desc, eq, exists, gt, inArray, lte, sql } from "drizzle-orm";
import {
  exercises,
  exerciseSets,
  sessionExercises,
  workoutRevisions,
  workoutSessions,
  workouts,
  type PlannedExercise,
} from "@persistence/db";
import type { Language } from "@persistence/i18n";
import {
  exerciseName,
  withTranslations,
} from "../repositories/exerciseRepository";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import { WorkoutRepository } from "../repositories/workoutRepository";
import { cloneSetTargets, hasSetTargets } from "../workouts/shared/setTargets";

/** A client's finished workout as their coach reads it (PER-262, C13h). */

export interface PlannedSet {
  reps: number | null;
  repsMax: number | null;
  durationSeconds: number | null;
}
export interface FinishedSet {
  setNumber: number;
  reps: number | null;
  weightKg: number | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
  rpe: number | null;
  isPersonalRecord: boolean;
  belowPlan: boolean;
}
export interface FinishedExercise {
  exerciseId: string;
  name: string;
  supersetGroup: number | null;
  insteadOf: { exerciseId: string; name: string } | null;
  notes: string | null;
  planned: PlannedSet[] | null;
  sets: FinishedSet[];
}
export interface FinishedWorkout {
  sessionId: string;
  workoutId: string | null;
  name: string | null;
  startedAt: string | null;
  completedAt: string | null;
  loggedBy: "client" | "coach";
  durationSeconds: number | null;
  setsDone: number;
  volumeKg: number;
  effort: number | null;
  notes: string | null;
  exercises: FinishedExercise[];
}

/** How long a phone may have been offline with a plan the coach has changed. */
const STALE_PLAN_MS = 14 * 86_400_000;

/**
 * The plan a finished workout was done from. That is the one it had when the
 * client started, unless they did exercises that aren't in it and a plan from
 * shortly before has them all: their phone hadn't seen the change yet.
 */
export async function planDone(
  db: DbOrTx,
  session: { id: string; workoutId: string | null; startedAt: Date | null },
): Promise<PlannedExercise[] | null> {
  const { workoutId, startedAt } = session;
  const plan = await planAt(db, workoutId, startedAt);
  if (!plan || !workoutId || !startedAt) return plan;
  const rows = await db
    .select({
      exerciseId: sessionExercises.exerciseId,
      originalExerciseId: sessionExercises.originalExerciseId,
      isSubstituted: sessionExercises.isSubstituted,
    })
    .from(sessionExercises)
    .where(eq(sessionExercises.sessionId, session.id));
  const done = rows.map(plannedIdOf);
  const hasAll = (p: readonly PlannedExercise[]) =>
    done.every((id) => p.some((e) => e.exerciseId === id));
  if (hasAll(plan)) return plan;
  const earlier = await db
    .select({ exercises: workoutRevisions.exercises })
    .from(workoutRevisions)
    .where(
      and(
        eq(workoutRevisions.workoutId, workoutId),
        lte(workoutRevisions.replacedAt, startedAt),
        gt(
          workoutRevisions.replacedAt,
          new Date(startedAt.getTime() - STALE_PLAN_MS),
        ),
      ),
    )
    .orderBy(desc(workoutRevisions.replacedAt));
  return earlier.find((r) => hasAll(r.exercises))?.exercises ?? plan;
}

/** The exercise in the plan: the one replaced, when the client swapped it. */
const plannedIdOf = (e: {
  exerciseId: string;
  originalExerciseId: string | null;
  isSubstituted: boolean | null;
}): string =>
  e.isSubstituted && e.originalExerciseId ? e.originalExerciseId : e.exerciseId;

/**
 * The exercises a workout had at `at`: what the first change after it
 * replaced, else what it has now. Null when the workout is gone.
 */
export async function planAt(
  db: DbOrTx,
  workoutId: string | null,
  at: Date | null,
): Promise<PlannedExercise[] | null> {
  if (!workoutId) return null;
  const [kept] = at
    ? await db
        .select({ exercises: workoutRevisions.exercises })
        .from(workoutRevisions)
        .where(
          and(
            eq(workoutRevisions.workoutId, workoutId),
            gt(workoutRevisions.replacedAt, at),
          ),
        )
        .orderBy(asc(workoutRevisions.replacedAt))
        .limit(1)
    : [];
  if (kept) return kept.exercises;
  const plans = await new WorkoutRepository().readPlans(db, [workoutId], "en");
  const now = plans.get(workoutId);
  return (
    now?.exercises.map((e) => ({ ...e, setTargets: e.setTargets ?? null })) ??
    null
  );
}

/** Each planned set. A workout with no number of sets has one. */
export function plannedSets(e: PlannedExercise): PlannedSet[] {
  const { targetDurationSeconds: durationSeconds } = e;
  if (hasSetTargets(e.setTargets))
    return cloneSetTargets(e.setTargets).map((s) => ({
      reps: s.reps,
      repsMax: s.repsMax ?? null,
      durationSeconds,
    }));
  const set: PlannedSet =
    durationSeconds !== null
      ? { reps: null, repsMax: null, durationSeconds }
      : {
          reps: e.targetRepsMin,
          repsMax: e.targetRepsMax > e.targetRepsMin ? e.targetRepsMax : null,
          durationSeconds: null,
        };
  return Array.from({ length: Math.max(1, e.targetSets ?? 1) }, () => ({
    ...set,
  }));
}

/** Fewer reps, or less time, than planned for that set. */
export function isBelowPlan(
  done: Pick<FinishedSet, "reps" | "durationSeconds">,
  plan: PlannedSet | undefined,
): boolean {
  if (!plan) return false;
  if (plan.reps !== null) return done.reps !== null && done.reps < plan.reps;
  return (
    plan.durationSeconds !== null &&
    done.durationSeconds !== null &&
    done.durationSeconds < plan.durationSeconds
  );
}

const number = (v: string | null): number | null =>
  v === null ? null : Number(v);

/**
 * One finished workout of `clientId`'s, or null. The caller has already
 * checked that the coach may read this client's workouts.
 */
export async function readFinishedWorkout(
  db: DbOrTx,
  clientId: string,
  sessionId: string,
  language: Language,
): Promise<FinishedWorkout | null> {
  const [session] = await db
    .select({
      id: workoutSessions.id,
      workoutId: workoutSessions.workoutId,
      name: workoutSessions.name,
      workoutName: workouts.name,
      startedAt: workoutSessions.startedAt,
      completedAt: workoutSessions.completedAt,
      loggedByUserId: workoutSessions.loggedByUserId,
      durationSeconds: workoutSessions.totalDurationSeconds,
      overallRpe: workoutSessions.overallRpe,
      difficultyRanking: workoutSessions.difficultyRanking,
      userNotes: workoutSessions.userNotes,
    })
    .from(workoutSessions)
    .leftJoin(workouts, eq(workouts.id, workoutSessions.workoutId))
    .where(
      and(
        eq(workoutSessions.id, sessionId),
        eq(workoutSessions.userId, clientId),
        eq(workoutSessions.status, "completed"),
      ),
    )
    .limit(1);
  if (!session) return null;

  const [done, sets, plan] = await Promise.all([
    db
      .select()
      .from(sessionExercises)
      .where(eq(sessionExercises.sessionId, session.id))
      .orderBy(asc(sessionExercises.sortOrder)),
    db
      .select({ set: exerciseSets })
      .from(exerciseSets)
      .innerJoin(
        sessionExercises,
        eq(sessionExercises.id, exerciseSets.sessionExerciseId),
      )
      .where(
        and(
          eq(sessionExercises.sessionId, session.id),
          eq(exerciseSets.isCompleted, true),
        ),
      )
      .orderBy(asc(exerciseSets.setNumber)),
    planDone(db, session),
  ]);
  const names = await exerciseNames(
    db,
    [
      ...done.flatMap((e) => [e.exerciseId, e.originalExerciseId]),
      ...(plan ?? []).map((e) => e.exerciseId),
    ],
    language,
  );

  // An exercise the client swapped still has the plan of the one it replaced.
  const left = [...(plan ?? [])];
  const rows: { order: number; exercise: FinishedExercise }[] = done.map(
    (e) => {
      const plannedId = plannedIdOf(e);
      const at = left.findIndex((p) => p.exerciseId === plannedId);
      const target = at < 0 ? null : left.splice(at, 1)[0]!;
      const planned = target ? plannedSets(target) : null;
      return {
        order: e.sortOrder,
        exercise: {
          exerciseId: e.exerciseId,
          name: names.get(e.exerciseId) ?? "",
          supersetGroup: e.supersetGroup,
          insteadOf:
            plannedId !== e.exerciseId
              ? { exerciseId: plannedId, name: names.get(plannedId) ?? "" }
              : null,
          notes: e.notes,
          planned,
          sets: sets
            .filter(({ set }) => set.sessionExerciseId === e.id)
            .map(({ set }, i) => {
              const values = {
                setNumber: set.setNumber,
                reps: set.reps,
                weightKg: number(set.weightKg),
                durationSeconds: set.durationSeconds,
                distanceMeters: number(set.distanceMeters),
                rpe: set.rpe,
                isPersonalRecord: set.isPersonalRecord === true,
              };
              return {
                ...values,
                belowPlan: isBelowPlan(values, planned?.[i]),
              };
            }),
        },
      };
    },
  );
  for (const e of left)
    rows.push({
      order: e.sortOrder,
      exercise: {
        exerciseId: e.exerciseId,
        name: names.get(e.exerciseId) ?? "",
        supersetGroup: e.supersetGroup,
        insteadOf: null,
        notes: null,
        planned: plannedSets(e),
        sets: [],
      },
    });
  rows.sort((a, b) => a.order - b.order);

  const all = rows.flatMap((r) => r.exercise.sets);
  return {
    sessionId: session.id,
    workoutId: session.workoutId,
    name: session.name ?? session.workoutName,
    startedAt: session.startedAt?.toISOString() ?? null,
    completedAt: session.completedAt?.toISOString() ?? null,
    loggedBy:
      session.loggedByUserId && session.loggedByUserId !== clientId
        ? "coach"
        : "client",
    durationSeconds: session.durationSeconds,
    setsDone: all.length,
    volumeKg: Number(
      all
        .reduce((sum, s) => sum + (s.weightKg ?? 0) * (s.reps ?? 0), 0)
        .toFixed(2),
    ),
    effort: session.overallRpe ?? session.difficultyRanking,
    notes: session.userNotes,
    exercises: rows.map((r) => r.exercise),
  };
}

export async function exerciseNames(
  db: DbOrTx,
  ids: (string | null)[],
  language: Language,
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id) => id !== null))];
  if (unique.length === 0) return new Map();
  const rows = await withTranslations(
    db
      .select({ id: exercises.id, name: exerciseName(language) })
      .from(exercises)
      .$dynamic(),
    language,
  ).where(inArray(exercises.id, unique));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/**
 * Every exercise the client has done, at least one set in a finished workout:
 * "Sam did this before" (C13c). The caller has checked that the coach may see
 * their workouts.
 */
export async function doneExerciseIds(
  db: DbOrTx,
  clientId: string,
): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: sessionExercises.exerciseId })
    .from(workoutSessions)
    .innerJoin(
      sessionExercises,
      eq(sessionExercises.sessionId, workoutSessions.id),
    )
    .where(
      and(
        eq(workoutSessions.userId, clientId),
        eq(workoutSessions.status, "completed"),
        exists(
          db
            .select({ id: exerciseSets.id })
            .from(exerciseSets)
            .where(
              and(
                eq(exerciseSets.sessionExerciseId, sessionExercises.id),
                eq(exerciseSets.isCompleted, true),
              ),
            ),
        ),
      ),
    );
  return rows.map((r) => r.id);
}

/** The client's latest finished workout for each of `workoutIds`' groups. */
export async function lastFinished(
  db: DbOrTx,
  clientId: string,
  workoutIds: string[],
): Promise<
  {
    sessionId: string;
    workoutId: string;
    startedAt: Date | null;
    completedAt: Date;
  }[]
> {
  if (workoutIds.length === 0) return [];
  const finished = sql<string>`coalesce(${workoutSessions.completedAt}, ${workoutSessions.createdAt})`;
  const rows = await db
    .selectDistinctOn([workoutSessions.workoutId], {
      sessionId: workoutSessions.id,
      workoutId: workoutSessions.workoutId,
      startedAt: workoutSessions.startedAt,
      completedAt: workoutSessions.completedAt,
      createdAt: workoutSessions.createdAt,
    })
    .from(workoutSessions)
    .where(
      and(
        eq(workoutSessions.userId, clientId),
        eq(workoutSessions.status, "completed"),
        inArray(workoutSessions.workoutId, workoutIds),
      ),
    )
    .orderBy(
      workoutSessions.workoutId,
      desc(finished),
      desc(workoutSessions.id),
    );
  return rows
    .flatMap(({ createdAt, ...r }) => {
      const completedAt = r.completedAt ?? createdAt;
      return r.workoutId && completedAt
        ? [{ ...r, workoutId: r.workoutId, completedAt }]
        : [];
    })
    .sort((a, b) => b.completedAt.getTime() - a.completedAt.getTime());
}
