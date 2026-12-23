import type {
  NutritionPlansCache,
  PlanFromCoach,
} from "@/domain/models/nutritionPlans";
import { coachMention } from "@/domain/models/myCoaching";
import { visibleCoachPlans } from "./nutritionPlans.service";

/**
 * What Train › Plan knows of the programme this coach set (PER-140) and their
 * meal plan (PER-133, PER-170), and what to say while either isn't here. The
 * programme's own section is <TrainOverviewPresenter>'s.
 */

export type CoachPlanRow = { title: string; meta: string };

/** What Plan knows about one of the two. */
export type Known<T> =
  | { state: "known"; value: T | null }
  /**
   * Not read yet: nothing to say either way. `failed` when the last read
   * failed while online (a 5xx or a timeout), so the section can say so.
   */
  | { state: "unknown"; failed?: boolean };

export type CoachTabPlanVM = {
  /** The programme's name. */
  programme: string | null;
  mealPlan: CoachPlanRow | null;
  /** A quiet line (offline, couldn't load, or nothing set yet). */
  note: string | null;
  /** Where the line goes: in place of the programme, or of the meal plan. */
  noteFor: "programme" | "mealPlan";
};

/**
 * The meal plan this coach sent that the row opens: the newest one the
 * athlete added, else the newest still waiting for an answer. Dismissed and
 * removed plans never show.
 */
export function mealPlanFromCoach(
  cache: NutritionPlansCache,
  trainerId: string,
): PlanFromCoach | null {
  const mine = visibleCoachPlans(cache).filter(
    (c) => c.coach.id === trainerId && c.status !== "dismissed",
  );
  const newest = (list: PlanFromCoach[], at: (c: PlanFromCoach) => string) =>
    [...list].sort((a, b) => at(b).localeCompare(at(a)))[0] ?? null;
  return (
    newest(
      mine.filter((c) => c.status === "added"),
      (c) => c.addedAt ?? c.sentAt,
    ) ?? newest(mine, (c) => c.sentAt)
  );
}

/** "Training day meals" · "2,500 kcal · 180 g protein". */
export function mealPlanRow(fromCoach: PlanFromCoach): CoachPlanRow {
  const t = fromCoach.plan.totals;
  return {
    title: fromCoach.plan.name,
    meta: `${Math.round(t.kcal).toLocaleString("en-GB")} kcal · ${Math.round(t.proteinG)} g protein`,
  };
}

/**
 * The section's view. Offline, a row that hasn't been read says it shows
 * once the phone is back online; online, a row whose read failed says it
 * couldn't load (as PER-159's sections do); with everything read and nothing
 * set, one line says so. Online and still reading, the rows just appear.
 */
export function coachTabPlanVM(input: {
  coachFirstName: string;
  programme: Known<string>;
  mealPlan: Known<CoachPlanRow>;
  online: boolean;
}): CoachTabPlanVM {
  const value = <T>(k: Known<T>) => (k.state === "known" ? k.value : null);
  const programme = value(input.programme);
  const mealPlan = value(input.mealPlan);
  const missing = [
    input.programme.state === "unknown" ? "programme" : null,
    input.mealPlan.state === "unknown" ? "meal plan" : null,
  ].filter((m): m is string => m !== null);
  const failed = [
    input.programme.state === "unknown" && input.programme.failed
      ? "programme"
      : null,
    input.mealPlan.state === "unknown" && input.mealPlan.failed
      ? "meal plan"
      : null,
  ].filter((m): m is string => m !== null);
  let note: string | null = null;
  if (input.online && failed.length > 0) {
    note = `Couldn't load your ${failed.join(" and ")}. Pull to try again.`;
  } else if (!input.online && missing.length > 0) {
    note =
      missing.length === 2
        ? "Your programme and meal plan show here when you're back online."
        : `Your ${missing[0]} shows here when you're back online.`;
  } else if (missing.length === 0 && !programme && !mealPlan) {
    note = `No programme or meal plan from ${coachMention(input.coachFirstName)} yet.`;
  }
  return {
    programme,
    mealPlan,
    note,
    noteFor:
      programme === null && note?.includes("programme")
        ? "programme"
        : "mealPlan",
  };
}
