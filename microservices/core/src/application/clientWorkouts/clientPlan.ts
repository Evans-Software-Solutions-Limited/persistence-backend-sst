import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import {
  clientWorkouts,
  profiles,
  programAssignments,
  programWorkouts,
  ptClientRelationships,
  workoutAssignments,
  workoutPrograms,
  type ClientWorkoutScope,
} from "@persistence/db";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import { LIVE_ASSIGNMENT_STATUSES } from "../repositories/programRepository";

/** What a client still has to do from one coach (PER-262), read only. */

export type WorkoutVersion = "library" | "ongoing" | "once";

export interface OpenWorkout {
  assignmentId: string;
  workoutId: string;
  /** The Library workout it is, whichever version it uses. */
  libraryWorkoutId: string;
  scope: ClientWorkoutScope | null;
  status: string;
  programmeAssignmentId: string | null;
  sequenceIndex: number | null;
  dueDate: string | null;
}

export interface PlanProgramme {
  programmeId: string;
  programmeAssignmentId: string;
  name: string;
  ongoing: boolean;
  /** Library workout ids in programme order. */
  cycle: string[];
}

/** One workout of the client's, as the coach thinks of it. */
export interface PlanWorkout {
  libraryWorkoutId: string;
  /** What the client does next: the one the coach opens. */
  workoutId: string;
  version: WorkoutVersion;
  /** The open workout that is next; null when only later ones are to come. */
  next: OpenWorkout | null;
  open: OpenWorkout[];
  /** The programme `next` belongs to (or that will bring it back). */
  programme: PlanProgramme | null;
}

export interface ClientPlan {
  programmes: PlanProgramme[];
  /** "Sam's version" by Library workout. */
  versions: Map<string, string>;
  workouts: Map<string, PlanWorkout>;
}

const liveRow = or(
  isNull(workoutAssignments.programAssignmentId),
  inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
);

/**
 * Today's first, then a programme's in order, then the next one due, then
 * undated ones; a missed one only when nothing else is left.
 */
export function compareOpen(today: string) {
  const rank = (r: OpenWorkout) =>
    r.dueDate === today
      ? 0
      : r.sequenceIndex !== null
        ? 1
        : r.dueDate === null
          ? 3
          : r.dueDate > today
            ? 2
            : 4;
  return (a: OpenWorkout, b: OpenWorkout) =>
    rank(a) - rank(b) ||
    (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0) ||
    (rank(a) === 4 ? -1 : 1) *
      (a.dueDate ?? "").localeCompare(b.dueDate ?? "") ||
    a.assignmentId.localeCompare(b.assignmentId);
}

const versionOf = (scope: ClientWorkoutScope | null): WorkoutVersion =>
  scope === null ? "library" : scope === "ongoing" ? "ongoing" : "once";

/** Which version `rows` start with, and what comes when there are none. */
export function nextOf(
  libraryWorkoutId: string,
  rows: readonly OpenWorkout[],
  versions: ReadonlyMap<string, string>,
): Pick<PlanWorkout, "workoutId" | "version" | "next"> {
  const next = rows.find((r) => r.status === "assigned") ?? null;
  if (next)
    return { workoutId: next.workoutId, version: versionOf(next.scope), next };
  const own = versions.get(libraryWorkoutId);
  return {
    workoutId: own ?? libraryWorkoutId,
    version: own ? "ongoing" : "library",
    next: null,
  };
}

