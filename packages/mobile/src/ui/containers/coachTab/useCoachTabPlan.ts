import { useCallback, useMemo } from "react";
import { useRouter } from "expo-router";
import { HOME_TABLES } from "@/adapters/storage";
import {
  coachTabPlanVM,
  mealPlanFromCoach,
  mealPlanRow,
  type CoachPlanRow,
  type CoachTabPlanVM,
  type Known,
} from "@/domain/services/coachTabPlan.service";
import { homeWorkFromCoach } from "@/domain/services/homeCoach.service";
import { usePlanSheets } from "@/state/plan-sheets";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useCacheRevision } from "@/ui/hooks/useCacheRevision";
import { useClientRelationships } from "@/ui/hooks/useClientRelationships";
import { useNutritionPlans } from "@/ui/hooks/useNutritionPlans";
import { useLanguage } from "@/ui/hooks/useT";

export type CoachTabPlan = {
  vm: CoachTabPlanVM;
  refresh(opts?: { silent?: boolean }): void;
  onOpenMealPlan(): void;
};

/**
 * The selected coach's meal plan, and whether their programme and meal plan
 * could be read (PER-170). The programme's own section is
 * <TrainOverviewContainer>'s; its name is here for the page's header.
 *
 * The coach's relationship read is network-only; when it isn't there (offline
 * after a restart) the cached Home payload stands in, but only for a programme
 * this coach assigned. The meal plan (PER-133) comes from the cached plans
 * (`cached_nutrition_plans`), so it shows offline once read. Its row opens
 * Fuel → Plan on that plan.
 */
export function useCoachTabPlan(input: {
  coach: { trainerId: string; name: string; firstName: string } | null;
  /** The athlete's other coaches, to tell two with the same name apart. */
  otherCoaches: readonly { name: string }[];
  online: boolean;
}): CoachTabPlan {
  const { coach, otherCoaches, online } = input;
  const router = useRouter();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const relationships = useClientRelationships("active");
  const plans = useNutritionPlans();
  const homeRevision = useCacheRevision(HOME_TABLES);

  const language = useLanguage();
  const programme = useMemo((): Known<string> => {
    void homeRevision;
    if (!coach) return { state: "unknown" };
    const rel = relationships.data.find((r) => r.trainerId === coach.trainerId);
    if (rel) {
      return {
        state: "known",
        value: rel.assignment?.activeProgramme?.name ?? null,
      };
    }
    if (!relationships.isLoading && relationships.error === null) {
      return { state: "known", value: null };
    }
    // The relationship read isn't here: the cached Home payload, only when
    // its programme is this coach's.
    const home = userId ? storage.getCachedHome(userId) : null;
    const theirs = homeWorkFromCoach(home, coach, otherCoaches).programme;
    if (theirs) return { state: "known", value: theirs.name };
    // Online, a failed read (a 5xx or a timeout) says so rather than
    // leaving a gap; offline, the back-online line stands.
    return {
      state: "unknown",
      failed: online && relationships.error !== null,
    };
  }, [
    coach,
    otherCoaches,
    relationships.data,
    relationships.isLoading,
    relationships.error,
    storage,
    userId,
    homeRevision,
    online,
  ]);
  const refreshRelationships = relationships.refresh;

  const fromCoach = useMemo(
    () => (coach ? mealPlanFromCoach(plans.cache, coach.trainerId) : null),
    [plans.cache, coach],
  );
  const plansRead = plans.cache.asOf !== null;
  const plansFailed = online && plans.hasError;
  const mealPlan = useMemo((): Known<CoachPlanRow> => {
    void language; // The text is in the language on screen.
    return plansRead
      ? { state: "known", value: fromCoach ? mealPlanRow(fromCoach) : null }
      : { state: "unknown", failed: plansFailed };
  }, [plansRead, fromCoach, plansFailed, language]);

  const vm = useMemo(() => {
    void language;
    return coachTabPlanVM({
      coachFirstName: coach?.firstName ?? "",
      programme,
      mealPlan,
      online,
    });
  }, [coach?.firstName, programme, mealPlan, online, language]);

  const refreshPlans = plans.refresh;
  const refresh = useCallback(
    (opts?: { silent?: boolean }) => {
      void refreshRelationships(opts);
      void refreshPlans();
    },
    [refreshRelationships, refreshPlans],
  );

  // Fuel → Plan on this coach's plan (a waiting one opens its C6 sheet there).
  const planId = fromCoach?.plan.id ?? null;
  const onOpenMealPlan = useCallback(() => {
    if (!planId) return;
    const sheets = usePlanSheets.getState();
    sheets.select(planId);
    sheets.showFuelSection("plan");
    router.push("/(app)/(tabs)/fuel" as never);
  }, [router, planId]);

  return { vm, refresh, onOpenMealPlan };
}
