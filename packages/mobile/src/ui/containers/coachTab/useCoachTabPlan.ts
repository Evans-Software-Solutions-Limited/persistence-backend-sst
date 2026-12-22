import { useCallback, useEffect, useMemo } from "react";
import { useRouter } from "expo-router";
import { HOME_TABLES } from "@/adapters/storage";
import { RELATIONSHIP_UPCOMING_WORKOUTS_CAP } from "@/domain/models/clientRelationship";
import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import {
  coachTabPlanVM,
  mealPlanFromCoach,
  mealPlanRow,
  programmeRow,
  type CoachPlanRow,
  type CoachTabPlanVM,
  type Known,
} from "@/domain/services/coachTabPlan.service";
import { homeWorkFromCoach } from "@/domain/services/homeCoach.service";
import {
  homeReadSentAt,
  isUnsettledRead,
  programmeOrder,
  readSentAt,
  withSyncTimes,
} from "@/domain/services/programmeOrder.service";
import { usePlanSheets } from "@/state/plan-sheets";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useCacheRevision } from "@/ui/hooks/useCacheRevision";
import { useClientRelationships } from "@/ui/hooks/useClientRelationships";
import { useNutritionPlans } from "@/ui/hooks/useNutritionPlans";
import { useTrainingLog } from "@/ui/hooks/useTrainingLog";

/** How far back the training log is read for workouts done offline (as Train). */
const RECENT_DAYS = 14;

export type CoachTabPlan = {
  vm: CoachTabPlanVM;
  refresh(opts?: { silent?: boolean }): void;
  onOpenProgramme(): void;
  onOpenMealPlan(): void;
};

/**
 * "Your plan from <coach>" (PER-170, C2e / C11k) for the selected coach.
 *
 * Programme (PER-140): the coach's relationship read (`assignment`), whose
 * Next is worked out exactly as Train does it (`programmeOrder`: the read's
 * rows minus workouts this phone finished since the read was sent). That read
 * is network-only; when it isn't there (offline after a restart) the cached
 * Home payload stands in, but only for a programme this coach assigned.
 *
 * Meal plan (PER-133): the cached plans (`cached_nutrition_plans`), so it
 * shows offline once read. The row opens Fuel → Plan on that plan.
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

  const recent = useMemo(() => {
    const from = new Date();
    from.setDate(from.getDate() - RECENT_DAYS);
    const to = new Date();
    to.setDate(to.getDate() + 1);
    return { from, to };
  }, []);
  const log = useTrainingLog(userId, recent);
  const finished = useMemo(
    () =>
      withSyncTimes(
        log.sessions.map((s) => ({
          id: s.id,
          workoutId: s.workoutId,
          completedAt: s.completedAt,
        })),
      ),
    [log.sessions],
  );

  // Where the programme comes from, and when that read was sent (#598).
  const source = useMemo((): Known<{
    programme: ActiveProgramme;
    rows: TodaysTrainingItem[];
    readAt: string | null;
    /**
     * The rows are every open workout (an uncut relationship read); a cut
     * list or Home's (Next only) can't prove all done.
     */
    fullOrder: boolean;
  }> => {
    void homeRevision;
    if (!coach) return { state: "unknown" };
    const rel = relationships.data.find((r) => r.trainerId === coach.trainerId);
    if (rel) {
      const a = rel.assignment;
      return {
        state: "known",
        value: a?.activeProgramme
          ? {
              programme: a.activeProgramme,
              rows: a.upcomingWorkouts,
              readAt: readSentAt(relationships.data),
              // Under the server's cap the rows are every open workout.
              fullOrder:
                a.upcomingWorkouts.length < RELATIONSHIP_UPCOMING_WORKOUTS_CAP,
            }
          : null,
      };
    }
    if (!relationships.isLoading && relationships.error === null) {
      return { state: "known", value: null };
    }
    // The relationship read isn't here: the cached Home payload, only when
    // its programme is this coach's.
    const home = userId ? storage.getCachedHome(userId) : null;
    const theirs = homeWorkFromCoach(home, coach, otherCoaches);
    if (theirs.programme) {
      return {
        state: "known",
        value: {
          programme: theirs.programme,
          rows: theirs.rows,
          readAt: homeReadSentAt(userId!) ?? storage.getHomeAge(userId!),
          fullOrder: false,
        },
      };
    }
    // Online, a failed read (a 5xx or a timeout) says so rather than
    // leaving the heading empty; offline, the back-online line stands.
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

  const programme = useMemo((): Known<CoachPlanRow> => {
    if (source.state === "unknown") return source;
    if (!source.value) return { state: "known", value: null };
    const order = programmeOrder(
      source.value.rows,
      finished,
      source.value.readAt,
      new Date().toISOString().slice(0, 10),
    );
    return {
      state: "known",
      value: programmeRow(source.value.programme, order.inOrder, {
        fullOrder: source.value.fullOrder,
      }),
    };
  }, [source, finished]);

  // A read sent while a finished workout's POST was in flight can't say
  // whether Next already moved: read again, once per such read (as Train,
  // #598). A read sent after the sync settles it, and supersedes Home's.
  const readAt =
    source.state === "known" ? (source.value?.readAt ?? null) : null;
  const unsettled = isUnsettledRead(finished, readAt);
  const refreshRelationships = relationships.refresh;
  useEffect(() => {
    if (unsettled) void refreshRelationships({ silent: true });
  }, [unsettled, readAt, refreshRelationships]);

  const fromCoach = useMemo(
    () => (coach ? mealPlanFromCoach(plans.cache, coach.trainerId) : null),
    [plans.cache, coach],
  );
  const plansRead = plans.cache.asOf !== null;
  const plansFailed = online && plans.hasError;
  const mealPlan = useMemo(
    (): Known<CoachPlanRow> =>
      plansRead
        ? { state: "known", value: fromCoach ? mealPlanRow(fromCoach) : null }
        : { state: "unknown", failed: plansFailed },
    [plansRead, fromCoach, plansFailed],
  );

  const vm = useMemo(
    () =>
      coachTabPlanVM({
        coachFirstName: coach?.firstName ?? "",
        programme,
        mealPlan,
        online,
      }),
    [coach?.firstName, programme, mealPlan, online],
  );

  const refreshPlans = plans.refresh;
  const refresh = useCallback(
    (opts?: { silent?: boolean }) => {
      void refreshRelationships(opts);
      void refreshPlans();
    },
    [refreshRelationships, refreshPlans],
  );

  // The whole programme, read-only. Next and Start are on this page already
  // (PER-242: the row used to open Train, which is now where it sits).
  const programId =
    source.state === "known"
      ? (source.value?.programme.programId ?? null)
      : null;
  const onOpenProgramme = useCallback(() => {
    if (!programId) return;
    router.push(`/(app)/programs/view/${programId}` as never);
  }, [router, programId]);

  // Fuel → Plan on this coach's plan (a waiting one opens its C6 sheet there).
  const planId = fromCoach?.plan.id ?? null;
  const onOpenMealPlan = useCallback(() => {
    if (!planId) return;
    const sheets = usePlanSheets.getState();
    sheets.select(planId);
    sheets.showFuelSection("plan");
    router.push("/(app)/(tabs)/fuel" as never);
  }, [router, planId]);

  return { vm, refresh, onOpenProgramme, onOpenMealPlan };
}
