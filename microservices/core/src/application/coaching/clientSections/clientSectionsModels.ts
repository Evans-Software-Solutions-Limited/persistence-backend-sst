import type { WorkoutChange } from "../../clientWorkouts/planDiff";
import {
  sessionTotals,
  windowTotals,
  type TrainingSession,
} from "@persistence/training-metrics";
import { addDaysISO, localDateISO } from "../../streaks/period";
import type { WindowRecord } from "../../training/trainingReadRepository";

/**
 * PER-159: pure response builders for the coach's client Overview (C3) and
 * Training tab (C3.1) sections that had no read yet: the last 7 days of
 * training, habits over 7 days and the coach's changes to the client's
 * training. The handlers do the scope check and the reads.
 */

export type LocalWindow = { from: string; to: string };

/** The last 7 local days, today included. */
export function lastSevenDays(now: Date, tz: string): LocalWindow {
  return lastDays(now, tz, 7);
}

/** The last `n` local days, today included (PER-218: 28 for Habits). */
export function lastDays(now: Date, tz: string, n: number): LocalWindow {
  const to = localDateISO(now, tz);
  return { from: addDaysISO(to, -(n - 1)), to };
}

/** Every local day in the window, oldest first. */
export function windowDays(w: LocalWindow): string[] {
  const out: string[] = [];
  for (let d = w.from; d <= w.to; d = addDaysISO(d, 1)) out.push(d);
  return out;
}

// ─── Training · last 7 days (C3) / Last 7 days (C3.1) ────────────────────────

/**
 * `GET /trainers/me/clients/:clientId/training-week`.
 *
 * - **days**: each of the 7 local days, oldest first, with the workouts that
 *   started on it and the day's first record (the canvas week strip:
 *   "Tue · Lower A · Squat 142.5").
 * - **sessions**: the workouts, newest first, with length, volume, completed
 *   sets, whether a record was set in it, the workout it ran and the
 *   sequence programme slot of this coach's it completed (PER-191).
 * - **totals** and **prs** for the window; **sessionsTarget** is the
 *   sessions-per-week target THIS coach set (C3.9), or null.
 */
/** PER-191: a sequence programme slot a session completed. */
export type ProgrammeSlot = {
  /** The programme assignment (the client's, from this coach). */
  assignmentId: string;
  /** 0-based position in programme order. */
  sequenceIndex: number;
};

export function trainingWeekModel(p: {
  window: LocalWindow;
  timezone: string;
  sessions: readonly (TrainingSession & { workoutId?: string | null })[];
  /** PER-191: the programme slot each session completed, by session id. */
  programmeSlots?: ReadonlyMap<string, ProgrammeSlot>;
  records: readonly WindowRecord[];
  sessionsTarget: number | null;
  asOf: string;
}) {
  const dayOf = (iso: string) => localDateISO(new Date(iso), p.timezone);
  const inWindow = p.sessions.filter((s) => {
    const d = dayOf(s.startedAt);
    return d >= p.window.from && d <= p.window.to;
  });
  const records = p.records.filter((r) => {
    const d = dayOf(r.achievedAt);
    return d >= p.window.from && d <= p.window.to;
  });
  const recordSessions = new Set(
    records.flatMap((r) => (r.sessionId ? [r.sessionId] : [])),
  );
  const recordLine = (r: WindowRecord) => ({
    exerciseName: r.exerciseName,
    recordType: r.recordType,
    value: r.value,
  });

  const days = windowDays(p.window).map((date) => {
    const daySessions = inWindow.filter((s) => dayOf(s.startedAt) === date);
    // Records come newest first; the strip shows the day's earliest one.
    const dayRecords = records.filter((r) => dayOf(r.achievedAt) === date);
    const first = dayRecords[dayRecords.length - 1];
    return {
      date,
      sessions: daySessions.map((s) => ({ id: s.id, name: s.name })),
      record: first ? recordLine(first) : null,
    };
  });

  const sessions = [...inWindow]
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .map((s) => {
      const t = sessionTotals(s);
      return {
        id: s.id,
        // PER-191: the workout it ran, so C3.1b can tag "Done · record".
        workoutId: s.workoutId ?? null,
        // PER-191: the slot it completed, so the tag lands on that slot only.
        programmeSlot: p.programmeSlots?.get(s.id) ?? null,
        name: s.name,
        date: dayOf(s.startedAt),
        startedAt: s.startedAt,
        durationSeconds: t.durationSeconds,
        volumeKg: Math.round(t.volumeKg * 10) / 10,
        sets: t.sets,
        record: recordSessions.has(s.id),
      };
    });

  const totals = windowTotals(inWindow);
  return {
    timezone: p.timezone,
    from: p.window.from,
    to: p.window.to,
    days,
    sessions,
    totals: { ...totals, volumeKg: Math.round(totals.volumeKg * 10) / 10 },
    prs: records.length,
    sessionsTarget: p.sessionsTarget,
    asOf: p.asOf,
  };
}