export async function loadClientPlan(
  db: DbOrTx,
  trainerId: string,
  clientId: string,
  today: string,
): Promise<ClientPlan> {
  // One after the other: this also runs inside a transaction.
  const rows = await db
    .select({
      assignmentId: workoutAssignments.id,
      workoutId: workoutAssignments.workoutId,
      libraryWorkoutId: clientWorkouts.libraryWorkoutId,
      scope: clientWorkouts.scope,
      status: workoutAssignments.status,
      programmeAssignmentId: workoutAssignments.programAssignmentId,
      sequenceIndex: workoutAssignments.sequenceIndex,
      dueDate: workoutAssignments.dueDate,
    })
    .from(workoutAssignments)
    .leftJoin(
      clientWorkouts,
      and(
        eq(clientWorkouts.workoutId, workoutAssignments.workoutId),
        eq(clientWorkouts.trainerId, trainerId),
        eq(clientWorkouts.clientId, clientId),
      ),
    )
    .leftJoin(
      programAssignments,
      eq(programAssignments.id, workoutAssignments.programAssignmentId),
    )
    .where(
      and(
        eq(workoutAssignments.trainerId, trainerId),
        eq(workoutAssignments.clientId, clientId),
        inArray(workoutAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
        liveRow,
      ),
    );
  const open: OpenWorkout[] = rows
    .map((r) => ({
      ...r,
      status: r.status ?? "assigned",
      libraryWorkoutId: r.libraryWorkoutId ?? r.workoutId,
    }))
    .sort(compareOpen(today));

  const own = await db
    .select({
      workoutId: clientWorkouts.workoutId,
      libraryWorkoutId: clientWorkouts.libraryWorkoutId,
    })
    .from(clientWorkouts)
    .where(
      and(
        eq(clientWorkouts.trainerId, trainerId),
        eq(clientWorkouts.clientId, clientId),
        eq(clientWorkouts.scope, "ongoing"),
      ),
    );
  const versions = new Map(
    own.map((v) => [v.libraryWorkoutId ?? v.workoutId, v.workoutId]),
  );

  const cycles = await db
    .select({
      programmeId: programAssignments.programId,
      programmeAssignmentId: programAssignments.id,
      name: workoutPrograms.name,
      durationWeeks: workoutPrograms.durationWeeks,
      workoutId: programWorkouts.workoutId,
    })
    .from(programAssignments)
    .innerJoin(
      workoutPrograms,
      eq(workoutPrograms.id, programAssignments.programId),
    )
    .leftJoin(
      programWorkouts,
      eq(programWorkouts.programId, programAssignments.programId),
    )
    .where(
      and(
        eq(programAssignments.assignedBy, trainerId),
        eq(programAssignments.clientId, clientId),
        inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
      ),
    )
    .orderBy(
      asc(programAssignments.createdAt),
      asc(programAssignments.id),
      asc(programWorkouts.position),
    );
  const programmes = new Map<string, PlanProgramme>();
  for (const c of cycles) {
    const programme = programmes.get(c.programmeAssignmentId) ?? {
      programmeId: c.programmeId,
      programmeAssignmentId: c.programmeAssignmentId,
      name: c.name,
      ongoing: c.durationWeeks === null,
      cycle: [],
    };
    if (c.workoutId && !programme.cycle.includes(c.workoutId))
      programme.cycle.push(c.workoutId);
    programmes.set(c.programmeAssignmentId, programme);
  }

  const byLibrary = new Map<string, OpenWorkout[]>();
  for (const row of open)
    byLibrary.set(row.libraryWorkoutId, [
      ...(byLibrary.get(row.libraryWorkoutId) ?? []),
      row,
    ]);
  // An ongoing programme brings its workouts back even when none is open now.
  for (const p of programmes.values())
    if (p.ongoing)
      for (const id of p.cycle) if (!byLibrary.has(id)) byLibrary.set(id, []);

  const list = [...programmes.values()];
  const workouts = new Map<string, PlanWorkout>();
  for (const [libraryWorkoutId, own] of byLibrary) {
    const found = nextOf(libraryWorkoutId, own, versions);
    const programmeAssignmentId = (found.next ?? own[0])?.programmeAssignmentId;
    workouts.set(libraryWorkoutId, {
      libraryWorkoutId,
      ...found,
      open: own,
      programme:
        own.length > 0
          ? (programmes.get(programmeAssignmentId ?? "") ?? null)
          : (list.find(
              (p) => p.ongoing && p.cycle.includes(libraryWorkoutId),
            ) ?? null),
    });
  }
  return { programmes: list, versions, workouts };
}

/** The Library workout behind any id of this client's, old copies included. */
export async function libraryWorkoutIdOf(
  db: DbOrTx,
  trainerId: string,
  clientId: string,
  workoutId: string,
): Promise<string> {
  const [copy] = await db
    .select({ libraryWorkoutId: clientWorkouts.libraryWorkoutId })
    .from(clientWorkouts)
    .where(
      and(
        eq(clientWorkouts.workoutId, workoutId),
        eq(clientWorkouts.trainerId, trainerId),
        eq(clientWorkouts.clientId, clientId),
      ),
    )
    .limit(1);
  return copy?.libraryWorkoutId ?? workoutId;
}

export interface NamedClient {
  clientId: string;
  name: string;
}

/**
 * Which of this coach's clients a change to a Library workout reaches: those
 * with it still to do, or in an ongoing programme. A client whose open ones
 * are all their own version keeps it.
 */
export async function clientsUsing(
  db: DbOrTx,
  trainerId: string,
  libraryWorkoutId: string,
): Promise<{ changes: NamedClient[]; keepsOwn: NamedClient[] }> {
  const activeClient = and(
    eq(ptClientRelationships.trainerId, trainerId),
    eq(ptClientRelationships.status, "active"),
    eq(ptClientRelationships.isAiTrainer, false),
    isNull(profiles.deletedAt),
  );
  const open = await db
    .selectDistinct({
      clientId: workoutAssignments.clientId,
      workoutId: workoutAssignments.workoutId,
    })
    .from(workoutAssignments)
    .leftJoin(
      clientWorkouts,
      and(
        eq(clientWorkouts.workoutId, workoutAssignments.workoutId),
        eq(clientWorkouts.clientId, workoutAssignments.clientId),
      ),
    )
    .leftJoin(
      programAssignments,
      eq(programAssignments.id, workoutAssignments.programAssignmentId),
    )
    .where(
      and(
        eq(workoutAssignments.trainerId, trainerId),
        eq(workoutAssignments.status, "assigned"),
        or(
          eq(workoutAssignments.workoutId, libraryWorkoutId),
          eq(clientWorkouts.libraryWorkoutId, libraryWorkoutId),
        ),
        liveRow,
      ),
    );
  const ongoing = await db
    .selectDistinct({ clientId: programAssignments.clientId })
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
        eq(programAssignments.assignedBy, trainerId),
        inArray(programAssignments.status, [...LIVE_ASSIGNMENT_STATUSES]),
        isNull(workoutPrograms.durationWeeks),
        eq(programWorkouts.workoutId, libraryWorkoutId),
      ),
    );
  const own = await db
    .select({ clientId: clientWorkouts.clientId })
    .from(clientWorkouts)
    .where(
      and(
        eq(clientWorkouts.trainerId, trainerId),
        eq(clientWorkouts.libraryWorkoutId, libraryWorkoutId),
        eq(clientWorkouts.scope, "ongoing"),
      ),
    );
  const hasOwn = new Set(own.map((o) => o.clientId));
  const using = new Set([...open, ...ongoing].map((r) => r.clientId));
  const changed = new Set([
    ...open
      .filter((r) => r.workoutId === libraryWorkoutId)
      .map((r) => r.clientId),
    ...ongoing.map((r) => r.clientId).filter((id) => !hasOwn.has(id)),
  ]);
  if (using.size === 0) return { changes: [], keepsOwn: [] };
  const people = await db
    .select({ clientId: profiles.id, name: profiles.fullName })
    .from(ptClientRelationships)
    .innerJoin(profiles, eq(profiles.id, ptClientRelationships.clientId))
    .where(and(activeClient, inArray(profiles.id, [...using])))
    .orderBy(asc(profiles.fullName), asc(profiles.id));
  const named = people.map((p) => ({ ...p, name: p.name ?? "" }));
  return {
    changes: named.filter((p) => changed.has(p.clientId)),
    keepsOwn: named.filter((p) => !changed.has(p.clientId)),
  };
}
