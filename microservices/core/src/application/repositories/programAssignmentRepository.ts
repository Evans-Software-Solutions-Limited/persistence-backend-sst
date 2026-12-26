import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  profiles,
  programAssignments,
  programWorkouts,
  workoutAssignments,
  workoutPrograms,
  workouts,
  type ProgramAssignment,
  type WorkoutAssignment,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { DbOrTx } from "./personalRecordsRepository";
import {
  INDEFINITE_HORIZON_DAYS,
  addDays,
  buildOccurrences,
  buildSequence,
  currentWeek,
  endDateFor,
  type ScheduleMode,
} from "../programs/scheduling";
import {
  programmeOrderFieldsFor,
  type ProgrammeOrderFields,
} from "../programs/sequenceProgress";
import {
  clientVersionPicker,
  lockCoachClient,
  registerQuickEdit,
  sameWorkoutIds,
} from "../clientWorkouts/clientVersions";
import { LIVE_ASSIGNMENT_STATUSES } from "./programRepository";

export interface AssignProgramInput {
  clientId: string;
  /**
   * YYYY-MM-DD. Required for `dated`; ignored for `sequence`, which stores
   * the assignment date (`today`) so the NOT NULL column and old readers stay
   * valid (design G part 2).
   */
  startDate?: string;
  /** Default `dated` (today's behaviour). */
  scheduleMode?: ScheduleMode;
  showInPlan?: boolean;
  showInLibrary?: boolean;
}

export type AssignProgramResult =
  | { assignment: ProgramAssignment }
  | { error: "not_found" | "already_assigned" | "empty_program" };

export type UnassignResult = "unassigned" | "not_found";

/**
 * Wire shape for the coach-side client-assignments surface (M18). One OPEN,
 * plan-visible assignment resolved to its concrete workout — what the coach can
 * swap or start-live for this client.
 */
export interface CoachClientAssignment {
  /** workout_assignments row id (stable list key; the swap/start target). */
  assignmentId: string;
  workoutId: string;
  name: string | null;
  estimatedDurationMinutes: number | null;
  dueDate: string | null;
  status: "assigned" | "started" | "completed" | "skipped";
  /** True = a materialised programme occurrence (vs a standalone ad-hoc row). */
  isProgrammeOccurrence: boolean;
  /** 0-based occurrence number within its programme; null for ad-hoc. */
  occurrenceIndex: number | null;
  /** True = a coach has swapped this occurrence off its programmed workout. */
  isSwapped: boolean;
  /**
   * PER-112: position in programme order for a `sequence` programme's
   * workout (Next = the lowest open one). Omitted for dated and ad-hoc rows.
   */
  sequenceIndex?: number;
}

/**
 * Wire shape for the athlete Home "Your programme" card (STORY-005).
 * PER-112 adds `scheduleMode`, `nextAssignmentId` and `weekOfProgramme`
 * (design G part 2); `week` keeps its calendar meaning for old bundles.
 */
export interface ActiveProgrammeSummary extends ProgrammeOrderFields {
  assignmentId: string;
  programId: string;
  name: string;
  /** 1-based calendar week. */
  week: number;
  /** null = indefinite programme ("Ongoing"). */
  totalWeeks: number | null;
  endDate: string | null;
  startDate: string;
  /**
   * The assigning trainer's display name (`profiles.full_name`) for the coach
   * attribution badge on the athlete's "Your programme" card (Phase 11 /
   * cross-cuts § 1.5). Null when the trainer profile has no name.
   */
  assignedByName: string | null;
  /**
   * The assigning trainer's user id (`program_assignments.assigned_by`),
   * null once their account is purged. Lets a reader tell "set by you" (a
   * coach's own programme, PER-217) by id rather than by a name that can
   * change.
   */
  assignedById: string | null;
}

/**
 * Programme→client assignment lifecycle (specs/19-programs D2/D4).
 *
 * Assigning MATERIALISES `workout_assignments` occurrence rows — that's what
 * feeds the existing adherence / missed / dashboard / type=assigned readers
 * with zero query changes. Finite programmes materialise fully up front;
 * indefinite ones keep a rolling `INDEFINITE_HORIZON_DAYS` window topped up
 * on client reads (`ensureMaterializedForClient`) — no cron.
 */