// ─── Habits · 7 days (C3) ────────────────────────────────────────────────────

export type HabitConfigRow = {
  goalId: string;
  category: string | null;
  label: string | null;
  targetValue: string | number | null;
  unit: string | null;
  /** PER-218: "daily" or "weekly". */
  period?: string | null;
  /** PER-218: the coach who set the habit; null when the client did. */
  assignedByUserId?: string | null;
  /**
   * The server's completion rule. `count` (Gym) habits never write
   * habit_completions: they are scored from completed workout sessions.
   */
  completionRule?: string | null;
};

export type HabitCompletionRow = {
  goalId: string;
  /** The client's local day (YYYY-MM-DD, or a Date from the driver). */
  day: string | Date;
};

const isoDay = (v: string | Date): string =>
  v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);

/**
 * `GET /trainers/me/clients/:clientId/habits-week`: each active habit the
 * client has (calories left out: that's Nutrition), its target, and the days
 * in the window (the last 7, or the last 28 for the Habits tab) with a
 * completion — the same "done that day" rule History uses. Habits keep the
 * order they were read in. `setByYou` is true when the calling coach set
 * the habit (C3.5c "Set by you").
 *
 * A `count` habit (Gym) is done on a day the client completed a workout
 * session, read in the client's time zone: the same source the habit
 * streak's `weekMet` and the coach's habits-on-track use for Gym. It also
 * carries `sessions`, the completed sessions on each day, because `weekMet`
 * counts sessions (two on one day count twice), not days.
 */
export function habitsWeekModel(p: {
  window: LocalWindow;
  configs: readonly HabitConfigRow[];
  completions: readonly HabitCompletionRow[];
  asOf: string;
  /** The calling coach, for `setByYou`. */
  trainerId?: string;
  /** When the client completed workout sessions (for `count` habits). */
  gymSessions?: readonly Date[];
  /** The client's time zone, to read `gymSessions` as local days. */
  timeZone?: string;
}) {
  const daysList = windowDays(p.window);
  const gymCount = new Map<string, number>();
  for (const at of p.gymSessions ?? []) {
    const day = localDateISO(at, p.timeZone ?? "UTC");
    if (day >= p.window.from && day <= p.window.to)
      gymCount.set(day, (gymCount.get(day) ?? 0) + 1);
  }
  const gymDays = new Set(gymCount.keys());
  const doneBy = new Map<string, Set<string>>();
  for (const c of p.completions) {
    const day = isoDay(c.day);
    if (day < p.window.from || day > p.window.to) continue;
    const set = doneBy.get(c.goalId) ?? new Set<string>();
    set.add(day);
    doneBy.set(c.goalId, set);
  }
  const habits = p.configs
    .filter((c) => c.category !== "calories")
    .map((c) => {
      const done =
        c.completionRule === "count"
          ? gymDays
          : (doneBy.get(c.goalId) ?? new Set<string>());
      const target = c.targetValue == null ? null : Number(c.targetValue);
      return {
        goalId: c.goalId,
        category: c.category ?? "",
        label: c.label?.trim() || "Habit",
        targetValue: target != null && Number.isFinite(target) ? target : null,
        unit: c.unit ?? "",
        period: c.period === "weekly" ? "weekly" : "daily",
        setByYou: p.trainerId != null && c.assignedByUserId === p.trainerId,
        daysDone: done.size,
        days: daysList.map((d) => done.has(d)),
        ...(c.completionRule === "count"
          ? { sessions: daysList.map((d) => gymCount.get(d) ?? 0) }
          : {}),
      };
    });
  return {
    from: p.window.from,
    to: p.window.to,
    habits,
    asOf: p.asOf,
  };
}

