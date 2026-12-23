import { t } from "@persistence/i18n";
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
 * plus the workouts this phone finished since those rows were requested.
 * The server wins on refresh (a refreshed read is newer than those
 * workouts).
 * Dated (older, 1.2.0) assignments and single workouts are left as they
 * are, and still show as today.
 */

/** A workout this phone finished (from the training log). */
export type LocalCompletion = {
  /** The session id; `local-…` until the server has it. */
  id: string;
  workoutId: string | null;
  completedAt: string | null;
  /**
   * When the sync layer renamed the session from `local-…` to its server
   * id (`noteSessionSynced`), if it did so in this app run. A read
   * requested before then can't include it, however early the workout
   * finished (Inspector Brad, #598).
   */
  syncedAt?: string | null;
  /**
   * When its `POST /sessions/record` left the phone. A read sent between
   * this and `syncedAt` may or may not include the workout (#598).
   */
  syncSentAt?: string | null;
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
 * True when a finished workout isn't in the server read yet: it hasn't
 * reached the server at all, it reached the server after the read was
 * requested, or it was finished after the read was requested. `readAt` is
 * when the read was SENT: a read sent before the sync can't include the
 * workout, however late its answer arrives.
 */
export function isNewerThanRead(
  done: LocalCompletion,
  readAt: string | null,
): boolean {
  if (!done.workoutId || !done.completedAt) return false;
  if (done.id.startsWith("local-")) return true;
  if (!readAt) return false;
  // `>=`: a read sent in the same millisecond as the sync may have reached
  // the server first, so it can't be known to include the workout. Such a
  // read is also unsettled (`isUnsettledRead`), so a later one follows.
  if (done.syncedAt && Date.parse(done.syncedAt) >= Date.parse(readAt))
    return true;
  return Date.parse(done.completedAt) > Date.parse(readAt);
}

/**
 * When sessions reached the server, recorded by the sync layer at the
 * moment it renames a `local-…` session to its server id, whether or not
 * any screen is showing (app lifetime). A session synced in an earlier run
 * has no time and is judged by when it finished: every read since then was
 * requested after it synced.
 */
const sessionSyncs = new Map<string, { at: string; sentAt: string | null }>();

/**
 * The sync layer's note that `serverId` just reached the server; `sentAt`
 * is when its POST left the phone.
 */
export function noteSessionSynced(
  serverId: string,
  {
    sentAt = null,
    at = new Date().toISOString(),
  }: { sentAt?: string | null; at?: string } = {},
): void {
  if (!sessionSyncs.has(serverId)) sessionSyncs.set(serverId, { at, sentAt });
}

/**
 * When a session's POST FIRST left the phone, kept across replays: an
 * earlier attempt may have saved it on the server and only lost its
 * response (#598). A replay with no note from this run (the app restarted)
 * counts from when the session was queued. Returns the time to use.
 */
const sessionDispatches = new Map<string, string>();
export function noteSessionDispatched(
  localId: string,
  at: string,
  { replay, queuedAt }: { replay: boolean; queuedAt: string },
): string {
  const first =
    sessionDispatches.get(localId) ?? (replay ? utcIso(queuedAt) : at);
  sessionDispatches.set(localId, first);
  return first;
}

/**
 * The sync queue's `created_at` is SQLite's `datetime('now')`: UTC text
 * with no zone ("2026-11-30 09:00:00"), which `Date.parse` reads as local
 * time. Normalise it to ISO UTC; ISO input passes through.
 */
function utcIso(ts: string): string {
  return /[TZ]/.test(ts) ? ts : `${ts.replace(" ", "T")}Z`;
}

/** `sessions` with `syncedAt` filled in from the sync layer's notes. */
export function withSyncTimes(
  sessions: readonly LocalCompletion[],
): LocalCompletion[] {
  return sessions.map((s) => {
    const sync = sessionSyncs.get(s.id);
    return sync ? { ...s, syncedAt: sync.at, syncSentAt: sync.sentAt } : s;
  });
}

/**
 * True when the read was sent while a finished workout's POST was in
 * flight: the server may have handled the read before or after it saved
 * the workout, so the rows can't say whether Next already moved. Time
 * can't settle it; a read sent after the sync can, so the caller reads
 * again (Inspector Brad, #598).
 */
export function isUnsettledRead(
  finished: readonly LocalCompletion[],
  readAt: string | null,
): boolean {
  if (!readAt) return false;
  const read = Date.parse(readAt);
  return finished.some(
    (f) =>
      !!f.workoutId &&
      !!f.syncSentAt &&
      !!f.syncedAt &&
      Date.parse(f.syncSentAt) <= read &&
      // A read in the same millisecond as the sync is unsettled too
      // (`isNewerThanRead` counts the workout until a later read).
      read <= Date.parse(f.syncedAt),
  );
}

/** When each read (a response object) was requested. */
const readsSent = new WeakMap<object, string>();

/** Record that `read` came from a request sent at `at`. */
export function noteReadSent(read: object, at: string): void {
  readsSent.set(read, at);
}

/** When `read` was requested, if its fetch noted it. */
export function readSentAt(read: object): string | null {
  return readsSent.get(read) ?? null;
}

/**
 * When the cached Home payload's request was sent, per user. Set by each
 * writer of the cache as it writes, so it always matches the cached copy.
 */
const homeReadsSent = new Map<string, string>();

/** `null` when the write's request time isn't known: the cache age stands. */
export function noteHomeReadSent(userId: string, at: string | null): void {
  if (at) homeReadsSent.set(userId, at);
  else homeReadsSent.delete(userId);
}

export function homeReadSentAt(userId: string): string | null {
  return homeReadsSent.get(userId) ?? null;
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

/**
 * Whether every workout in a programme with no dates is done. `fullOrder` is
 * true when `inOrder` came from every open workout (the coach's relationship
 * read, under the server's per-coach cap): an empty list then means all done,
 * even when the read still names a Next that this phone has since finished
 * offline. A cut-off read, or the cached Home payload (Next only), can't say.
 */
export function programmeAllDone(
  programme: ActiveProgramme | null,
  inOrder: readonly TodaysTrainingItem[],
  fullOrder: boolean,
): boolean {
  return (
    programme !== null &&
    isSequenceProgramme(programme) &&
    inOrder.length === 0 &&
    (fullOrder || programme.nextAssignmentId === null)
  );
}

/** "7 exercises · about 55 min" style meta for a row ("about 55 min"). */
export function minutesLabel(minutes: number | null): string | null {
  return minutes ? t("train:workout.aboutMinutes", { number: minutes }) : null;
}
