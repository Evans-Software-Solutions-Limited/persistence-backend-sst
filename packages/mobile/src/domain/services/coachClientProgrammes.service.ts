import { currentLanguage, formatDate, t } from "@persistence/i18n";
import type {
  ProgramAssignmentEntry,
  ProgramDetail,
} from "@/domain/models/program";
import type { CoachClientAssignment } from "@/domain/ports/api.port";

/**
 * C3.1 Programmes on iPhone (PER-140): the client's programmes from this
 * coach, each listing its workouts in programme order with Next, and the
 * single workouts. No weekdays or dates (Brad, 3 Dec: there are no dates on
 * assigned programme work): PER-191 follows C3.1b's
 * "Week 6 of 12 · 4 a week · 4 workouts" without its "ends 7 Dec", and each
 * workout reads "6 exercises · ~50 min" with Done (or "Done · record"), Next
 * or nothing, without the canvas's days and times. A dated (1.2.0)
 * assignment keeps its calendar week and shows no Next.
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
  /** PER-191: exercises in the workout; null from an older API. */
  exerciseCount: number | null;
  /** Only for a sequence programme; null for a dated one. */
  state: ProgrammeWorkoutState | null;
  /**
   * PER-191: this round's slot, `assignmentId:sequenceIndex` (see
   * `slotKey`), matched to the session that completed it for
   * "Done · record". Null for a dated programme.
   */
  slot: string | null;
};

export type ClientProgramme = {
  programmeId: string;
  assignmentId: string;
  name: string;
  /** "Week 6 of 12 · 4 a week · 4 workouts". */
  line: string;
  sequence: boolean;
  /** Next's workout, or null (dated, or every workout done). */
  nextWorkoutId: string | null;
  workouts: ClientProgrammeWorkout[];
};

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

/**
 * The programme's summary line (C3.1b), with no dates: "Week 6 of 12 ·
 * 4 a week · 4 workouts" (the canvas's "ends 7 Dec" is left out).
 */
export function programmeLine(
  detail: Pick<ProgramDetail, "daysPerWeek" | "durationWeeks" | "workouts">,
  a: ProgramAssignmentEntry,
): string {
  const w = a.weekOfProgramme ?? {
    week: a.currentWeek,
    of: detail.durationWeeks,
  };
  return [
    w.of === null
      ? t("coachTools:programme.week", { week: w.week })
      : t("coachTools:programme.weekOf", { week: w.week, total: w.of }),
    t("coachTools:programme.aWeek", { number: detail.daysPerWeek }),
    t("coachTools:count.workouts", { count: detail.workouts.length }),
  ].join(" · ");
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

/** A sequence programme slot's key: the assignment and its 0-based position. */
export function slotKey(assignmentId: string, sequenceIndex: number): string {
  return `${assignmentId}:${sequenceIndex}`;
}

/**
 * The sequence index of the current round's first workout. The round is
 * Next's; with every workout done it's the last round of a finite
 * programme. Null for a dated assignment or when there's no round to name.
 */
export function roundStart(
  detail: Pick<ProgramDetail, "daysPerWeek" | "durationWeeks">,
  cycleLength: number,
  a: ProgramAssignmentEntry,
): number | null {
  if (a.scheduleMode !== "sequence" || cycleLength < 1) return null;
  const last = a.next
    ? a.next.number - 1
    : detail.durationWeeks !== null
      ? detail.durationWeeks * detail.daysPerWeek - 1
      : null;
  if (last === null || last < 0) return null;
  return last - (last % cycleLength);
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
    const start = roundStart(d, ordered.length, a);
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
        exerciseCount: w.exerciseCount ?? null,
        state: states ? states[i]! : null,
        slot: start === null ? null : slotKey(a.id, start + i),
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

/** C3.1b's grey part: "6 exercises · ~50 min". */
export function workoutMeta(
  w: Pick<ClientProgrammeWorkout, "exerciseCount" | "estimatedDurationMinutes">,
): string {
  return [
    w.exerciseCount
      ? t("coachTools:count.exercises", { count: w.exerciseCount })
      : "",
    w.estimatedDurationMinutes
      ? t("coachTools:common.minutesAbout", {
          number: w.estimatedDurationMinutes,
        })
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export type WorkoutStatus = {
  /** "Done", "Done · record" or "Next". */
  text: string;
  /** The canvas colour: green Done, gold record, violet Next. */
  tone: "done" | "record" | "next";
};

/**
 * C3.1b's coloured part, with no day or time: Done (gold "Done · record"
 * when the session that completed this round's slot set a record), Next,
 * or nothing.
 */
export function workoutStatus(
  w: Pick<ClientProgrammeWorkout, "state" | "slot">,
  recordSlots: ReadonlySet<string> = new Set(),
): WorkoutStatus | null {
  if (w.state === "next") {
    return { text: t("coachTools:programme.next"), tone: "next" };
  }
  if (w.state !== "done") return null;
  return w.slot !== null && recordSlots.has(w.slot)
    ? { text: t("coachTools:programme.doneRecord"), tone: "record" }
    : { text: t("coachTools:programme.done"), tone: "done" };
}

/**
 * The programme slots whose completing session in the last 7 days set a
 * record (the training week's sessions, PER-159; `programmeSlot` from
 * PER-191), as `slotKey`s. A session that completed no slot tags nothing.
 */
export function recordSlots(
  sessions: readonly {
    programmeSlot?: { assignmentId: string; sequenceIndex: number } | null;
    record: boolean;
  }[],
): Set<string> {
  return new Set(
    sessions.flatMap((s) =>
      s.record && s.programmeSlot
        ? [slotKey(s.programmeSlot.assignmentId, s.programmeSlot.sequenceIndex)]
        : [],
    ),
  );
}

/**
 * "Single workout · Any time"; an older dated one keeps its date
 * ("Single workout · due 3 Dec").
 */
export function singleWorkoutMeta(a: CoachClientAssignment): string {
  if (!a.dueDate) return t("coachTools:programme.singleAnyTime");
  const d = new Date(`${a.dueDate}T00:00:00Z`);
  const label = Number.isNaN(d.getTime())
    ? a.dueDate
    : formatDate(d, currentLanguage(), {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
  return t("coachTools:programme.singleDue", { date: label });
}

/** "Assigned · 2 programmes, 1 workout" (C3.1 heading). */
export function assignedLine(programmes: number, workouts: number): string {
  return t("coachTools:programme.assignedLine", {
    programmes: t("coachTools:count.programmes", { count: programmes }),
    workouts: t("coachTools:count.workouts", { count: workouts }),
  });
}
