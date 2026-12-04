import { clock } from "../calendar/lib";
import { SETTINGS_ROWS } from "../notifications/lib";
import type {
  NotificationSettings,
  PracticeAdherence,
  ScheduleSession,
} from "../notifications/types";
import { COACH_PLANS_PATH } from "@/lib/coachPlans";
import type {
  OwnProgramme,
  PracticeSummary,
  SetupStepKey,
  WeekRecap,
} from "./types";

/**
 * PER-217 (C9a): display helpers for the web You place. Every number comes
 * from the server; nothing here recalculates it. Adherence is one cell per
 * tracked area, never one blended score (Brad, 3 Dec).
 */

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-12-01" or "2026-12" → "December". */
export function monthName(isoDate: string): string {
  return MONTHS[Number(isoDate.slice(5, 7)) - 1] ?? "";
}

/** "2026-08" → "Aug". */
export function shortMonth(isoDate: string): string {
  return monthName(isoDate).slice(0, 3);
}

/** "Coach Pro · coaching since March 2025" (each part only when known). */
export function coachLine(
  plan: string | null,
  coachSince: string | null,
): string {
  const parts: string[] = [];
  if (plan) parts.push(plan);
  if (coachSince) {
    const d = new Date(coachSince);
    parts.push(`coaching since ${MONTHS[d.getMonth()]} ${d.getFullYear()}`);
  }
  return parts.join(" · ");
}

export interface PracticeCell {
  key: string;
  label: string;
  value: string;
  sub: string;
  /** The canvas paints Client records gold. */
  gold?: boolean;
}

/** "+2 vs Nov", "−1 vs Nov", "Same as Nov". */
export function activeDelta(p: PracticeSummary): string {
  const diff = p.activeClients.count - p.activeClients.previous;
  const month = shortMonth(p.month.previousFrom);
  if (diff === 0) return `Same as ${month}`;
  return `${diff > 0 ? "+" : "−"}${Math.abs(diff)} vs ${month}`;
}

/** "1 left in Aug", or "Nobody left" in the 90 days. */
export function leftLine(p: PracticeSummary): string {
  const { month, count } = p.retention.left;
  if (!month) return "Nobody left";
  return `${count} left in ${shortMonth(month)}`;
}

/** "Squat, bench, 5k": the first as written, the rest in lower case. */
export function recordsLine(names: readonly string[]): string {
  if (names.length === 0) return "None yet";
  return names
    .map((n, i) => (i === 0 ? n : n.charAt(0).toLowerCase() + n.slice(1)))
    .join(", ");
}

/** "avg reply 3 h", "avg reply 45 min". */
export function replyLine(minutes: number | null, answered: number): string {
  if (minutes === null)
    return answered === 0 ? "None answered yet" : "None reviewed yet";
  if (minutes < 60) return `avg reply ${minutes} min`;
  return `avg reply ${Math.round(minutes / 60)} h`;
}

/** Per-area adherence cells, from Today's strip (rolling 7 days). */
export function adherenceCells(strip: PracticeAdherence): PracticeCell[] {
  const cells: PracticeCell[] = [];
  if (strip.training && strip.training.target > 0) {
    cells.push({
      key: "training",
      label: "Training · 7 d",
      value: `${strip.training.done}/${strip.training.target}`,
      sub: "sessions done",
    });
  }
  if (strip.calories && strip.calories.daysCounted > 0) {
    cells.push({
      key: "calories",
      label: "Calories · 7 d",
      value: `${strip.calories.daysOnTarget}/${strip.calories.daysCounted}`,
      sub: "days on target",
    });
  }
  return cells;
}

/**
 * The "Your practice" row (C9a): Active clients, adherence per area (where
 * the canvas draws one "Avg adherence" cell), Retention, Client records,
 * Check-ins reviewed and Seats.
 */
export function practiceCells(
  p: PracticeSummary,
  strip: PracticeAdherence | null,
): PracticeCell[] {
  return [
    {
      key: "clients",
      label: "Active clients",
      value: String(p.activeClients.count),
      sub: activeDelta(p),
    },
    ...(strip ? adherenceCells(strip) : []),
    {
      key: "retention",
      label: `Retention · ${p.retention.windowDays} d`,
      value: p.retention.pct === null ? "–" : `${p.retention.pct}%`,
      sub: leftLine(p),
    },
    {
      key: "records",
      label: "Client records",
      value: String(p.records.count),
      sub: recordsLine(p.records.names),
      gold: true,
    },
    {
      key: "checkins",
      label: "Check-ins reviewed",
      value: `${p.checkIns.reviewed} of ${p.checkIns.answered}`,
      sub: replyLine(p.checkIns.avgReplyMinutes, p.checkIns.answered),
    },
    {
      key: "seats",
      label: "Seats",
      value:
        p.seats.limit === null
          ? String(p.seats.used)
          : `${p.seats.used} of ${p.seats.limit}`,
      sub: p.seats.plan ?? "No plan",
    },
  ];
}

export interface OwnSession {
  /** "Today · 18:00" */
  when: string;
  name: string;
  sub: string;
}

/**
 * The coach's own next training today (Today's schedule, `own_training`):
 * not cancelled and not over yet. Null when there's none.
 */
