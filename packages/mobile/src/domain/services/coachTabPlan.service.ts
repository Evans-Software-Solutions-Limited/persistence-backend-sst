import type {
  NutritionPlansCache,
  PlanFromCoach,
} from "@/domain/models/nutritionPlans";
import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import { visibleCoachPlans } from "./nutritionPlans.service";
import { isSequenceProgramme, programmeWeek } from "./programmeOrder.service";

/**
 * "Your plan from Ellie" on the athlete's Coach tab (PER-170, canvas C2e /
 * C11k): the programme this coach set (PER-140) and their meal plan
 * (PER-133), one row each. Assigned work has no dates, so the programme row
 * names Next by workout only ("Next: Upper B"), never a weekday.
 */

export type CoachPlanRow = { title: string; meta: string };

/** What the tab knows about one of the two rows. */
export type Known<T> =
  | { state: "known"; value: T | null }
  /** Not read yet (or the read failed): nothing to say either way. */
  | { state: "unknown" };

export type CoachTabPlanVM = {
  programme: CoachPlanRow | null;
  mealPlan: CoachPlanRow | null;
  /** A quiet line under the rows (offline, or nothing set yet). */
  note: string | null;
};

/**
 * "Week 6 of 12 · Next: Upper B". `inOrder` is the programme's open workouts
 * in order (Next first), from `programmeOrder`. A dated (older) programme
 * keeps its calendar week and names no Next.
 */
export function programmeRow(
  programme: ActiveProgramme,
  inOrder: readonly TodaysTrainingItem[],
): CoachPlanRow {
  const w = programmeWeek(programme);
  const parts = [
    w.of === null ? `Week ${w.week}` : `Week ${w.week} of ${w.of}`,
  ];
  if (isSequenceProgramme(programme)) {
    const next = inOrder[0];
    if (next) parts.push(`Next: ${next.name ?? "Workout"}`);
    else if (programme.nextAssignmentId === null) parts.push("All done");
  }
  return { title: programme.name, meta: parts.join(" · ") };
}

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
 * once the phone is back online; with everything read and nothing set, one
 * line says so. Online and still reading, the rows just appear.
 */
export function coachTabPlanVM(input: {
  coachFirstName: string;
  programme: Known<CoachPlanRow>;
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
  let note: string | null = null;
  if (!input.online && missing.length > 0) {
    note =
      missing.length === 2
        ? "Your programme and meal plan show here when you're back online."
        : `Your ${missing[0]} shows here when you're back online.`;
  } else if (missing.length === 0 && !programme && !mealPlan) {
    note = `No programme or meal plan from ${input.coachFirstName} yet.`;
  }
  return { programme, mealPlan, note };
}