// ─── Coach changes (C3.1) ────────────────────────────────────────────────────

export type CoachChangeKind =
  | "programme_added"
  | "workout_added"
  | "workout_swapped"
  | "workout_removed";

export type CoachChangeRow = {
  kind: CoachChangeKind;
  at: Date | string;
  /** The programme or workout added or removed; the workout swapped in. */
  name: string | null;
  /** The workout swapped out. */
  fromName?: string | null;
  /** PER-262: a change inside a workout; `name` is then for older apps. */
  workoutName?: string;
  changes?: WorkoutChange[];
};

/**
 * A change made on the workout itself (PER-262), from its audit row; null for
 * the older kind, where one workout replaced another. Apps from before it show
 * "from → name", so those are the first swap's exercises, else the workout.
 */
export function workoutChangeOf(
  payload: Record<string, unknown>,
): Pick<
  CoachChangeRow,
  "name" | "fromName" | "workoutName" | "changes"
> | null {
  const { workoutName, changes } = payload;
  if (typeof workoutName !== "string" || !Array.isArray(changes)) return null;
  const list = changes as WorkoutChange[];
  const swap = list.find((c) => c.kind === "swapped");
  return {
    name: swap ? swap.toName : workoutName,
    fromName: swap ? swap.fromName : workoutName,
    workoutName,
    changes: list,
  };
}

const iso = (v: Date | string) =>
  v instanceof Date ? v.toISOString() : new Date(v).toISOString();

/**
 * `GET /trainers/me/clients/:clientId/coach-changes`: the changes THIS coach
 * made to the client's training, newest first, at most `limit`.
 */
export function coachChangesModel(p: {
  rows: readonly CoachChangeRow[];
  limit: number;
  asOf: string;
}) {
  const changes = [...p.rows]
    .map((r) => ({
      kind: r.kind,
      at: iso(r.at),
      name: r.name ?? null,
      fromName: r.kind === "workout_swapped" ? (r.fromName ?? null) : null,
      ...(r.changes ? { workoutName: r.workoutName, changes: r.changes } : {}),
    }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, p.limit);
  return { changes, asOf: p.asOf };
}

// ─── Notes timeline (C3.8) ───────────────────────────────────────────────────

export type NoteTimelineKind = "private" | "brief" | "session";

export type PrivateNoteRow = {
  id: string;
  content: string;
  createdAt: Date | string;
};

export type BriefRow = {
  id: string;
  payload: Record<string, unknown>;
  createdAt: Date | string;
};

export type SessionNoteRow = {
  id: string;
  startsAt: Date | string;
  location: string | null;
  workoutName: string | null;
  notes: string | null;
};

/** A session's line (C3.8): "Studio A · Lower A · great depth…". */
function sessionText(r: SessionNoteRow): string {
  return [r.location, r.workoutName, r.notes]
    .map((v) => v?.trim() ?? "")
    .filter((v) => v.length > 0)
    .join(" · ");
}

/**
 * `GET /trainers/me/clients/:clientId/notes-timeline` (PER-218, C3.8): the
 * calling coach's private notes, the briefs they sent and the notes on
 * their past sessions with the client, in one list, newest first, at most
 * `limit`. Every row is the caller's own; another coach's never reach here.
 */
export function notesTimelineModel(p: {
  notes: readonly PrivateNoteRow[];
  briefs: readonly BriefRow[];
  sessions: readonly SessionNoteRow[];
  limit: number;
  asOf: string;
}) {
  const entries: {
    id: string;
    kind: NoteTimelineKind;
    at: string;
    text: string;
  }[] = [];
  for (const n of p.notes) {
    const text = n.content.trim();
    if (text)
      entries.push({ id: n.id, kind: "private", at: iso(n.createdAt), text });
  }
  for (const b of p.briefs) {
    const m = b.payload.message;
    const text = typeof m === "string" ? m.trim() : "";
    if (text)
      entries.push({ id: b.id, kind: "brief", at: iso(b.createdAt), text });
  }
  for (const r of p.sessions) {
    if (!r.notes?.trim()) continue;
    entries.push({
      id: r.id,
      kind: "session",
      at: iso(r.startsAt),
      text: sessionText(r),
    });
  }
  entries.sort((a, b) => b.at.localeCompare(a.at));
  return { entries: entries.slice(0, p.limit), asOf: p.asOf };
}
