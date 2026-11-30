import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";

/**
 * Programmes in order with Next (PER-140, design G part 2). A `sequence`
 * programme has no dates: its workouts carry `sequenceIndex`, and Next is
 * the lowest one not yet done. Doing them out of order is fine.
 *
 * Next moves on immediately offline: it's worked out from the cached rows
 * plus the workouts this phone finished since those rows were read. The
 * server wins on refresh (a refreshed read is newer than those workouts).
 * Dated (older, 1.2.0) assignments and single workouts are left as they
 * are, and still show as today.
 */

/** A workout this phone finished (from the training log). */
export type LocalCompletion = {
  /** The session id; `local-…` until the server has it. */
  id: string;
  workoutId: string | null;
  completedAt: string | null;
};

export type ProgrammeOrder = {
  /** The programme's open workouts in order; the first is Next. */
  inOrder: TodaysTrainingItem[];
  /** Dated and single workouts, unchanged and in their own order. */
  others: TodaysTrainingItem[];
};

const isSequence = (i: TodaysTrainingItem) =>
  typeof i.sequenceIndex === "number";

/**
 * True when a finished workout isn't in the server read yet: it was
 * finished after the read, or it hasn't reached the server at all.
 */
export function isNewerThanRead(
  done: LocalCompletion,
  readAt: string | null,
): boolean {
  if (!done.workoutId || !done.completedAt) return false;
  if (done.id.startsWith("local-")) return true;
  if (!readAt) return false;
  return Date.parse(done.completedAt) > Date.parse(readAt);
}

/**
 * The row a finished workout completes, mirroring the server's
 * `linkCompletedSession`: a dated row due today or earlier, then the
 * programme's lowest open row of that workout, then a future dated row,
 * then a single (undated) workout.
 */
function rowCompletedBy(
  rows: readonly TodaysTrainingItem[],
  workoutId: string,
  todayISO: string,
): TodaysTrainingItem | undefined {
  const mine = rows.filter((r) => r.workoutId === workoutId);
  const rank = (r: TodaysTrainingItem) =>
    r.dueDate !== null && r.dueDate <= todayISO
      ? 0
      : isSequence(r)
        ? 1
        : r.dueDate !== null
          ? 2
          : 3;
  return [...mine].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
      (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0),
  )[0];
}

/**
 * Split Train's rows into the programme in order (Next first) and the rest,
 * after taking off what this phone finished since `readAt`.
 */
export function programmeOrder(
  rows: readonly TodaysTrainingItem[],
  finished: readonly LocalCompletion[],
  readAt: string | null,
  todayISO: string,
): ProgrammeOrder {
  let open = [...rows];
  const newer = finished
    .filter((f) => isNewerThanRead(f, readAt))
    .sort((a, b) => (a.completedAt ?? "").localeCompare(b.completedAt ?? ""));
  for (const done of newer) {
    const row = rowCompletedBy(open, done.workoutId!, todayISO);
    if (row) open = open.filter((r) => r !== row);
  }
  return {
    inOrder: open
      .filter(isSequence)
      .sort((a, b) => a.sequenceIndex! - b.sequenceIndex!),
    others: open.filter((r) => !isSequence(r)),
  };
}

/** True for a programme with no dates (programme order with Next). */
export function isSequenceProgramme(
  p: Pick<ActiveProgramme, "scheduleMode"> | null | undefined,
): boolean {
  return p?.scheduleMode === "sequence";
}

/**
 * "week 6 of 12" for the programme card. A sequence programme's week
 * follows Next (`weekOfProgramme`); a dated one keeps its calendar week.
 */
export function programmeWeek(p: ActiveProgramme): {
  week: number;
  of: number | null;
} {
  if (isSequenceProgramme(p) && p.weekOfProgramme) return p.weekOfProgramme;
  return { week: p.week, of: p.totalWeeks };
}

/** "7 exercises · about 55 min" style meta for a row ("about 55 min"). */
export function minutesLabel(minutes: number | null): string | null {
  return minutes ? `about ${minutes} min` : null;
}
