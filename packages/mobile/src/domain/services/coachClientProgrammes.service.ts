import type {
  ProgramAssignmentEntry,
  ProgramDetail,
} from "@/domain/models/program";
import type { CoachClientAssignment } from "@/domain/ports/api.port";

/**
 * C3.1 Programmes on iPhone (PER-140): the client's programmes from this
 * coach, each listing its workouts in programme order with Next, and the
 * single workouts. No weekdays or start dates (product rule, 17–18 Nov):
 * "Week 6 of 12 · 4 a week · workout 22 of 48", and each workout reads
 * Done, Next or nothing. A dated (1.2.0) assignment keeps its calendar week
 * and shows no Next.
 *
 * Built from existing reads only: the coach's programme list, each live
 * programme's detail (its workouts and its clients, with `next` for a
 * sequence assignment, PER-152) and the client's open workout assignments.
 */

const LIVE = new Set(["assigned", "started"]);

export type ProgrammeWorkoutState = "done" | "next" | "later";

export type ClientProgrammeWorkout = {
  /** Stable key (the programme slot's row id). */
  key: string;
  workoutId: string;
  name: string;
  estimatedDurationMinutes: number | null;
  /** Only for a sequence programme; null for a dated one. */
  state: ProgrammeWorkoutState | null;
};

export type ClientProgramme = {
  programmeId: string;
  assignmentId: string;
  name: string;
  /** "Week 6 of 12 · 4 a week · workout 22 of 48". */
  line: string;
  sequence: boolean;
  /** Next's workout, or null (dated, or every workout done). */
  nextWorkoutId: string | null;
  workouts: ClientProgrammeWorkout[];
};

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** The client's live assignment on a programme, if any. */
export function clientAssignment(
  detail: ProgramDetail,
  clientId: string,
): ProgramAssignmentEntry | null {
  return (
    detail.assignments.find(
      (a) => a.clientId === clientId && LIVE.has(a.status),
    ) ?? null
  );
}

/** The programme's summary line, with no dates. */
export function programmeLine(
  detail: Pick<ProgramDetail, "daysPerWeek" | "durationWeeks" | "workouts">,
  a: ProgramAssignmentEntry,
): string {
  const sequence = a.scheduleMode === "sequence";
  const w = a.weekOfProgramme ?? {
    week: a.currentWeek,
    of: detail.durationWeeks,
  };
  const parts = [
    w.of === null ? `Week ${w.week}` : `Week ${w.week} of ${w.of}`,
    `${detail.daysPerWeek} a week`,
  ];
  if (sequence && a.next) {
    parts.push(
      a.next.of === null
        ? `workout ${a.next.number}`
        : `workout ${a.next.number} of ${a.next.of}`,
    );
  } else if (sequence) {
    parts.push("all workouts done");
  } else {
    parts.push(plural(detail.workouts.length, "workout", "workouts"));
  }
  return parts.join(" · ");
}

/**
 * Each workout's state in the current round. Next is the lowest workout not
 * done, so every workout before it in the round is done; the ones after it
 * read nothing (they may be done out of order).
 */
export function workoutStates(
  cycleLength: number,
  a: ProgramAssignmentEntry,
): ProgrammeWorkoutState[] | null {
  if (a.scheduleMode !== "sequence") return null;
  if (!a.next) return Array.from({ length: cycleLength }, () => "done");
  const at = (a.next.number - 1) % Math.max(cycleLength, 1);
  return Array.from({ length: cycleLength }, (_, i) =>
    i < at ? "done" : i === at ? "next" : "later",
  );
}

/** The client's programmes, in the order the coach's list gives them. */
export function clientProgrammes(
  details: readonly ProgramDetail[],
  clientId: string,
): ClientProgramme[] {
  const out: ClientProgramme[] = [];
  for (const d of details) {
    const a = clientAssignment(d, clientId);
    if (!a) continue;
    const ordered = [...d.workouts].sort((x, y) => x.position - y.position);
    const states = workoutStates(ordered.length, a);
    out.push({
      programmeId: d.id,
      assignmentId: a.id,
      name: d.name,
      line: programmeLine(d, a),
      sequence: a.scheduleMode === "sequence",
      nextWorkoutId: a.next?.workoutId ?? null,
      workouts: ordered.map((w, i) => ({
        key: w.id,
        workoutId: w.workoutId,
        name: w.name,
        estimatedDurationMinutes: w.estimatedDurationMinutes,
        state: states ? states[i]! : null,
      })),
    });
  }
  return out;
}

/** Single workouts: open assignments that aren't part of a programme. */
export function singleWorkouts(
  open: readonly CoachClientAssignment[],
): CoachClientAssignment[] {
  return open.filter((a) => !a.isProgrammeOccurrence);
}

/** "about 50 min · Next" for a programme workout. */
export function workoutMeta(w: ClientProgrammeWorkout): string {
  return [
    w.estimatedDurationMinutes ? `about ${w.estimatedDurationMinutes} min` : "",
    w.state === "done" ? "Done" : w.state === "next" ? "Next" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * "Single workout · Any time"; an older dated one keeps its date
 * ("Single workout · due 3 Dec").
 */
export function singleWorkoutMeta(a: CoachClientAssignment): string {
  if (!a.dueDate) return "Single workout · Any time";
  const d = new Date(`${a.dueDate}T00:00:00Z`);
  const label = Number.isNaN(d.getTime())
    ? a.dueDate
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
  return `Single workout · due ${label}`;
}

/** "Assigned · 2 programmes, 1 workout" (C3.1 heading). */
export function assignedLine(programmes: number, workouts: number): string {
  return `Assigned · ${plural(programmes, "programme", "programmes")}, ${plural(workouts, "workout", "workouts")}`;
}