export class ProgramAssignmentRepository {
  /**
   * Assign a programme the trainer owns to a client. `today` (YYYY-MM-DD)
   * anchors the indefinite horizon. The relationship guard is the HANDLER's
   * job (403 before this is called); ownership is enforced here.
   */
  async assign(
    trainerId: string,
    programId: string,
    input: AssignProgramInput,
    today: string,
    // Optional transaction handle: the design A set-up accept materialises a
    // programme inside its own transaction (PER-112).
    outerTx?: DbOrTx,
  ): Promise<AssignProgramResult> {
    const mode: ScheduleMode = input.scheduleMode ?? "dated";
    const startDate = mode === "sequence" ? today : input.startDate;
    if (!startDate) throw new Error("startDate is required for dated assign");
    const run = async (tx: DbOrTx): Promise<AssignProgramResult> => {
      const programRows = await tx
        .select({
          id: workoutPrograms.id,
          durationWeeks: workoutPrograms.durationWeeks,
          daysPerWeek: workoutPrograms.daysPerWeek,
        })
        .from(workoutPrograms)
        .where(
          and(
            eq(workoutPrograms.id, programId),
            eq(workoutPrograms.createdBy, trainerId),
          ),
        )
        .limit(1);
      const program = programRows[0];
      if (!program) return { error: "not_found" as const };

      const cycleRows = await tx
        .select({ workoutId: programWorkouts.workoutId })
        .from(programWorkouts)
        .where(eq(programWorkouts.programId, programId))
        .orderBy(asc(programWorkouts.position));
      if (cycleRows.length === 0) return { error: "empty_program" as const };

      // Pre-check the live-uniqueness invariant for a friendly 409; the
      // partial unique index still backstops a concurrent race (23505).
      const existing = await tx
        .select({ id: programAssignments.id })
        .from(programAssignments)
        .where(
          and(
            eq(programAssignments.programId, programId),
            eq(programAssignments.clientId, input.clientId),
            inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
          ),
        )
        .limit(1);
      if (existing[0]) return { error: "already_assigned" as const };

      const showInPlan = input.showInPlan ?? true;
      const showInLibrary = input.showInLibrary ?? true;
      // PER-262: a client who has their own version of a workout gets it here
      // too, as they will when an ongoing programme is topped up.
      await lockCoachClient(tx, trainerId, input.clientId);
      const pick = await clientVersionPicker(tx, trainerId, input.clientId);

      let assignment: ProgramAssignment;
      try {
        const inserted = await tx
          .insert(programAssignments)
          .values({
            programId,
            clientId: input.clientId,
            assignedBy: trainerId,
            startDate,
            // No dates on a sequence programme, so no end date either (old
            // bundles read null as "Ongoing").
            endDate:
              mode === "sequence"
                ? null
                : endDateFor(startDate, program.durationWeeks),
            status: "assigned",
            showInPlan,
            showInLibrary,
            ...(mode === "sequence"
              ? { scheduleMode: "sequence" as const }
              : {}),
          })
          .returning();
        assignment = inserted[0];
      } catch (e) {
        // Concurrent duplicate slipped past the pre-check — the partial
        // unique index rejected it.
        if ((e as { code?: string })?.code === "23505") {
          return { error: "already_assigned" as const };
        }
        throw e;
      }

      if (mode === "sequence") {
        // Created once, undated, in programme order (design G part 2).
        const steps = buildSequence({
          daysPerWeek: program.daysPerWeek,
          cycle: cycleRows.map((r) => r.workoutId),
          durationWeeks: program.durationWeeks,
          fromIndex: 0,
        });
        await tx.insert(workoutAssignments).values(
          steps.map((step) => ({
            trainerId,
            clientId: input.clientId,
            ...pick(step.workoutId),
            assignedDate: today,
            dueDate: null,
            status: "assigned" as const,
            programAssignmentId: assignment.id,
            occurrenceIndex: step.sequenceIndex,
            sequenceIndex: step.sequenceIndex,
            showInPlan,
            showInLibrary,
          })),
        );
        return { assignment };
      }

      const occurrences = buildOccurrences({
        startDate,
        daysPerWeek: program.daysPerWeek,
        cycle: cycleRows.map((r) => r.workoutId),
        durationWeeks: program.durationWeeks,
        fromIndex: 0,
        horizonDate:
          program.durationWeeks === null
            ? addDays(today, INDEFINITE_HORIZON_DAYS)
            : undefined,
      });

      if (occurrences.length > 0) {
        await tx.insert(workoutAssignments).values(
          occurrences.map((o) => ({
            trainerId,
            clientId: input.clientId,
            ...pick(o.workoutId),
            assignedDate: today,
            dueDate: o.dueDate,
            status: "assigned" as const,
            programAssignmentId: assignment.id,
            occurrenceIndex: o.occurrenceIndex,
            showInPlan,
            showInLibrary,
          })),
        );
      }

      return { assignment };
    };
    if (outerTx) return run(outerTx);
    return getDb().transaction(run);
  }

