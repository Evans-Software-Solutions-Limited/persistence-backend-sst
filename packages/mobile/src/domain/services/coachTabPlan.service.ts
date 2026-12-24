import { t } from "@persistence/i18n";
import type {
  NutritionPlansCache,
  PlanFromCoach,
} from "@/domain/models/nutritionPlans";
import { coachMention } from "@/domain/models/myCoaching";
import { visibleCoachPlans } from "./nutritionPlans.service";
import { displayLocale } from "@/shared/utils/locale";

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
  const { totals } = fromCoach.plan;
  return {
    title: fromCoach.plan.name,
    meta: t("coach:setup.targetLine", {
      kcal: Math.round(totals.kcal).toLocaleString(displayLocale("en-GB")),
      protein: Math.round(totals.proteinG),
    }),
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
  const { programme: prog, mealPlan: meal } = input;
  const missing = {
    programme: prog.state === "unknown",
    mealPlan: meal.state === "unknown",
  };
  const failed = {
    programme: prog.state === "unknown" && prog.failed === true,
    mealPlan: meal.state === "unknown" && meal.failed === true,
  };
  let note: string | null = null;
  // Whether the line is about the programme, on its own or with the plan.
  let saysProgramme = false;
  if (input.online && (failed.programme || failed.mealPlan)) {
    saysProgramme = failed.programme;
    note = !failed.programme
      ? t("coach:planTab.failedMealPlan")
      : failed.mealPlan
        ? t("coach:planTab.failedBoth")
        : t("coach:planTab.failedProgramme");
  } else if (!input.online && (missing.programme || missing.mealPlan)) {
    saysProgramme = missing.programme;
    note = !missing.programme
      ? t("coach:planTab.offlineMealPlan")
      : missing.mealPlan
        ? t("coach:planTab.offlineBoth")
        : t("coach:planTab.offlineProgramme");
  } else if (
    !missing.programme &&
    !missing.mealPlan &&
    !programme &&
    !mealPlan
  ) {
    saysProgramme = true;
    note = t("coach:planTab.none", {
      name: coachMention(input.coachFirstName),
    });
  }
  return {
    programme,
    mealPlan,
    note,
    noteFor: programme === null && saysProgramme ? "programme" : "mealPlan",
  };
}
