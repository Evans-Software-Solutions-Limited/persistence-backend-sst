/**
 * PER-216 (canvas C2c): what the coach's iPhone You screen says. Every
 * number comes from a server read or the phone's own training log; nothing
 * here recalculates one.
 *
 * Adherence is shown per area (Training x/y, Calories x/y) where the canvas
 * draws one "Adherence" cell, and its "+3% vs Sep" headline is the active
 * clients' change since last month instead: adherence is never one blended
 * score (Brad, 3 Dec).
 */
import type { CoachPractice } from "@/domain/models/coachPractice";
import type {
  CoachPracticeAdherence,
  CoachScheduleSession,
} from "@/domain/models/coachNotifications";
import type { NutritionPlansCache } from "@/domain/models/nutritionPlans";
import type { ActiveProgramme } from "@/domain/models/progress";
import { clock } from "./coachNotifications.service";
import {
  defaultPlanId,
  findPlan,
  isFollowedCoachPlan,
} from "./nutritionPlans.service";
import { programmeWeek } from "./programmeOrder.service";
import type { TrainingTotals } from "./youPage";
import { volumeInUnit, type WeightUnit } from "@/shared/utils";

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

/** "2026-12-01" → "December". */
export function monthName(isoDate: string): string {
  return MONTHS[Number(isoDate.slice(5, 7)) - 1] ?? "";
}

/** One cell of a C2c strip: a mono number, a small unit, an eyebrow. */
export type YouCell = {
  key: string;
  value: string;
  /** "/14" after a count, "%" or "t" after a number; null for none. */
  unit: string | null;
  label: string;
  /** The canvas paints records gold. */
  gold?: boolean;
  /**
   * The cell's time window when it differs from its strip's: Training and
   * Calories count the last 7 days (Today's strip) under a month heading.
   */
  window?: string;
};

/** The window the adherence cells count (Today's rolling 7 days). */
export const ADHERENCE_WINDOW = "Last 7 days";

export type PracticeDelta = { text: string; tone: "up" | "down" | "same" };

/** "+2 clients vs Nov", "−1 client vs Nov", "Same clients as Nov". */
export function practiceDelta(p: CoachPractice): PracticeDelta {
  const diff = p.activeClients.count - p.activeClients.previous;
  const month = monthName(p.month.previousFrom).slice(0, 3);
  if (diff === 0) return { text: `Same clients as ${month}`, tone: "same" };
  const n = Math.abs(diff);
  return {
    text: `${diff > 0 ? "+" : "−"}${n} client${n === 1 ? "" : "s"} vs ${month}`,
    tone: diff > 0 ? "up" : "down",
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
      label: "Active",
    },
  ];
  if (strip?.training && strip.training.target > 0) {
    cells.push({
      key: "training",
      value: String(strip.training.done),
      unit: `/${strip.training.target}`,
      label: "Training",
      window: ADHERENCE_WINDOW,
    });
  }
  if (strip?.calories && strip.calories.daysCounted > 0) {
    cells.push({
      key: "calories",
      value: String(strip.calories.daysOnTarget),
      unit: `/${strip.calories.daysCounted}`,
      label: "Calories",
      window: ADHERENCE_WINDOW,
    });
  }
  cells.push(
    {
      key: "retention",
      value: p.retention.pct === null ? "–" : String(p.retention.pct),
      unit: p.retention.pct === null ? null : "%",
      label: "Retention",
    },
    {
      key: "records",
      value: String(p.records.count),
      unit: null,
      label: "Records",
      gold: true,
    },
  );
  return cells;
}

/** "Coach Pro · 14 of 20 clients" (the plan only when there is one). */
export function coachLine(p: CoachPractice): string {
  const { used, limit, plan } = p.seats;
  const clients =
    limit === null
      ? `${used} client${used === 1 ? "" : "s"}`
      : `${used} of ${limit} clients`;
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
    when: `Today · ${clock(new Date(next.startsAt))}`,
    name: next.workout?.name ?? "Your training",
    workoutId: next.workout?.id ?? null,
  };
}

/**
 * "Strength block · week 3 of 8", and who set it: "you" when the coach
 * assigned it (by id, so a rename can't change it), the assigner's name
 * otherwise, null with nobody to name. Week progress only, never dates.
 */
export function programmeLine(
  p: ActiveProgramme,
  userId: string | null,
): { text: string; setBy: string | null } {
  const { week, of } = programmeWeek(p);
  const text = `${p.name} · ${of === null ? `week ${week}` : `week ${week} of ${of}`}`;
  if (userId !== null && p.assignedById === userId) {
    return { text, setBy: "you" };
  }
  return { text, setBy: p.assignedByName?.trim() || null };
}

const en = (n: number, digits = 0) =>
  n.toLocaleString("en-GB", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

/** "3:10" from seconds (hours and minutes). */
export function hoursMinutes(seconds: number): string {
  const mins = Math.max(0, Math.round(seconds / 60));
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, "0")}`;
}

/** The coach's own last 7 days (C2c strip): workouts, volume and time. */
export function weekCells(t: TrainingTotals, unit: WeightUnit): YouCell[] {
  return [
    {
      key: "workouts",
      value: String(t.workouts),
      unit: null,
      label: "Workouts",
    },
    unit === "lb"
      ? {
          key: "volume",
          value: en(volumeInUnit(t.volumeKg, unit)),
          unit: "lb",
          label: "Volume",
        }
      : {
          key: "volume",
          value: en(t.volumeKg / 1000, 1),
          unit: "t",
          label: "Volume",
        },
    {
      key: "time",
      value: hoursMinutes(t.durationSeconds),
      unit: "h",
      label: "Time",
    },
  ];
}

export type MealPlanRow = {
  planId: string;
  name: string;
  /** "2,500 kcal · 180 g protein" */
  macros: string;
  /** "you", or the coach's first name. */
  setBy: string;
  /** Only the coach's own plans open in the builder. */
  editable: boolean;
};

/**
 * The C2c "Training day plan" row: the meal plan Fuel → Plan opens on
 * (`defaultPlanId`), with its calories and protein and who set it. Null with
 * no plan, or when the only one is a coach's plan the person said Not now to.
 */
export function mealPlanRow(cache: NutritionPlansCache): MealPlanRow | null {
  const id = defaultPlanId(cache);
  const ref = id ? findPlan(cache, id) : null;
  if (!ref) return null;
  if (ref.kind === "coach" && !isFollowedCoachPlan(ref.fromCoach)) return null;
  const { plan } = ref;
  const macros = `${en(Math.round(plan.totals.kcal))} kcal · ${en(Math.round(plan.totals.proteinG))} g protein`;
  return {
    planId: plan.id,
    name: plan.name,
    macros,
    setBy:
      ref.kind === "mine"
        ? "you"
        : ref.fromCoach.coach.name.trim().split(/\s+/)[0] || "your coach",
    editable: ref.kind === "mine",
  };
}