  /**
   * The client's LIVE assignment of a programme (any assigner), or null. The
   * "Me" route uses it to answer a re-sent request with the first row.
   */
  async getLiveAssignment(
    clientId: string,
    programId: string,
  ): Promise<ProgramAssignment | null> {
    const rows = await getDb()
      .select()
      .from(programAssignments)
      .where(
        and(
          eq(programAssignments.programId, programId),
          eq(programAssignments.clientId, clientId),
          inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  /**
   * Unassign: mark the assignment `skipped` and prune FUTURE untouched
   * occurrences. Completed/past-due history stays so adherence remains
   * honest (requirements AC 3.4).
   */
  async unassign(
    trainerId: string,
    programId: string,
    assignmentId: string,
    today: string,
  ): Promise<UnassignResult> {
    const db = getDb();
    return db.transaction(async (tx) => {
      // Ownership + linkage folded into the UPDATE WHERE: the assignment
      // must belong to this programme, the programme to this trainer, and
      // still be live.
      const updated = await tx
        .update(programAssignments)
        .set({ status: "skipped", updatedAt: new Date() })
        .where(
          and(
            eq(programAssignments.id, assignmentId),
            eq(programAssignments.programId, programId),
            eq(programAssignments.assignedBy, trainerId),
            inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
          ),
        )
        .returning();
      if (updated.length === 0) return "not_found";

      await tx.delete(workoutAssignments).where(
        and(
          eq(workoutAssignments.programAssignmentId, assignmentId),
          eq(workoutAssignments.status, "assigned"),
          // A sequence programme's workouts are undated: every untouched
          // one goes (programme occurrences are only undated in sequence).
          or(
            gt(workoutAssignments.dueDate, today),
            isNull(workoutAssignments.dueDate),
          ),
        ),
      );

      return "unassigned";
    });
  }

  /**
   * Rolling top-up for the client's live INDEFINITE assignments — called
   * from the client read paths (dashboard, type=assigned). Idempotent under
   * concurrency via ON CONFLICT DO NOTHING against the partial unique
   * occurrence index. Reads the CURRENT cycle, which is how "edits apply to
   * future weeks" falls out (requirements AC 1.4).
   */
  async ensureMaterializedForClient(
    clientId: string,
    today: string,
  ): Promise<void> {
    const db = getDb();
    const horizon = addDays(today, INDEFINITE_HORIZON_DAYS);

    const live = await db
      .select({
        id: programAssignments.id,
        programId: programAssignments.programId,
        assignedBy: programAssignments.assignedBy,
        startDate: programAssignments.startDate,
        showInPlan: programAssignments.showInPlan,
        showInLibrary: programAssignments.showInLibrary,
        daysPerWeek: workoutPrograms.daysPerWeek,
        scheduleMode: programAssignments.scheduleMode,
        maxIndex: sql<
          number | null
        >`(select max(${workoutAssignments.occurrenceIndex}) from ${workoutAssignments} where ${workoutAssignments.programAssignmentId} = ${programAssignments.id})`,
        // Open workouts, for the sequence top-up (PER-112).
        openCount: sql<number>`(select count(*)::int from ${workoutAssignments} where ${workoutAssignments.programAssignmentId} = ${programAssignments.id} and ${workoutAssignments.status} in ('assigned', 'started'))`,
      })
      .from(programAssignments)
      .innerJoin(
        workoutPrograms,
        eq(workoutPrograms.id, programAssignments.programId),
      )
      .where(
        and(
          eq(programAssignments.clientId, clientId),
          inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
          sql`${workoutPrograms.durationWeeks} is null`,
          // `assigned_by` is nullable (Cluster 2a, migration
          // 20260713120000_account_soft_delete.sql — ON DELETE SET NULL when
          // the assigning coach's account is purged). `workout_assignments
          // .trainer_id` stays NOT NULL, so a programme whose coach is gone
          // can't grow new occurrences — it stops advancing but the
          // already-materialised history stays intact for adherence.
          isNotNull(programAssignments.assignedBy),
        ),
      );

    for (const a of live) {
      // Narrow `a.assignedBy` from `string | null` to `string` into a local
      // — the `isNotNull` WHERE clause above guarantees this at runtime, but
      // Drizzle's select type can't express that, and narrowing a property
      // read (rather than a local `const`) doesn't survive into the
      // `.map()` closure below.
      const assignedBy = a.assignedBy;
      if (assignedBy === null) continue;

      const cycleRows = await db
        .select({ workoutId: programWorkouts.workoutId })
        .from(programWorkouts)
        .where(eq(programWorkouts.programId, a.programId))
        .orderBy(asc(programWorkouts.position));
      if (cycleRows.length === 0) continue;

      // PER-262: the programme's list names Library workouts. A client with
      // their own version of one keeps getting that version, read under the
      // lock a coach's save takes, so neither can miss the other.
      const insert = (
        rowsFor: (
          pick: Awaited<ReturnType<typeof clientVersionPicker>>,
        ) => (typeof workoutAssignments.$inferInsert)[],
      ) =>
        db.transaction(async (tx) => {
          await lockCoachClient(tx, assignedBy, clientId);
          const pick = await clientVersionPicker(tx, assignedBy, clientId);
          await tx
            .insert(workoutAssignments)
            .values(rowsFor(pick))
            .onConflictDoNothing();
        });

      if (a.scheduleMode === "sequence") {
        // Undated: keep INDEFINITE_SEQUENCE_WEEKS of workouts open, in order.
        const steps = buildSequence({
          daysPerWeek: a.daysPerWeek,
          cycle: cycleRows.map((r) => r.workoutId),
          durationWeeks: null,
          fromIndex: (a.maxIndex ?? -1) + 1,
          openCount: Number(a.openCount) || 0,
        });
        if (steps.length === 0) continue;
        await insert((pick) =>
          steps.map((step) => ({
            trainerId: assignedBy,
            clientId,
            ...pick(step.workoutId),
            assignedDate: today,
            dueDate: null,
            status: "assigned" as const,
            programAssignmentId: a.id,
            occurrenceIndex: step.sequenceIndex,
            sequenceIndex: step.sequenceIndex,
            showInPlan: a.showInPlan,
            showInLibrary: a.showInLibrary,
          })),
        );
        continue;
      }

      const occurrences = buildOccurrences({
        startDate: a.startDate,
        daysPerWeek: a.daysPerWeek,
        cycle: cycleRows.map((r) => r.workoutId),
        durationWeeks: null,
        fromIndex: (a.maxIndex ?? -1) + 1,
        horizonDate: horizon,
      });
      if (occurrences.length === 0) continue;

      await insert((pick) =>
        occurrences.map((o) => ({
          trainerId: assignedBy,
          clientId,
          ...pick(o.workoutId),
          assignedDate: today,
          dueDate: o.dueDate,
          status: "assigned" as const,
          programAssignmentId: a.id,
          occurrenceIndex: o.occurrenceIndex,
          showInPlan: a.showInPlan,
          showInLibrary: a.showInLibrary,
        })),
      );
    }
  }

  /**
   * The client's live programme for the Home card. When jointly coached
   * with two live programmes (rare), the most recently started wins.
   * Respects `show_in_plan` — an assignment the coach hid from the plan
   * doesn't surface a card.
   */
  async getActiveProgrammeForClient(
    clientId: string,
    today: string,
  ): Promise<ActiveProgrammeSummary | null> {
    const db = getDb();
    const rows = await db
      .select({
        assignmentId: programAssignments.id,
        programId: programAssignments.programId,
        name: workoutPrograms.name,
        durationWeeks: workoutPrograms.durationWeeks,
        daysPerWeek: workoutPrograms.daysPerWeek,
        scheduleMode: programAssignments.scheduleMode,
        startDate: programAssignments.startDate,
        endDate: programAssignments.endDate,
        assignedByName: profiles.fullName,
        assignedById: programAssignments.assignedBy,
      })
      .from(programAssignments)
      .innerJoin(
        workoutPrograms,
        eq(workoutPrograms.id, programAssignments.programId),
      )
      .leftJoin(profiles, eq(profiles.id, programAssignments.assignedBy))
      .where(
        and(
          eq(programAssignments.clientId, clientId),
          inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
          eq(programAssignments.showInPlan, true),
        ),
      )
      .orderBy(sql`${programAssignments.startDate} desc`)
      .limit(1);
    const row = rows[0];
    if (!row) return null;

    const order = await programmeOrderFieldsFor(
      db,
      [{ ...row, id: row.assignmentId }],
      today,
    );
    return {
      assignmentId: row.assignmentId,
      programId: row.programId,
      name: row.name,
      week: currentWeek(row.startDate, today, row.durationWeeks),
      totalWeeks: row.durationWeeks,
      endDate: row.endDate,
      startDate: row.startDate,
      assignedByName: row.assignedByName ?? null,
      assignedById: row.assignedById ?? null,
      ...order.get(row.assignmentId)!,
    };
  }

  /** Active programme belonging to one specific coach↔athlete relationship. */
  async getActiveProgrammeForRelationship(
    trainerId: string,
    clientId: string,
    today: string,
  ): Promise<ActiveProgrammeSummary | null> {
    const summaries = await this.getActiveProgrammesForRelationships(
      [trainerId],
      clientId,
      today,
    );
    return summaries.get(trainerId) ?? null;
  }

  /** Batch form used by athlete relationship lists to avoid one query/coach. */
  async getActiveProgrammesForRelationships(
    trainerIds: string[],
    clientId: string,
    today: string,
  ): Promise<Map<string, ActiveProgrammeSummary>> {
    const uniqueTrainerIds = [...new Set(trainerIds)];
    if (uniqueTrainerIds.length === 0) return new Map();
    const db = getDb();
    const rows = (await db.execute(sql`
      SELECT DISTINCT ON (${programAssignments.assignedBy})
        ${programAssignments.assignedBy} AS "assignedBy",
        ${programAssignments.id} AS "assignmentId",
        ${programAssignments.programId} AS "programId",
        ${workoutPrograms.name} AS "name",
        ${workoutPrograms.durationWeeks} AS "durationWeeks",
        ${workoutPrograms.daysPerWeek} AS "daysPerWeek",
        ${programAssignments.scheduleMode} AS "scheduleMode",
        ${programAssignments.startDate} AS "startDate",
        ${programAssignments.endDate} AS "endDate",
        ${profiles.fullName} AS "assignedByName"
      FROM ${programAssignments}
      INNER JOIN ${workoutPrograms}
        ON ${workoutPrograms.id} = ${programAssignments.programId}
      LEFT JOIN ${profiles}
        ON ${profiles.id} = ${programAssignments.assignedBy}
      WHERE ${inArray(programAssignments.assignedBy, uniqueTrainerIds)}
        AND ${programAssignments.clientId} = ${clientId}
        AND ${inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES])}
        AND ${programAssignments.showInPlan} = true
      ORDER BY ${programAssignments.assignedBy},
               ${programAssignments.startDate} DESC,
               ${programAssignments.id} DESC
    `)) as unknown as Array<{
      assignedBy: string;
      assignmentId: string;
      programId: string;
      name: string;
      durationWeeks: number | null;
      daysPerWeek: number;
      scheduleMode: string | null;
      startDate: string;
      endDate: string | null;
      assignedByName: string | null;
    }>;

    const order = await programmeOrderFieldsFor(
      db,
      rows.map((r) => ({ ...r, id: r.assignmentId })),
      today,
    );
    const summaries = new Map<string, ActiveProgrammeSummary>();
    for (const row of rows) {
      summaries.set(row.assignedBy, {
        assignmentId: row.assignmentId,
        programId: row.programId,
        name: row.name,
        week: currentWeek(row.startDate, today, row.durationWeeks),
        totalWeeks: row.durationWeeks,
        endDate: row.endDate,
        startDate: row.startDate,
        assignedByName: row.assignedByName ?? null,
        assignedById: row.assignedBy,
        ...order.get(row.assignmentId)!,
      });
    }
    return summaries;
  }

  /**
   * Link a just-recorded completed session to the client's earliest OPEN
   * occurrence of that workout, then advance the parent programme
   * assignment (assigned → started on first completion; → completed when a
   * FINITE programme's last occurrence closes).
   *
   * Runs inside the /sessions/record transaction via the handler's DI
   * callback (same pattern as PR detection). Retry-idempotent by
   * construction: the `status IN (live)` guard makes a replay that finds no
   * open occurrence a no-op, and an already-completed occurrence can never
   * be re-linked. Zero matches (plain unassigned session) is a no-op.
   *
   * PER-262: a coach may have changed the workout while the client was doing
   * it, so no open workout uses the one they did any more. It then counts for
   * the client's own version (or Library copy) of the same workout, which
   * keeps what was really done; one changed "next time only" goes last, so
   * that change is still there next time.
   */
  async linkCompletedSession(
    clientId: string,
    workoutId: string,
    sessionId: string,
    executor: DbOrTx = getDb(),
  ): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    const openWith = (workoutIds: string[]) =>
      executor
        .select({
          id: workoutAssignments.id,
          programAssignmentId: workoutAssignments.programAssignmentId,
          dueDate: workoutAssignments.dueDate,
        })
        .from(workoutAssignments)
        .where(
          and(
            eq(workoutAssignments.clientId, clientId),
            inArray(workoutAssignments.workoutId, workoutIds),
            inArray(workoutAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
          ),
        )
        // 1. dated rows due today or earlier (earliest first);
        // 2. a sequence programme's rows, in programme order (PER-112): Next
        //    before a dated row that isn't due yet, so doing Next can't
        //    complete a future dated occurrence of the same workout instead
        //    (Inspector Brad, #564);
        // 3. future dated rows (earliest first);
        // 4. undated ad-hoc rows.
        // With no sequence rows this is exactly the old `due_date asc nulls
        // last` order.
        .orderBy(
          sql`case
          when ${workoutAssignments.dueDate} is not null and ${workoutAssignments.dueDate} <= ${today} then 0
          when ${workoutAssignments.sequenceIndex} is not null then 1
          when ${workoutAssignments.dueDate} is not null then 2
          else 3
        end`,
          sql`${workoutAssignments.dueDate} asc nulls last`,
          sql`${workoutAssignments.sequenceIndex} asc nulls last`,
        )
        .limit(1);
    let [target] = await openWith([workoutId]);
    if (!target || (target.dueDate && target.dueDate > today)) {
      const { ids, once } = await sameWorkoutIds(executor, clientId, workoutId);
      const [due] = await openWith(ids);
      if (due?.dueDate && due.dueDate <= today) {
        // Another version of this workout is due: that is the one they did,
        // not a later one, from a phone that hadn't seen the change yet.
        target = due;
      } else if (!target) {
        const others = ids.filter((id) => !once.has(id));
        [target] = others.length > 0 ? await openWith(others) : [];
        if (!target && once.size > 0) [target] = await openWith([...once]);
      }
    }
    if (!target) return;

    const updated = await executor
      .update(workoutAssignments)
      .set({ status: "completed", completedSessionId: sessionId, workoutId })
      .where(
        and(
          eq(workoutAssignments.id, target.id),
          // Re-guard: a concurrent completion of the same occurrence loses.
          inArray(workoutAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
        ),
      )
      .returning({ id: workoutAssignments.id });
    if (updated.length === 0 || !target.programAssignmentId) return;

    // Parent transition. Remaining open occurrences AFTER this update.
    const parentRows = await executor
      .select({
        id: programAssignments.id,
        status: programAssignments.status,
        durationWeeks: workoutPrograms.durationWeeks,
      })
      .from(programAssignments)
      .innerJoin(
        workoutPrograms,
        eq(workoutPrograms.id, programAssignments.programId),
      )
      .where(eq(programAssignments.id, target.programAssignmentId))
      .limit(1);
    const parent = parentRows[0];
    if (!parent) return;

    const remainingRows = await executor
      .select({ remaining: sql<number>`count(*)::int` })
      .from(workoutAssignments)
      .where(
        and(
          eq(workoutAssignments.programAssignmentId, parent.id),
          inArray(workoutAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
        ),
      );
    const remaining = remainingRows[0]?.remaining ?? 0;

    // Finite programme fully worked through → completed. Indefinite
    // programmes never auto-complete (remaining hits 0 between top-ups).
    const nextStatus =
      parent.durationWeeks !== null && remaining === 0
        ? ("completed" as const)
        : parent.status === "assigned"
          ? ("started" as const)
          : null;
    if (nextStatus === null) return;

    await executor
      .update(programAssignments)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(
        and(
          eq(programAssignments.id, parent.id),
          inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
        ),
      );
  }

  /**
   * Ad-hoc single-workout assignment (STORY-006) — a `workout_assignments`
   * row with NO programme linkage. Same readability rule as programme
   * structure: the workout must be the trainer's own or public.
   */
  async createAdHoc(
    trainerId: string,
    clientId: string,
    input: {
      workoutId: string;
      dueDate?: string | null;
      showInPlan?: boolean;
      showInLibrary?: boolean;
      trainerNotes?: string | null;
    },
    today: string,
    // Optional transaction handle — the coach on-behalf assignment threads its
    // `db.transaction` handle through so the readability check + assignment
    // insert + `trainer_actions_audit` insert land in ONE transaction
    // (cross-cuts § 1.4.2). Same optional-`tx` pattern as
    // `MeasurementRepository.create`.
    tx?: DbOrTx,
  ): Promise<{ assignment: WorkoutAssignment } | { error: "invalid_workout" }> {
    const db = tx ?? getDb();
    const readable = await db
      .select({ id: workouts.id })
      .from(workouts)
      .where(
        and(
          eq(workouts.id, input.workoutId),
          or(
            eq(workouts.createdBy, trainerId),
            eq(workouts.visibility, "public"),
          ),
        ),
      )
      .limit(1);
    if (!readable[0]) return { error: "invalid_workout" as const };

    // PER-262: their own version of it, if they have one.
    await lockCoachClient(db, trainerId, clientId);
    const pick = await clientVersionPicker(db, trainerId, clientId);
    const [assignment] = await db
      .insert(workoutAssignments)
      .values({
        trainerId,
        clientId,
        ...pick(input.workoutId),
        assignedDate: today,
        dueDate: input.dueDate ?? null,
        status: "assigned",
        trainerNotes: input.trainerNotes ?? null,
        showInPlan: input.showInPlan ?? true,
        showInLibrary: input.showInLibrary ?? true,
      })
      .returning();
    return { assignment };
  }

  /**
   * Remove an ad-hoc assignment. Only untouched (`assigned`) rows without a
   * programme linkage are deletable — completed history stays, and
   * programme occurrences are managed via unassign, not this path.
   *
   * Optional transaction handle — the handler threads its `db.transaction`
   * through so the delete + `trainer_actions_audit` insert (action
   * `workout_unassigned`) land in ONE transaction (cross-cuts § 1.4.2). Same
   * optional-`tx` pattern as `createAdHoc` / `MeasurementRepository.create`.
   * Returns the deleted row (not just its id) so the caller has enough to
   * build the audit payload without a second read.
   */
  async deleteAdHoc(
    trainerId: string,
    clientId: string,
    assignmentId: string,
    tx?: DbOrTx,
  ): Promise<
    | { result: "deleted"; assignment: WorkoutAssignment }
    | { result: "not_found" | "not_deletable" }
  > {
    const db = tx ?? getDb();
    const deleted = await db
      .delete(workoutAssignments)
      .where(
        and(
          eq(workoutAssignments.id, assignmentId),
          eq(workoutAssignments.trainerId, trainerId),
          eq(workoutAssignments.clientId, clientId),
          eq(workoutAssignments.status, "assigned"),
          sql`${workoutAssignments.programAssignmentId} is null`,
        ),
      )
      .returning();
    if (deleted.length > 0) {
      return { result: "deleted", assignment: deleted[0] };
    }

    // Distinguish 404 from 409: does the row exist for this trainer+client
    // at all (just not deletable)?
    const exists = await db
      .select({ id: workoutAssignments.id })
      .from(workoutAssignments)
      .where(
        and(
          eq(workoutAssignments.id, assignmentId),
          eq(workoutAssignments.trainerId, trainerId),
          eq(workoutAssignments.clientId, clientId),
        ),
      )
      .limit(1);
    return { result: exists[0] ? "not_deletable" : "not_found" };
  }

  /**
   * The coach's OPEN, plan-visible assignments for one client, resolved to
   * concrete workouts, due-date ascending (nulls last). This is the coach-side
   * "today's session / upcoming" surface (M18) — the mirror of the athlete's
   * `HomeReadRepository.getTodaysTraining`, scoped to `(trainerId, clientId)`
   * so the coach sees exactly the rows they can act on (swap / start-live). The
   * handler gates with `assertTrainerCanActForClient` first.
   *
   * PER-140: `singlesOnly` keeps only single workouts
   * (`program_assignment_id IS NULL`), so a long sequence programme can't
   * fill the limit and push them off the coach's Programmes tab.
   */
  async listOpenAssignmentsForClient(
    trainerId: string,
    clientId: string,
    limit = 20,
    tx?: DbOrTx,
    options: { singlesOnly?: boolean } = {},
  ): Promise<CoachClientAssignment[]> {
    const assignments = await this.listOpenAssignmentsForRelationships(
      [trainerId],
      clientId,
      limit,
      tx,
      options,
    );
    return assignments.get(trainerId) ?? [];
  }

  /** Batch form used by athlete relationship lists to avoid one query/coach. */
  async listOpenAssignmentsForRelationships(
    trainerIds: string[],
    clientId: string,
    limitPerTrainer = 20,
    tx?: DbOrTx,
    options: { singlesOnly?: boolean } = {},
  ): Promise<Map<string, CoachClientAssignment[]>> {
    const uniqueTrainerIds = [...new Set(trainerIds)];
    if (uniqueTrainerIds.length === 0) return new Map();
    const db = tx ?? getDb();
    const rows = (await db.execute(sql`
      WITH ranked_assignments AS (
        SELECT
          ${workoutAssignments.trainerId} AS "trainerId",
          ${workoutAssignments.id} AS "assignmentId",
          ${workouts.id} AS "workoutId",
          ${workouts.name} AS "name",
          ${workouts.estimatedDurationMinutes} AS "estimatedDurationMinutes",
          ${workoutAssignments.dueDate} AS "dueDate",
          ${workoutAssignments.status} AS "status",
          ${workoutAssignments.programAssignmentId} AS "programAssignmentId",
          ${workoutAssignments.occurrenceIndex} AS "occurrenceIndex",
          ${workoutAssignments.swappedFromWorkoutId} AS "swappedFromWorkoutId",
          ${workoutAssignments.sequenceIndex} AS "sequenceIndex",
          row_number() OVER (
            PARTITION BY ${workoutAssignments.trainerId}
            ORDER BY ${workoutAssignments.dueDate} ASC NULLS LAST,
                     ${workoutAssignments.sequenceIndex} ASC NULLS LAST,
                     ${workoutAssignments.id} ASC
          ) AS relationship_rank
        FROM ${workoutAssignments}
        INNER JOIN ${workouts}
          ON ${workoutAssignments.workoutId} = ${workouts.id}
        WHERE ${inArray(workoutAssignments.trainerId, uniqueTrainerIds)}
          AND ${workoutAssignments.clientId} = ${clientId}
          AND ${workoutAssignments.status} = 'assigned'
          AND ${workoutAssignments.showInPlan} = true
          ${options.singlesOnly ? sql`AND ${workoutAssignments.programAssignmentId} IS NULL` : sql``}
      )
      SELECT
        "trainerId",
        "assignmentId",
        "workoutId",
        "name",
        "estimatedDurationMinutes",
        "dueDate",
        "status",
        "programAssignmentId",
        "occurrenceIndex",
        "swappedFromWorkoutId",
        "sequenceIndex"
      FROM ranked_assignments
      WHERE relationship_rank <= ${limitPerTrainer}
      ORDER BY "trainerId", relationship_rank
    `)) as unknown as Array<{
      trainerId: string;
      assignmentId: string;
      workoutId: string;
      name: string | null;
      estimatedDurationMinutes: number | null;
      dueDate: string | null;
      status: "assigned";
      programAssignmentId: string | null;
      occurrenceIndex: number | null;
      swappedFromWorkoutId: string | null;
      sequenceIndex?: number | null;
    }>;

    const assignments = new Map<string, CoachClientAssignment[]>();
    for (const row of rows) {
      const trainerAssignments = assignments.get(row.trainerId) ?? [];
      trainerAssignments.push({
        assignmentId: row.assignmentId,
        workoutId: row.workoutId,
        name: row.name,
        estimatedDurationMinutes: row.estimatedDurationMinutes,
        dueDate: row.dueDate ?? null,
        status: row.status ?? "assigned",
        isProgrammeOccurrence: row.programAssignmentId !== null,
        occurrenceIndex: row.occurrenceIndex ?? null,
        isSwapped: row.swappedFromWorkoutId !== null,
        ...(row.sequenceIndex != null
          ? { sequenceIndex: Number(row.sequenceIndex) }
          : {}),
      });
      assignments.set(row.trainerId, trainerAssignments);
    }
    return assignments;
  }

  /**
   * Swap the workout on an OPEN assignment in place (M18). Works on BOTH ad-hoc
   * rows and programme occurrences — unlike delete, which 409s on occurrences.
   * A swapped occurrence KEEPS its `programAssignmentId` (adherence intact) and
   * records the ORIGINAL workout in `swapped_from_workout_id` (preserved across
   * re-swaps: only set on the first swap).
   *
   * Ownership + eligibility are folded into the query (`trainerId` = caller,
   * `status = 'assigned'`), mirroring `deleteAdHoc`. Optional `tx` so the update
   * + `trainer_actions_audit` (action `workout_swapped`) land in ONE
   * transaction (cross-cuts § 1.4.2). Returns `fromWorkoutId` (the pre-swap
   * workout) so the caller can build the audit payload without a re-read.
   */
  async swapAssignment(
    trainerId: string,
    clientId: string,
    assignmentId: string,
    newWorkoutId: string,
    tx?: DbOrTx,
  ): Promise<
    | {
        result: "swapped";
        assignment: WorkoutAssignment;
        fromWorkoutId: string;
      }
    | {
        result:
          | "not_found"
          | "not_swappable"
          | "invalid_workout"
          | "same_workout";
      }
  > {
    const db = tx ?? getDb();

    // The replacement must be the coach's own workout or a public one — same
    // readability rule as `createAdHoc`.
    const readable = await db
      .select({ id: workouts.id })
      .from(workouts)
      .where(
        and(
          eq(workouts.id, newWorkoutId),
          or(
            eq(workouts.createdBy, trainerId),
            eq(workouts.visibility, "public"),
          ),
        ),
      )
      .limit(1);
    if (!readable[0]) return { result: "invalid_workout" as const };

    // Fetch the target row (ownership + existence + current state). Gives the
    // pre-swap workoutId (audit `from`) and the existing original (if any).
    const existing = await db
      .select({
        id: workoutAssignments.id,
        workoutId: workoutAssignments.workoutId,
        status: workoutAssignments.status,
        swappedFromWorkoutId: workoutAssignments.swappedFromWorkoutId,
      })
      .from(workoutAssignments)
      .where(
        and(
          eq(workoutAssignments.id, assignmentId),
          eq(workoutAssignments.trainerId, trainerId),
          eq(workoutAssignments.clientId, clientId),
        ),
      )
      .limit(1);
    if (!existing[0]) return { result: "not_found" as const };
    if (existing[0].status !== "assigned") {
      return { result: "not_swappable" as const };
    }
    const fromWorkoutId = existing[0].workoutId;
    const toWorkoutId = await this.versionToGive(
      db,
      trainerId,
      clientId,
      newWorkoutId,
      existing[0],
    );
    if (fromWorkoutId === toWorkoutId)
      return { result: "same_workout" as const };

    const updated = await db
      .update(workoutAssignments)
      .set({
        workoutId: toWorkoutId,
        // Preserve the TRUE original: only stamp on the first swap.
        swappedFromWorkoutId: existing[0].swappedFromWorkoutId ?? fromWorkoutId,
      })
      .where(
        and(
          eq(workoutAssignments.id, assignmentId),
          eq(workoutAssignments.trainerId, trainerId),
          eq(workoutAssignments.clientId, clientId),
          eq(workoutAssignments.status, "assigned"),
        ),
      )
      .returning();

    // Lost-race guard (mirrors `linkCompletedSession`): the SELECT above and
    // this guarded UPDATE are two statements in a READ COMMITTED tx. If a
    // concurrent complete/start commits in between, the SELECT sees
    // `assigned` but the UPDATE's `status='assigned'` predicate matches zero
    // rows. Treat that as the race-loss case (409 not_swappable) rather than
    // returning a `swapped` result with an undefined assignment.
    if (updated.length === 0) return { result: "not_swappable" as const };
    await registerQuickEdit(db, {
      trainerId,
      clientId,
      fromWorkoutId,
      toWorkoutId,
      scope: "once",
    });

    return { result: "swapped", assignment: updated[0], fromWorkoutId };
  }

  /**
   * PER-214 (C5e "Rest of Sam's programme"): point the open workouts of one
   * programme assignment that stand where Next stands at `toWorkoutId`.
   * The coach's Quick edit saves the edited copy as a new workout first, then
   * points the rest of this client's programme at it, so other clients on the
   * same programme are untouched and no per-client override table is needed.
   *
   * Which workouts move is worked out HERE, from Next's own row
   * (`fromAssignmentId`), never from what the app sends. The slot is the
   * workout that row was created with (its `swapped_from_workout_id`, else
   * its `workout_id`): the programme cycle the client's rows were built
   * from, even when the programme's own list has changed since. The copy was
   * built from the workout Next uses now, so only open rows in the slot on
   * that same version move: rows on Next's current workout (which, when Next
   * is still on the slot's original, is every untouched row). Rows on any
   * other version (an earlier "rest" edit, a "this session only" one-off, a
   * deliberate Library swap, or the original when Next itself has changed)
   * are kept and counted in `keptDifferent`, for the coach to be told
   * (PER-214 review).
   *
   * Each row keeps its `programAssignmentId` and sequence/occurrence index
   * (adherence and Next stay intact) and records its TRUE original in
   * `swapped_from_workout_id` (only set on the first swap, as in
   * `swapAssignment`). Started, completed and skipped rows never change, so
   * a Next the client has already started keeps its version: `nextKept`
   * (read from what the update changed) says so, for the coach to be told.
   *
   * Ownership is folded into every query: the programme assignment must be
   * this client's, assigned by this trainer and still live; the workout rows
   * must carry this trainer, client and programme assignment. Optional `tx`
   * so the update and the audit row land in ONE transaction.
   */
  async swapProgrammeWorkouts(
    trainerId: string,
    clientId: string,
    programAssignmentId: string,
    fromAssignmentId: string,
    newWorkoutId: string,
    tx?: DbOrTx,
  ): Promise<
    | {
        result: "swapped";
        assignmentIds: string[];
        /** The workout Next used before the swap. */
        fromWorkoutId: string;
        /** What they use now: the client's own version if there is one. */
        toWorkoutId: string;
        /** The workout Next's slot was created with. */
        slotWorkoutId: string;
        nextKept: boolean;
        /** Open rows in the slot left alone: on a different version. */
        keptDifferent: number;
      }
    | { result: "nothing_to_swap"; keptDifferent: number }
    | { result: "not_found" | "invalid_workout" | "same_workout" }
  > {
    const db = tx ?? getDb();

    // The replacement must be the coach's own workout or a public one — the
    // same readability rule as `swapAssignment`.
    const readable = await db
      .select({ id: workouts.id })
      .from(workouts)
      .where(
        and(
          eq(workouts.id, newWorkoutId),
          or(
            eq(workouts.createdBy, trainerId),
            eq(workouts.visibility, "public"),
          ),
        ),
      )
      .limit(1);
    if (!readable[0]) return { result: "invalid_workout" as const };

    const live = await db
      .select({ id: programAssignments.id })
      .from(programAssignments)
      .where(
        and(
          eq(programAssignments.id, programAssignmentId),
          eq(programAssignments.clientId, clientId),
          eq(programAssignments.assignedBy, trainerId),
          inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
        ),
      )
      .limit(1);
    if (!live[0]) return { result: "not_found" as const };

    // Next's own row, on this programme assignment, for this trainer and
    // client. Its slot decides which rows move.
    const anchorRows = await db
      .select({
        workoutId: workoutAssignments.workoutId,
        swappedFromWorkoutId: workoutAssignments.swappedFromWorkoutId,
      })
      .from(workoutAssignments)
      .where(
        and(
          eq(workoutAssignments.id, fromAssignmentId),
          eq(workoutAssignments.programAssignmentId, programAssignmentId),
          eq(workoutAssignments.trainerId, trainerId),
          eq(workoutAssignments.clientId, clientId),
        ),
      )
      .limit(1);
    const anchor = anchorRows[0];
    if (!anchor) return { result: "not_found" as const };

    // The copy was built from the workout Next uses now. Only rows on that
    // same workout move. When Next is on the slot's original, that is every
    // row still on the original; when Next is on a copy, a one-off or a
    // Library swap, rows on the original are a DIFFERENT version and stay.
    // A row on any other version (an earlier "rest" edit, a one-off, a
    // deliberate swap, or the original under a changed Next) is the coach's
    // own choice: it is kept and counted, never overwritten with a copy of a
    // different version.
    const fromWorkoutId = anchor.workoutId;
    const slotWorkoutId = anchor.swappedFromWorkoutId ?? anchor.workoutId;
    const toWorkoutId = await this.versionToGive(
      db,
      trainerId,
      clientId,
      newWorkoutId,
      anchor,
    );
    if (fromWorkoutId === toWorkoutId)
      return { result: "same_workout" as const };

    const openInSlot = and(
      eq(workoutAssignments.programAssignmentId, programAssignmentId),
      eq(workoutAssignments.trainerId, trainerId),
      eq(workoutAssignments.clientId, clientId),
      sql`coalesce(${workoutAssignments.swappedFromWorkoutId}, ${workoutAssignments.workoutId}) = ${slotWorkoutId}`,
      ne(workoutAssignments.workoutId, toWorkoutId),
      eq(workoutAssignments.status, "assigned"),
    );

    const updated = await db
      .update(workoutAssignments)
      .set({
        workoutId: toWorkoutId,
        // Preserve the TRUE original: only stamp on the first swap.
        swappedFromWorkoutId: sql`coalesce(${workoutAssignments.swappedFromWorkoutId}, ${workoutAssignments.workoutId})`,
      })
      .where(and(openInSlot, eq(workoutAssignments.workoutId, fromWorkoutId)))
      .returning({ id: workoutAssignments.id });

    // What's left open in the slot is on another version: kept.
    const left = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(workoutAssignments)
      .where(openInSlot);
    const keptDifferent = Number(left[0]?.n ?? 0);

    if (updated.length === 0)
      return { result: "nothing_to_swap" as const, keptDifferent };
    await registerQuickEdit(db, {
      trainerId,
      clientId,
      fromWorkoutId,
      toWorkoutId,
      scope: "ongoing",
    });
    return {
      result: "swapped",
      assignmentIds: updated.map((r) => r.id),
      fromWorkoutId,
      toWorkoutId,
      slotWorkoutId,
      // From what the update changed: Next wasn't moved (already started).
      nextKept: !updated.some((r) => r.id === fromAssignmentId),
      keptDifferent,
    };
  }

  /**
   * The client's own version of a workout swapped in, if they have one
   * (PER-262). Where that version already stands in for the same Library
   * workout, the Library copy was really meant. Anywhere else, the same swap
   * sent twice stays the same swap.
   */
  private async versionToGive(
    db: DbOrTx,
    trainerId: string,
    clientId: string,
    workoutId: string,
    from: { workoutId: string; swappedFromWorkoutId: string | null },
  ): Promise<string> {
    if (from.workoutId === workoutId) return workoutId;
    const pick = await clientVersionPicker(db, trainerId, clientId);
    const version = pick(workoutId).workoutId;
    return version === from.workoutId && from.swappedFromWorkoutId === workoutId
      ? workoutId
      : version;
  }
}
