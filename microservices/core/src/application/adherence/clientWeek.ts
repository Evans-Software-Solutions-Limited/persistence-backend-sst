import {
  and,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  chatChannels,
  coachEvents,
  coachFormRequests,
  coachFormResponses,
  coachForms,
  programAssignments,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { CoachScope } from "../relationships/resolveCoachScope";
import { LATE_WINDOW_MS } from "../coaching/forms/generators";
import {
  loadNextWorkouts,
  loadSequenceProgress,
} from "../programs/sequenceProgress";
import type { AdherenceReport } from "./computeAdherence";
import { habitOnTrack, loadHabitSubjects } from "./habitsOnTrack";

/**
 * PER-222 (canvas C10f web, C10m iPhone): the rest of a client's "This week"
 * band, beside the training and calories figures of the one adherence
 * calculation (PER-114). Computed here once, server-side, and read by both
 * platforms: the client detail's `last7Days` (iPhone) and the 7-day
 * adherence route's `week` (web).
 *
 * "This week" is the rolling last 7 days, like every other coach number.
 * Every read is scoped to the caller (`trainer_id`) and the client's CURRENT
 * relationship, so a co-coach's forms, messages or programmes never show.
 *
 *  - `nextWorkout`: Next of the newest live `sequence` programme this coach
 *    assigned (programme order, never a date). null with none, or when the
 *    programme is dated.
 *  - `checkIn`: the newest weekly check-in (a `weekly` form request) sent in
 *    the window: done (answered; on time or late, reviewed or not), waiting
 *    (sent, not yet due) or missed (past due and unanswered). null when none
 *    was sent in the window.
 *  - `forms`: one-off and intake forms (`once`, `on_join`) the client still
 *    owes and can still answer (pending, or missed inside the late window).
 *  - `messages`: the client's messages in the window that the coach hasn't
 *    replied to (a coach message in the thread, recorded by the Stream
 *    webhook as `chat_channels.coach_replied_at`) or actioned from Today.
 *    null when the relationship has no chat channel.
 *  - `caloriesOnTrack`: the coach's own Calories habit for this client,
 *    judged by the same rule as Today's "Clients on track" (PER-223,
 *    `habitOnTrack`). null when calories aren't tracked, the coach set no
 *    Calories habit, or the habit or coaching doesn't cover the whole week.
 *    Nothing here invents a threshold.
 */

const DAY_MS = 86_400_000;
export const CLIENT_WEEK_DAYS = 7;

export type WeekCheckInState = "done" | "waiting" | "missed";

export interface WeekCheckIn {
  state: WeekCheckInState;
  formTitle: string;
  sentAt: string;
  dueAt: string | null;
  /** When it was answered; null unless `done`. */
  submittedAt: string | null;
  /** Answered after its due time. */
  late: boolean;
  /** The coach has reviewed the answer. */
  reviewed: boolean;
}

export interface WeekForms {
  outstanding: number;
  /** The newest outstanding form; null when none. */
  newest: { title: string; sentAt: string } | null;
}

export interface WeekMessages {
  /** Client messages in the window still waiting for the coach. */
  waiting: number;
  /** The oldest of them; null when none. */
  oldestAt: string | null;
}

export interface ClientWeek {
  nextWorkout: string | null;
  checkIn: WeekCheckIn | null;
  forms: WeekForms;
  messages: WeekMessages | null;
  caloriesOnTrack: boolean | null;
}

/** One form request (with its answer, if any), as the query returns it. */
export interface WeekFormRow {
  trigger: string;
  title: string;
  status: string;
  sentAt: Date;
  dueAt: Date | null;
  completedAt: Date | null;
  late: boolean;
  submittedAt: Date | null;
  reviewedAt: Date | null;
}

const ONE_OFF_TRIGGERS = ["once", "on_join"];

const newestFirst = (a: WeekFormRow, b: WeekFormRow) =>
  b.sentAt.getTime() - a.sentAt.getTime();

/** The newest weekly check-in sent in the window (pure). */
export function pickWeekCheckIn(
  rows: readonly WeekFormRow[],
  now: Date,
): WeekCheckIn | null {
  const since = now.getTime() - CLIENT_WEEK_DAYS * DAY_MS;
  const r = rows
    .filter(
      (x) =>
        x.trigger === "weekly" &&
        x.status !== "cancelled" &&
        x.sentAt.getTime() >= since &&
        x.sentAt.getTime() <= now.getTime(),
    )
    .sort(newestFirst)[0];
  if (!r) return null;
  const answeredAt =
    r.submittedAt ?? (r.status === "completed" ? r.completedAt : null);
  const missed =
    r.status === "missed" ||
    (r.status === "pending" && r.dueAt !== null && r.dueAt < now);
  const state: WeekCheckInState =
    answeredAt !== null ? "done" : missed ? "missed" : "waiting";
  return {
    state,
    formTitle: r.title,
    sentAt: r.sentAt.toISOString(),
    dueAt: r.dueAt ? r.dueAt.toISOString() : null,
    submittedAt: answeredAt ? answeredAt.toISOString() : null,
    late: answeredAt !== null && r.late,
    reviewed: r.reviewedAt !== null,
  };
}

/**
 * Whether the client still owes a one-off form and can answer it: pending,
 * or missed and still inside the 7-day late window (the athlete's own rule).
 */
function stillOwed(r: WeekFormRow, now: Date): boolean {
  if (r.submittedAt !== null) return false;
  const pastDue = r.dueAt !== null && r.dueAt < now;
  if (r.status === "pending" && !pastDue) return true;
  if (r.status !== "pending" && r.status !== "missed") return false;
  return (
    r.dueAt === null || now.getTime() <= r.dueAt.getTime() + LATE_WINDOW_MS
  );
}

/** Outstanding one-off and intake forms (pure). */
export function pickWeekForms(
  rows: readonly WeekFormRow[],
  now: Date,
): WeekForms {
  const owed = rows
    .filter((r) => ONE_OFF_TRIGGERS.includes(r.trigger) && stillOwed(r, now))
    .sort(newestFirst);
  const newest = owed[0];
  return {
    outstanding: owed.length,
    newest: newest
      ? { title: newest.title, sentAt: newest.sentAt.toISOString() }
      : null,
  };
}

// ─── Loading ────────────────────────────────────────────────────────────────

async function loadFormRows(
  scope: CoachScope,
  now: Date,
): Promise<WeekFormRow[]> {
  const since = new Date(now.getTime() - CLIENT_WEEK_DAYS * DAY_MS);
  const rows = await getDb()
    .select({
      trigger: coachFormRequests.trigger,
      title: coachForms.title,
      status: coachFormRequests.status,
      sentAt: coachFormRequests.sentAt,
      dueAt: coachFormRequests.dueAt,
      completedAt: coachFormRequests.completedAt,
      late: coachFormRequests.late,
      submittedAt: coachFormResponses.submittedAt,
      reviewedAt: coachFormResponses.reviewedAt,
    })
    .from(coachFormRequests)
    .innerJoin(coachForms, eq(coachForms.id, coachFormRequests.formId))
    .leftJoin(
      coachFormResponses,
      eq(coachFormResponses.requestId, coachFormRequests.id),
    )
    .where(
      and(
        eq(coachFormRequests.trainerId, scope.trainerId),
        eq(coachFormRequests.relationshipId, scope.relationshipId),
        ne(coachFormRequests.status, "cancelled"),
        or(
          and(
            eq(coachFormRequests.trigger, "weekly"),
            gte(coachFormRequests.sentAt, since),
          ),
          and(
            inArray(coachFormRequests.trigger, ONE_OFF_TRIGGERS),
            inArray(coachFormRequests.status, ["pending", "missed"]),
            isNull(coachFormResponses.id),
          ),
        ),
      ),
    );
  return rows;
}

async function loadMessages(
  scope: CoachScope,
  now: Date,
): Promise<WeekMessages | null> {
  const db = getDb();
  const channels = await db
    .select({ coachRepliedAt: chatChannels.coachRepliedAt })
    .from(chatChannels)
    .where(
      and(
        eq(chatChannels.relationshipId, scope.relationshipId),
        eq(chatChannels.trainerId, scope.trainerId),
      ),
    )
    .limit(1);
  const channel = channels[0];
  if (!channel) return null;
  const since = new Date(now.getTime() - CLIENT_WEEK_DAYS * DAY_MS);
  const rows = await db
    .select({
      n: sql<number>`count(*)::int`,
      oldest: sql<string | null>`min(${coachEvents.occurredAt})`,
    })
    .from(coachEvents)
    .where(
      and(
        eq(coachEvents.trainerId, scope.trainerId),
        eq(coachEvents.relationshipId, scope.relationshipId),
        eq(coachEvents.kind, "message_received"),
        gte(coachEvents.occurredAt, since),
        lte(coachEvents.occurredAt, now),
        isNull(coachEvents.actionedAt),
        channel.coachRepliedAt
          ? gt(coachEvents.occurredAt, channel.coachRepliedAt)
          : undefined,
      ),
    );
  // An aggregate without GROUP BY always returns one row.
  const row = rows[0]!;
  const waiting = Number(row.n);
  return {
    waiting,
    oldestAt:
      waiting > 0 && row.oldest ? new Date(row.oldest).toISOString() : null,
  };
}

async function loadNextWorkout(scope: CoachScope): Promise<string | null> {
  const db = getDb();
  const live = await db
    .select({ id: programAssignments.id })
    .from(programAssignments)
    .where(
      and(
        eq(programAssignments.assignedBy, scope.trainerId),
        eq(programAssignments.clientId, scope.clientId),
        inArray(programAssignments.status, ["assigned", "started"]),
        eq(programAssignments.scheduleMode, "sequence"),
      ),
    )
    .orderBy(
      desc(programAssignments.startDate),
      desc(programAssignments.createdAt),
    );
  if (live.length === 0) return null;
  const progress = await loadSequenceProgress(
    db,
    live.map((a) => a.id),
  );
  const nextId = live
    .map((a) => progress.get(a.id)?.nextAssignmentId ?? null)
    .find((id): id is string => id !== null);
  if (!nextId) return null;
  const next = await loadNextWorkouts(db, [nextId], { ongoing: true });
  return next.get(nextId)?.workoutName ?? null;
}

async function loadCaloriesOnTrack(
  scope: CoachScope,
  report: AdherenceReport,
  now: Date,
): Promise<boolean | null> {
  if (!report.calories) return null;
  const subjects = await loadHabitSubjects(scope.trainerId, now, [
    scope.clientId,
  ]);
  const subject = subjects.find((s) => s.clientId === scope.clientId);
  if (!subject) return null;
  for (const h of subject.habits) {
    if (h.category !== "calories") continue;
    const verdict = habitOnTrack(subject, h, now);
    if (verdict !== null) return verdict;
  }
  return null;
}

/** The band's other areas for one client (see the file comment). */
export async function loadClientWeek(
  scope: CoachScope,
  report: AdherenceReport,
  now: Date = new Date(),
): Promise<ClientWeek> {
  const [formRows, messages, nextWorkout, caloriesOnTrack] = await Promise.all([
    loadFormRows(scope, now),
    loadMessages(scope, now),
    loadNextWorkout(scope),
    loadCaloriesOnTrack(scope, report, now),
  ]);
  return {
    nextWorkout,
    checkIn: pickWeekCheckIn(formRows, now),
    forms: pickWeekForms(formRows, now),
    messages,
    caloriesOnTrack,
  };
}

/**
 * `loadClientWeek`, or null when any read fails: the band's extra areas are
 * left out and training and calories still show (as Today's This week panel
 * does when its counts fail).
 */
export async function safeClientWeek(
  scope: CoachScope,
  report: AdherenceReport,
  now: Date = new Date(),
): Promise<ClientWeek | null> {
  try {
    return await loadClientWeek(scope, report, now);
  } catch (err) {
    console.error("[client-week] This week band failed", {
      trainerId: scope.trainerId,
      clientId: scope.clientId,
      err,
    });
    return null;
  }
}