export function ownSession(
  schedule: readonly ScheduleSession[],
  now: Date,
): OwnSession | null {
  const next = schedule
    .filter(
      (s) =>
        s.kind === "own_training" &&
        !s.cancelledAt &&
        new Date(s.endsAt).getTime() > now.getTime(),
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  if (!next) return null;
  return {
    when: `Today · ${clock(new Date(next.startsAt))}`,
    name: next.workout?.name ?? "Your training",
    sub: [`${next.durationMin} min`, next.location].filter(Boolean).join(" · "),
  };
}

export interface WeekCell {
  key: string;
  label: string;
  value: string;
  unit: string | null;
  gold?: boolean;
}

/** "3:10" from seconds (hours and minutes). */
export function hoursMinutes(seconds: number): string {
  const mins = Math.round(seconds / 60);
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, "0")}`;
}

/** The coach's own week (C9a strip): workouts, volume, time, records. */
export function weekCells(w: WeekRecap): WeekCell[] {
  return [
    {
      key: "workouts",
      label: "Workouts",
      value: String(w.totals.workouts),
      unit: null,
    },
    {
      key: "volume",
      label: "Volume",
      value: (w.totals.volumeKg / 1000).toFixed(1),
      unit: "t",
    },
    {
      key: "time",
      label: "Time",
      value: hoursMinutes(w.totals.durationSeconds),
      unit: "h",
    },
    {
      key: "records",
      label: "Records",
      value: String(w.records.length),
      unit: null,
      gold: true,
    },
  ];
}

/** "12 events · quiet 21:00–07:00" (quiet hours only when they're on). */
export function notificationsLine(s: NotificationSettings | undefined): string {
  const events = `${SETTINGS_ROWS.length} events`;
  const q = s?.quietHours;
  if (!q?.enabled || !q.from || !q.until) return events;
  return `${events} · quiet ${q.from}–${q.until}`;
}

/** "Coach Pro · 14 of 20 clients". */
export function subscriptionLine(p: PracticeSummary | undefined): string {
  if (!p) return "Your coach plan";
  const clients =
    p.seats.limit === null
      ? `${p.seats.used} clients`
      : `${p.seats.used} of ${p.seats.limit} clients`;
  return p.seats.plan ? `${p.seats.plan} · ${clients}` : clients;
}

/**
 * The coach's own programme line (C9a "Strength block · week 3 of 8 · set by
 * you"): week progress, never dates. `setBy` is "you" when the coach assigned
 * it (by id, so a rename can't change it), the assigner's name otherwise, and
 * null when there's no assigner to name.
 */
export function programmeLine(
  p: OwnProgramme,
  coachId: string | null,
): { text: string; setBy: string | null } {
  const { week, of } = p.weekOfProgramme;
  const weeks = of === null ? `week ${week}` : `week ${week} of ${of}`;
  const text = `${p.name} · ${weeks}`;
  if (coachId !== null && p.assignedById === coachId) {
    return { text, setBy: "you" };
  }
  return { text, setBy: p.assignedByName?.trim() || null };
}

/** "Managed in the App Store": who bills the plan, from RevenueCat's store. */
export function storeLabel(store: string | null): string {
  switch (store) {
    case "app_store":
    case "mac_app_store":
      return "Managed in the App Store";
    case "play_store":
      return "Managed in Google Play";
    case "amazon":
      return "Managed in the Amazon Appstore";
    case "stripe":
      return "Managed by Stripe";
    case "rc_billing":
      return "Managed on the web";
    default:
      return "Managed online";
  }
}

/** "Done · 6 of 6", or "4 of 6 done" while steps remain. */
export function setupLine(p: PracticeSummary | undefined): string {
  if (!p) return "Get your practice ready";
  const total = p.setup.steps.length;
  return p.setup.done === total
    ? `Done · ${total} of ${total}`
    : `${p.setup.done} of ${total} done`;
}

/** What each setup step says, and where the coach does it. */
export const SETUP_STEP_COPY: Record<
  SetupStepKey,
  { title: string; hint: string; to: string; action: string }
> = {
  profile: {
    title: "Add your name",
    hint: "Clients see it on invites, messages and programmes.",
    to: "/coach/you?edit=profile",
    action: "Edit profile",
  },
  plan: {
    title: "Choose a coach plan",
    hint: "Your plan sets how many clients you can coach.",
    to: COACH_PLANS_PATH,
    action: "See plans",
  },
  inviteCode: {
    title: "Make an invite code",
    hint: "A QR code or link that brings a client to you.",
    to: "/coach/clients/new",
    action: "Make a code",
  },
  firstClient: {
    title: "Add your first client",
    hint: "They join when they accept your invite.",
    to: "/coach/clients/new",
    action: "Add a client",
  },
  programme: {
    title: "Build a programme",
    hint: "Put one in your library, ready to assign.",
    to: "/coach/library/programmes/new",
    action: "New programme",
  },
  notifications: {
    title: "Set your notifications",
    hint: "Pick what reaches you, and your quiet hours.",
    to: "/coach/you/notifications",
    action: "Notification settings",
  },
};
