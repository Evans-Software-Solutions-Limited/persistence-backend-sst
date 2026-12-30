import { t } from "@persistence/i18n";
import { displayLocale, fixedNumber, plainNumber } from "@/lib/locale";
import { clock } from "../calendar/lib";
import { sinceDate } from "../lib/settings";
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
  WebPlan,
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
  return monthText(Number(isoDate.slice(5, 7)) - 1, "long");
}

/** Month 0–11 as the language writes it; "" outside that. */
function monthText(index: number, length: "long" | "short"): string {
  const english = MONTHS[index];
  if (english === undefined) return "";
  const locale = displayLocale();
  if (locale !== undefined) {
    return new Date(2000, index, 1).toLocaleDateString(locale, {
      month: length,
    });
  }
  return length === "long" ? english : english.slice(0, 3);
}

/** "2026-08" → "Aug". */
export function shortMonth(isoDate: string): string {
  return monthText(Number(isoDate.slice(5, 7)) - 1, "short");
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
    parts.push(
      t("webCoachTools:you.coachingSince", {
        month: monthText(d.getMonth(), "long"),
        year: d.getFullYear(),
      }),
    );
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
  if (diff === 0) return t("webCoachTools:you.sameAs", { month });
  const delta = `${diff > 0 ? "+" : "−"}${Math.abs(diff)}`;
  return t("webCoachTools:you.delta", { delta, month });
}

/** "1 left in Aug", or "Nobody left" in the 90 days. */
export function leftLine(p: PracticeSummary): string {
  const { month, count } = p.retention.left;
  if (!month) return t("webCoachTools:you.nobodyLeft");
  return t("webCoachTools:you.left", { count, month: shortMonth(month) });
}

/** "Squat, bench, 5k": the first as written, the rest in lower case. */
export function recordsLine(names: readonly string[]): string {
  if (names.length === 0) return t("webCoachTools:you.noneYet");
  // German nouns keep their capital.
  if (displayLocale() !== undefined) return names.join(", ");
  return names
    .map((n, i) => (i === 0 ? n : n.charAt(0).toLowerCase() + n.slice(1)))
    .join(", ");
}

/** "avg reply 3 h", "avg reply 45 min". */
export function replyLine(minutes: number | null, answered: number): string {
  if (minutes === null) {
    return answered === 0
      ? t("webCoachTools:you.noneAnswered")
      : t("webCoachTools:you.noneReviewed");
  }
  if (minutes < 60) {
    return t("webCoachTools:you.replyMinutes", {
      minutes: plainNumber(minutes),
    });
  }
  return t("webCoachTools:you.replyHours", {
    hours: Math.round(minutes / 60),
  });
}

