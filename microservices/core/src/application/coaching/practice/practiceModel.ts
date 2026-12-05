import { localDateISO } from "../../streaks/period";
import type { LocalWindow } from "../../training/trainingReadModels";

/**
 * PER-217 (C9a): pure builders for `GET /trainers/me/practice`, the coach's
 * "Your practice" numbers for this local month. Adherence is NOT here: the
 * web reads it per area from Today's strip (the one shared calculation), and
 * it is never blended into one score (Brad, 3 Dec).
 */

/** Most exercise names the Client records cell names ("Squat, bench, 5k"). */
export const RECORD_NAMES_LIMIT = 3;

/** One answered check-in of this coach's, as the query returns it. */
export interface AnsweredCheckIn {
  submittedAt: Date;
  reviewedAt: Date | null;
}

export interface CheckInSummary {
  /** Answers submitted this month. */
  answered: number;
  /** Of those, the ones the coach has reviewed. */
  reviewed: number;
  /** Mean minutes from answer to review over the reviewed ones; null if none. */
  avgReplyMinutes: number | null;
}

/** Answered vs reviewed this month, and the average time to review. */
export function checkInSummary(
  rows: readonly AnsweredCheckIn[],
): CheckInSummary {
  const reviewed = rows.filter(
    (r): r is { submittedAt: Date; reviewedAt: Date } => r.reviewedAt !== null,
  );
  const avgReplyMinutes =
    reviewed.length === 0
      ? null
      : Math.round(
          reviewed.reduce(
            (sum, r) =>
              sum +
              Math.max(0, r.reviewedAt.getTime() - r.submittedAt.getTime()),
            0,
          ) /
            reviewed.length /
            60_000,
        );
  return { answered: rows.length, reviewed: reviewed.length, avgReplyMinutes };
}

/**
 * The exercises behind this month's records, most records first; a tie keeps
 * the order the rows came in (newest record first). Distinct, at most
 * `limit`.
 */
export function topRecordNames(
  names: readonly string[],
  limit = RECORD_NAMES_LIMIT,
): string[] {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count], order) => ({ name, count, order }))
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .slice(0, limit)
    .map((r) => r.name);
}

export interface Departures {
  /** The latest local month ("YYYY-MM") a client left in, or null. */
  month: string | null;
  /** How many clients left in that month. */
  count: number;
}

/** "1 left in Aug": the latest month a client left in, and how many left. */
export function latestDepartures(
  endedAt: readonly Date[],
  tz: string,
): Departures {
  const months = endedAt.map((d) => localDateISO(d, tz).slice(0, 7));
  if (months.length === 0) return { month: null, count: 0 };
  const month = months.reduce((a, m) => (m > a ? m : a));
  return { month, count: months.filter((m) => m === month).length };
}

/** Stored facts behind the setup checklist (see `setupSignals`). */
export interface SetupSignals {
  inviteCode: boolean;
  firstClient: boolean;
  programme: boolean;
  notifications: boolean;
}

/** The C9a "Setup checklist" steps, in order. */
export const SETUP_STEPS = [
  "profile",
  "plan",
  "inviteCode",
  "firstClient",
  "programme",
  "notifications",
] as const;

export type SetupStep = (typeof SETUP_STEPS)[number];

/**
 * The coach's setup checklist (C9a "Done · 6 of 6"), worked out from data
 * that already exists; nothing new is stored. Profile = a name; plan = a
 * live plan.
 */
export function setupChecklist(p: {
  name: string;
  hasPlan: boolean;
  signals: SetupSignals;
}): { steps: { key: SetupStep; done: boolean }[]; done: number } {
  const done: Record<SetupStep, boolean> = {
    profile: p.name.trim().length > 0,
    plan: p.hasPlan,
    ...p.signals,
  };
  const steps = SETUP_STEPS.map((key) => ({ key, done: done[key] }));
  return { steps, done: steps.filter((s) => s.done).length };
}

export interface PracticeInput {
  window: { current: LocalWindow; previous: LocalWindow };
  timezone: string;
  trainer: { name: string; coachSince: string | null };
  activeClients: number;
  /**
   * Seats taken, exactly as the seat cap counts them
   * (`countActiveTrainerClients`): it also counts an active client whose
   * account is deleted, which `activeClients` leaves out.
   */
  seatsUsed: number;
  previousActiveClients: number;
  retentionPct: number | null;
  endedInRetentionWindow: readonly Date[];
  recordNames: readonly string[];
  checkIns: readonly AnsweredCheckIn[];
  plan: { name: string; clientLimit: number | null } | null;
  setup: SetupSignals;
  asOf: string;
}

/** The `data` of `GET /trainers/me/practice`. */
export function practiceModel(p: PracticeInput) {
  return {
    timezone: p.timezone,
    month: {
      from: p.window.current.from,
      to: p.window.current.to,
      previousFrom: p.window.previous.from,
      previousTo: p.window.previous.to,
    },
    trainer: { name: p.trainer.name, coachSince: p.trainer.coachSince },
    activeClients: {
      count: p.activeClients,
      previous: p.previousActiveClients,
    },
    retention: {
      pct: p.retentionPct,
      windowDays: 90,
      left: latestDepartures(p.endedInRetentionWindow, p.timezone),
    },
    records: {
      count: p.recordNames.length,
      names: topRecordNames(p.recordNames),
    },
    checkIns: checkInSummary(p.checkIns),
    seats: {
      used: p.seatsUsed,
      limit: p.plan?.clientLimit ?? null,
      plan: p.plan?.name ?? null,
    },
    setup: setupChecklist({
      name: p.trainer.name,
      hasPlan: p.plan !== null,
      signals: p.setup,
    }),
    asOf: p.asOf,
  };
}

export type PracticeSummary = ReturnType<typeof practiceModel>;
