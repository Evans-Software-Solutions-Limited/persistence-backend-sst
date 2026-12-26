import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  sql,
} from "drizzle-orm";
import {
  coachSessionAttendees,
  coachSessions,
  goalTypes,
  habitCompletions,
  habitConfigs,
  programAssignments,
  trainerActionsAudit,
  trainerClientNotes,
  userGoals,
  workoutAssignments,
  workoutPrograms,
  workouts,
  workoutSessions,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { BOOKED_STATUSES } from "../sessions/sessionRepository";
import { workoutChangeOf } from "./clientSectionsModels";
import type {
  BriefRow,
  CoachChangeRow,
  HabitCompletionRow,
  HabitConfigRow,
  PrivateNoteRow,
  ProgrammeSlot,
  SessionNoteRow,
} from "./clientSectionsModels";

/**
 * PER-159: the reads behind the coach's client Overview and Training
 * sections that no endpoint served yet. Every method takes the client's id
 * (which the handler's coach-scope check allowed) and filters every query by
 * it; coach-owned rows also filter by the caller's `trainerId`, so one coach
 * never sees another coach's changes.
 */

/** Training changes read from the coach's audit trail. */
const AUDITED_CHANGES = [
  "workout_assigned",
  "workout_swapped",
  "workout_unassigned",
] as const;

/** At most this many audit rows and programme rows are read per request. */
export const COACH_CHANGES_READ_CAP = 50;

const workoutIdOf = (payload: Record<string, unknown>, key: string) => {
  const v = payload[key];
  return typeof v === "string" && v.length > 0 ? v : null;
};

export class ClientSectionsRepository {
  /** The client's active habit configs, with the habit's name. */
  async habitConfigs(clientId: string): Promise<HabitConfigRow[]> {
    return getDb()
      .select({
        goalId: habitConfigs.goalId,
        category: habitConfigs.category,
        label: goalTypes.name,
        targetValue: habitConfigs.targetValue,
        unit: habitConfigs.unit,
        period: habitConfigs.period,
        assignedByUserId: userGoals.assignedByUserId,
        completionRule: habitConfigs.completionRule,
      })
      .from(habitConfigs)
      .innerJoin(userGoals, eq(habitConfigs.goalId, userGoals.id))
      .innerJoin(goalTypes, eq(userGoals.goalTypeId, goalTypes.id))
      .where(
        and(eq(habitConfigs.userId, clientId), eq(userGoals.isActive, true)),
      )
      .orderBy(asc(habitConfigs.createdAt));
  }

  /** The client's habit completions on local days in [from, to]. */
  async habitCompletions(
    clientId: string,
    from: string,
    to: string,
  ): Promise<HabitCompletionRow[]> {
    const rows = await getDb()
      .select({
        goalId: habitCompletions.goalId,
        day: habitCompletions.localCompletedDate,
      })
      .from(habitCompletions)
      .where(
        and(
          eq(habitCompletions.userId, clientId),
          sql`${habitCompletions.localCompletedDate} BETWEEN ${from}::date AND ${to}::date`,
        ),
      );
    return rows.map((r) => ({ goalId: r.goalId, day: r.day as string | Date }));
  }

  /**
   * PER-218: when the client completed workout sessions in [since, until),
   * for Gym (`count`) habits. Same rows as the habit streak and the coach's
   * habits-on-track: the client's own sessions with status `completed`.
   */
  async completedSessionTimes(
    clientId: string,
    since: Date,
    until: Date,
  ): Promise<Date[]> {
    const rows = await getDb()
      .select({ completedAt: workoutSessions.completedAt })
      .from(workoutSessions)
      .where(
        and(
          eq(workoutSessions.userId, clientId),
          eq(workoutSessions.status, "completed"),
          gte(workoutSessions.completedAt, since),
          lt(workoutSessions.completedAt, until),
        ),
      );
    // The range filter already drops sessions with no completedAt.
    return rows.map((r) => r.completedAt as Date);
  }

  /**
   * PER-191 (C3.1b "Done · record"): which of THIS coach's sequence
   * programme slots each session completed, keyed by session id. Only the
   * client's own occurrences of a programme this coach assigned them; a
   * session that completed none is absent.
   */
  async programmeSlots(
    trainerId: string,
    clientId: string,
    sessionIds: readonly string[],
  ): Promise<Map<string, ProgrammeSlot>> {
    if (sessionIds.length === 0) return new Map();
    const rows = await getDb()
      .select({
        sessionId: workoutAssignments.completedSessionId,
        assignmentId: workoutAssignments.programAssignmentId,
        sequenceIndex: workoutAssignments.sequenceIndex,
      })
      .from(workoutAssignments)
      .innerJoin(
        programAssignments,
        eq(programAssignments.id, workoutAssignments.programAssignmentId),
      )
      .where(
        and(
          eq(workoutAssignments.clientId, clientId),
          eq(programAssignments.clientId, clientId),
          eq(programAssignments.assignedBy, trainerId),
          inArray(workoutAssignments.completedSessionId, [...sessionIds]),
          isNotNull(workoutAssignments.sequenceIndex),
        ),
      )
      .orderBy(asc(workoutAssignments.sequenceIndex));
    const out = new Map<string, ProgrammeSlot>();
    for (const r of rows) {
      // Filtered on the join and IS NOT NULL above; the first slot wins.
      if (!out.has(r.sessionId!)) {
        out.set(r.sessionId!, {
          assignmentId: r.assignmentId!,
          sequenceIndex: r.sequenceIndex!,
        });
      }
    }
    return out;
  }

  /**
   * The changes this coach made to the client's training: programmes they
   * assigned, and single workouts they added, swapped or removed (the
   * coach's audit trail). Names come from the programmes and workouts; a
   * deleted one leaves the name null.
   */
  async coachChanges(
    trainerId: string,
    clientId: string,
  ): Promise<CoachChangeRow[]> {
    const db = getDb();
    const [programmes, audits] = await Promise.all([
      db
        .select({
          at: programAssignments.createdAt,
          name: workoutPrograms.name,
        })
        .from(programAssignments)
        .leftJoin(
          workoutPrograms,
          eq(programAssignments.programId, workoutPrograms.id),
        )
        .where(
          and(
            eq(programAssignments.clientId, clientId),
            eq(programAssignments.assignedBy, trainerId),
          ),
        )
        .orderBy(desc(programAssignments.createdAt))
        .limit(COACH_CHANGES_READ_CAP),
      db
        .select({
          actionType: trainerActionsAudit.actionType,
          payload: trainerActionsAudit.payload,
          at: trainerActionsAudit.createdAt,
        })
        .from(trainerActionsAudit)
        .where(
          and(
            eq(trainerActionsAudit.trainerId, trainerId),
            eq(trainerActionsAudit.clientId, clientId),
            inArray(trainerActionsAudit.actionType, [...AUDITED_CHANGES]),
          ),
        )
        .orderBy(desc(trainerActionsAudit.createdAt))
        .limit(COACH_CHANGES_READ_CAP),
    ]);

    const ids = new Set<string>();
    for (const a of audits)
      for (const key of ["workoutId", "fromWorkoutId", "toWorkoutId"]) {
        const id = workoutIdOf(a.payload, key);
        if (id) ids.add(id);
      }
    const names = new Map<string, string>();
    if (ids.size > 0) {
      const rows = await db
        .select({ id: workouts.id, name: workouts.name })
        .from(workouts)
        .where(inArray(workouts.id, [...ids]));
      for (const r of rows) names.set(r.id, r.name);
    }
    const nameOf = (payload: Record<string, unknown>, key: string) => {
      const id = workoutIdOf(payload, key);
      return id ? (names.get(id) ?? null) : null;
    };

    const rows: CoachChangeRow[] = programmes.flatMap((p) =>
      p.at
        ? [{ kind: "programme_added" as const, at: p.at, name: p.name }]
        : [],
    );
    for (const a of audits) {
      const change = workoutChangeOf(a.payload);
      if (change) {
        rows.push({ kind: "workout_swapped", at: a.at, ...change });
      } else if (a.actionType === "workout_swapped") {
        rows.push({
          kind: "workout_swapped",
          at: a.at,
          name: nameOf(a.payload, "toWorkoutId"),
          fromName: nameOf(a.payload, "fromWorkoutId"),
        });
      } else {
        rows.push({
          kind:
            a.actionType === "workout_assigned"
              ? "workout_added"
              : "workout_removed",
          at: a.at,
          name: nameOf(a.payload, "workoutId"),
        });
      }
    }
    return rows;
  }

  /**
   * PER-218 (C3.8): this coach's private notes on the client, newest first.
   * Filtered by the caller's `trainerId` and the client.
   */
  async privateNotes(
    trainerId: string,
    clientId: string,
  ): Promise<PrivateNoteRow[]> {
    const rows = await getDb()
      .select({
        id: trainerClientNotes.id,
        content: trainerClientNotes.content,
        createdAt: trainerClientNotes.createdAt,
      })
      .from(trainerClientNotes)
      .where(
        and(
          eq(trainerClientNotes.trainerId, trainerId),
          eq(trainerClientNotes.clientId, clientId),
          isNotNull(trainerClientNotes.createdAt),
        ),
      )
      .orderBy(desc(trainerClientNotes.createdAt))
      .limit(NOTES_TIMELINE_READ_CAP);
    return rows.map((r) => ({
      id: r.id,
      content: r.content,
      createdAt: r.createdAt as Date,
    }));
  }

  /**
   * PER-218 (C3.8): the briefs this coach sent the client, from the coach's
   * audit trail (a brief has no table of its own: it is a notification).
   */
  async briefs(trainerId: string, clientId: string): Promise<BriefRow[]> {
    return getDb()
      .select({
        id: trainerActionsAudit.id,
        payload: trainerActionsAudit.payload,
        createdAt: trainerActionsAudit.createdAt,
      })
      .from(trainerActionsAudit)
      .where(
        and(
          eq(trainerActionsAudit.trainerId, trainerId),
          eq(trainerActionsAudit.clientId, clientId),
          eq(trainerActionsAudit.actionType, "brief_sent"),
        ),
      )
      .orderBy(desc(trainerActionsAudit.createdAt))
      .limit(NOTES_TIMELINE_READ_CAP);
  }

  /**
   * PER-218 (C3.8): this coach's sessions with the client that have started
   * by `now`, aren't cancelled, still have the client booked (invited or
   * accepted) and carry notes, newest first.
   */
  async sessionNotes(
    trainerId: string,
    clientId: string,
    now: Date,
  ): Promise<SessionNoteRow[]> {
    return getDb()
      .select({
        id: coachSessions.id,
        startsAt: coachSessions.startsAt,
        location: coachSessions.location,
        workoutName: workouts.name,
        notes: coachSessions.notes,
      })
      .from(coachSessions)
      .innerJoin(
        coachSessionAttendees,
        eq(coachSessionAttendees.sessionId, coachSessions.id),
      )
      .leftJoin(workouts, eq(workouts.id, coachSessions.workoutId))
      .where(
        and(
          eq(coachSessions.trainerId, trainerId),
          eq(coachSessionAttendees.clientId, clientId),
          // Same rule as the calendar: a removed (cancelled) or declined
          // attendee is no longer booked, so that session's notes stay out.
          inArray(coachSessionAttendees.status, BOOKED_STATUSES),
          isNull(coachSessions.cancelledAt),
          lte(coachSessions.startsAt, now),
          sql`coalesce(btrim(${coachSessions.notes}), '') <> ''`,
        ),
      )
      .orderBy(desc(coachSessions.startsAt))
      .limit(NOTES_TIMELINE_READ_CAP);
  }
}

/** At most this many rows of each kind are read for the notes timeline. */
export const NOTES_TIMELINE_READ_CAP = 100;