/** Per-area adherence cells, from Today's strip (rolling 7 days). */
export function adherenceCells(strip: PracticeAdherence): PracticeCell[] {
  const cells: PracticeCell[] = [];
  if (strip.training && strip.training.target > 0) {
    cells.push({
      key: "training",
      label: t("webCoachTools:you.trainingWeek"),
      value: `${strip.training.done}/${strip.training.target}`,
      sub: t("webCoachTools:you.sessionsDone"),
    });
  }
  if (strip.calories && strip.calories.daysCounted > 0) {
    cells.push({
      key: "calories",
      label: t("webCoachTools:you.caloriesWeek"),
      value: `${strip.calories.daysOnTarget}/${strip.calories.daysCounted}`,
      sub: t("webCoachTools:you.daysOnTarget"),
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
      label: t("webCoachTools:you.activeClients"),
      value: String(p.activeClients.count),
      sub: activeDelta(p),
    },
    ...(strip ? adherenceCells(strip) : []),
    {
      key: "retention",
      label: t("webCoachTools:you.retention", {
        days: p.retention.windowDays,
      }),
      value:
        p.retention.pct === null
          ? "–"
          : t("webCoachTools:you.percent", {
              value: plainNumber(p.retention.pct),
            }),
      sub: leftLine(p),
    },
    {
      key: "records",
      label: t("webCoachTools:you.clientRecords"),
      value: String(p.records.count),
      sub: recordsLine(p.records.names),
      gold: true,
    },
    {
      key: "checkins",
      label: t("webCoachTools:you.checkInsReviewed"),
      value: t("webCoachTools:you.ofTotal", {
        part: p.checkIns.reviewed,
        total: p.checkIns.answered,
      }),
      sub: replyLine(p.checkIns.avgReplyMinutes, p.checkIns.answered),
    },
    {
      key: "seats",
      label: t("webCoachTools:you.seats"),
      value:
        p.seats.limit === null
          ? String(p.seats.used)
          : t("webCoachTools:you.ofTotal", {
              part: p.seats.used,
              total: p.seats.limit,
            }),
      sub: p.seats.plan ?? t("webCoachTools:you.noPlan"),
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
    when: t("webCoachTools:you.todayAt", {
      time: clock(new Date(next.startsAt)),
    }),
    name: next.workout?.name ?? t("webCoachTools:you.ownTraining"),
    sub: [
      t("webCoachTools:you.minutes", { minutes: next.durationMin }),
      next.location,
    ]
      .filter(Boolean)
      .join(" · "),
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
      label: t("webCoachTools:say.workouts"),
      value: String(w.totals.workouts),
      unit: null,
    },
    {
      key: "volume",
      label: t("webCoachTools:you.volume"),
      value: fixedNumber(w.totals.volumeKg / 1000, 1),
      unit: "t",
    },
    {
      key: "time",
      label: t("webCoachTools:you.time"),
      value: hoursMinutes(w.totals.durationSeconds),
      unit: "h",
    },
    {
      key: "records",
      label: t("webCoachTools:you.records"),
      value: String(w.records.length),
      unit: null,
      gold: true,
    },
  ];
}

/** "12 events · quiet 21:00–07:00" (quiet hours only when they're on). */
export function notificationsLine(s: NotificationSettings | undefined): string {
  const events = t("webCoachTools:you.events", {
    count: SETTINGS_ROWS.length,
  });
  const q = s?.quietHours;
  if (!q?.enabled || !q.from || !q.until) return events;
  const quiet = t("webCoachTools:you.quiet", {
    from: q.from,
    until: q.until,
  });
  return `${events} · ${quiet}`;
}

/** "Coach Pro · 14 of 20 clients". */
export function subscriptionLine(p: PracticeSummary | undefined): string {
  if (!p) return t("webCoachTools:you.yourPlan");
  const clients =
    p.seats.limit === null
      ? t("webCoachTools:you.clientsCount", { count: p.seats.used })
      : t("webCoachTools:you.clientsOf", {
          used: p.seats.used,
          count: p.seats.limit,
        });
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
  const weeks =
    of === null
      ? t("webCoachTools:you.week", { week })
      : t("webCoachTools:you.weekOf", { week, of });
  const text = `${p.name} · ${weeks}`;
  if (coachId !== null && p.assignedById === coachId) {
    return { text, setBy: t("webCoachTools:you.setByYou") };
  }
  return { text, setBy: p.assignedByName?.trim() || null };
}

/** "Managed in the App Store": who bills the plan, from RevenueCat's store. */
export function storeLabel(store: string | null): string {
  switch (store) {
    case "app_store":
    case "mac_app_store":
      return t("webCoachTools:you.store.appStore");
    case "play_store":
      return t("webCoachTools:you.store.play");
    case "amazon":
      return t("webCoachTools:you.store.amazon");
    case "stripe":
      return t("webCoachTools:you.store.stripe");
    case "rc_billing":
      return t("webCoachTools:you.store.web");
    default:
      return t("webCoachTools:you.store.online");
  }
}

/** "Renews 3 Mar 2027", "Payment failed" or "Cancelled · ends 3 Mar 2027". */
export function webPlanLine(plan: WebPlan): string {
  const date = sinceDate(plan.periodEndsAt);
  if (plan.cancelled) {
    if (plan.pastDue) return t("webCoachTools:you.cancelPlan.cancelled");
    return date
      ? t("webCoachTools:you.cancelPlan.ends", { date })
      : t("webCoachTools:you.cancelPlan.cancelled");
  }
  if (plan.pastDue) return t("webCoachTools:you.cancelPlan.pastDue");
  return date
    ? t("webCoachTools:you.cancelPlan.renews", { date })
    : t("webCoachTools:you.store.web");
}

/** "Done · 6 of 6", or "4 of 6 done" while steps remain. */
export function setupLine(p: PracticeSummary | undefined): string {
  if (!p) return t("webCoachTools:you.getReady");
  const total = p.setup.steps.length;
  return p.setup.done === total
    ? t("webCoachTools:you.setupAllDone", { done: total, total })
    : t("webCoachTools:you.setupProgress", { done: p.setup.done, total });
}

/** Where the coach does each setup step. */
const SETUP_STEP_PATH: Record<SetupStepKey, string> = {
  profile: "/coach/you?edit=profile",
  plan: COACH_PLANS_PATH,
  inviteCode: "/coach/clients/new",
  firstClient: "/coach/clients/new",
  programme: "/coach/library/programmes/new",
  notifications: "/coach/you/notifications",
};

/** What each setup step says, and where the coach does it. */
export function setupStepCopy(key: SetupStepKey): {
  title: string;
  hint: string;
  to: string;
  action: string;
} {
  return {
    title: t(`webCoachTools:you.step.${key}.title`),
    hint: t(`webCoachTools:you.step.${key}.hint`),
    to: SETUP_STEP_PATH[key],
    action: t(`webCoachTools:you.step.${key}.action`),
  };
}
