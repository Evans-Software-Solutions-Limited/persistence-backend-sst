/**
 * PER-216 (canvas C2c): what the coach's iPhone You screen says. Every
 * number comes from a server read; nothing here recalculates one.
 *
 * Adherence is shown per area (Training x/y, Calories x/y) where the canvas
 * draws one "Adherence" cell, and its "+3% vs Sep" headline is the active
 * clients' change since last month instead: adherence is never one blended
 * score (Brad, 3 Dec).
 */
import { t } from "@persistence/i18n";
import type { CoachPractice } from "@/domain/models/coachPractice";
import type {
  CoachPracticeAdherence,
  CoachScheduleSession,
} from "@/domain/models/coachNotifications";
import type { NutritionPlansCache } from "@/domain/models/nutritionPlans";
import type { ActiveProgramme } from "@/domain/models/progress";
import { clock, monthLong, monthShort } from "./coachCalendar.service";
import {
  defaultPlanId,
  findPlan,
  isFollowedCoachPlan,
} from "./nutritionPlans.service";
import { programmeWeek } from "./programmeOrder.service";

/** "2026-12-01" → "December". */
export function monthName(isoDate: string): string {
  const d = monthOf(isoDate);
  return d ? monthLong(d) : "";
}

/** The month of a `YYYY-MM-DD`, read as a calendar day; null when unreadable. */
function monthOf(isoDate: string): Date | null {
  const month = Number(isoDate.slice(5, 7));
  return month >= 1 && month <= 12 ? new Date(2000, month - 1, 1) : null;
}

/** One cell of a C2c strip: a mono number, a small unit, an eyebrow. */
export type YouCell = {
  key: string;
  value: string;
  /** "/14" after a count, "%" or "t" after a number; null for none. */
  unit: string | null;
  label: string;
  /**
   * The cell's time window when it differs from its strip's: Training and
   * Calories count the last 7 days (Today's strip) under a month heading.
   */
  window?: string;
};

export type PracticeDelta = { text: string; tone: "up" | "down" | "same" };

/** "+2 clients vs Nov", "−1 client vs Nov", "Same clients as Nov". */
export function practiceDelta(p: CoachPractice): PracticeDelta {
  const diff = p.activeClients.count - p.activeClients.previous;
  const from = monthOf(p.month.previousFrom);
  const month = from ? monthShort(from) : "";
  if (diff === 0)
    return { text: t("coach:you.sameClients", { month }), tone: "same" };
  return diff > 0
    ? { text: t("coach:you.moreClients", { count: diff, month }), tone: "up" }
    : {
        text: t("coach:you.fewerClients", { count: -diff, month }),
        tone: "down",
      };
}

/**
 * The "Your practice" strip: Active, adherence per area (only the areas the
 * coach's clients track, as on Today), Retention and Records. The month
 * heading covers Active, Retention and Records; the adherence cells say
 * they count the last 7 days.
 */
export function practiceCells(
  p: CoachPractice,
  strip: CoachPracticeAdherence | null,
): YouCell[] {
  const cells: YouCell[] = [
    {
      key: "active",
      value: String(p.activeClients.count),
      unit: null,
      label: t("coach:you.active"),
    },
  ];
  if (strip?.training && strip.training.target > 0) {
    cells.push({
      key: "training",
      value: String(strip.training.done),
      unit: `/${strip.training.target}`,
      label: t("coach:words.training"),
      window: t("coach:you.last7"),
    });
  }
  if (strip?.calories && strip.calories.daysCounted > 0) {
    cells.push({
      key: "calories",
      value: String(strip.calories.daysOnTarget),
      unit: `/${strip.calories.daysCounted}`,
      label: t("coach:words.calories"),
      window: t("coach:you.last7"),
    });
  }
  cells.push(
    {
      key: "retention",
      value: p.retention.pct === null ? "–" : String(p.retention.pct),
      unit: p.retention.pct === null ? null : "%",
      label: t("coach:you.retention"),
    },
    {
      key: "records",
      value: String(p.records.count),
      unit: null,
      label: t("coach:you.records"),
    },
  );
  return cells;
}

/** "Coach Pro · 14 of 20 clients" (the plan only when there is one). */
export function coachLine(p: CoachPractice): string {
  const { used, limit, plan } = p.seats;
  const clients =
    limit === null
      ? t("coach:words.clients", { count: used })
      : t("coach:you.usedOf", { used, limit });
  return plan ? `${plan} · ${clients}` : clients;
}

export type OwnSession = {
  /** "Today · 18:00" */
  when: string;
  name: string;
  /** The workout Start opens; null when the booking names none. */
  workoutId: string | null;
};

/**
 * The coach's own next training today (Today's schedule, `own_training`):
 * not cancelled and not over yet. Null when there's none.
 */
export function ownSessionToday(
  schedule: readonly CoachScheduleSession[],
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
    when: t("coach:you.todayAt", { time: clock(new Date(next.startsAt)) }),
    name: next.workout?.name ?? t("coach:kinds.ownTraining"),
    workoutId: next.workout?.id ?? null,
  };
}

/** "Strength block week 3 of 8". Week progress only, never dates. */
export function programmeLine(p: ActiveProgramme): string {
  const { week, of } = programmeWeek(p);
  return of === null
    ? t("coach:you.programmeWeek", { name: p.name, week })
    : t("coach:you.programmeWeekOf", { name: p.name, week, total: of });
}

/**
 * The meal plan Fuel → Plan opens on (`defaultPlanId`). Null with no plan, or
 * when the only one is a coach's plan the person said Not now to.
 */
export function mealPlanName(cache: NutritionPlansCache): string | null {
  const id = defaultPlanId(cache);
  const ref = id ? findPlan(cache, id) : null;
  if (!ref) return null;
  if (ref.kind === "coach" && !isFollowedCoachPlan(ref.fromCoach)) return null;
  return ref.plan.name;
}
