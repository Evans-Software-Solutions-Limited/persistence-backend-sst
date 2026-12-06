import { router } from "expo-router";
import { useCallback, useMemo } from "react";
import {
  coachLine,
  mealPlanRow,
  monthName,
  ownSessionToday,
  practiceCells,
  practiceDelta,
  programmeLine,
  weekCells,
} from "@/domain/services/coachYou.service";
import { initialsOf } from "@/shared/utils";
import type { WeightUnit } from "@/shared/utils";
import { useCoachLibraryTab } from "@/state/coach-library-tab";
import { useCoachLibrarySegment } from "@/ui/hooks/useCoachLibrarySegment";
import { useDrawer } from "@/state/drawer";
import { useAuth } from "@/ui/hooks/useAuth";
import { useCoachPractice } from "@/ui/hooks/useCoachPractice";
import { useCoachToday } from "@/ui/hooks/useCoachNotifications";
import { useGetHome } from "@/ui/hooks/useGetHome";
import { useModeSwitch } from "@/ui/hooks/useModeSwitch";
import { useNutritionPlans } from "@/ui/hooks/useNutritionPlans";
import { useOwnTrainingWeek } from "@/ui/hooks/useOwnTrainingWeek";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useRefreshOnFocus } from "@/ui/hooks/useRefreshOnFocus";
import { useWorkoutTotalCapGate } from "@/ui/hooks/useWorkoutTotalCapGate";
import { useYouRemote } from "@/ui/hooks/useYouRemote";
import type { YouRemoteSource } from "@/application/queries/youRemote";
import {
  CoachYouPresenter,
  type PracticeView,
} from "@/ui/presenters/CoachYouPresenter";
import { coachNotificationRoutes } from "./coachNotifications/routes";

/** A background refresh that fails keeps what's showing. */
const ignore = () => {};

/**
 * <CoachYouContainer> — the coach's iPhone You (canvas C2c, PER-216).
 *
 *   - Practice numbers: `GET /trainers/me/practice` (PER-217's read),
 *     cache-first. Adherence per area comes from Today's strip (the one
 *     shared calculation), never blended.
 *   - Your training: today's own booking from Today's schedule, the
 *     programme line from Home (`activeProgramme`), the last 7 days from the
 *     phone's training log (or the BE-H1 seam), and the meal plan Fuel →
 *     Plan opens on.
 *   - Settings (gear) opens the profile drawer (account settings);
 *     Settings → Notifications opens the coach notification settings.
 *   - Plan my training / meals open Library → Programmes / Meals, where the
 *     coach assigns to "Me" (C2d).
 */
export function CoachYouContainer({
  remote: remoteProp,
  now = () => new Date(),
}: { remote?: YouRemoteSource; now?: () => Date } = {}) {
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const live = useYouRemote();
  const remote = remoteProp ?? live;

  const practice = useCoachPractice();
  const today = useCoachToday();
  const home = useGetHome();
  const plans = useNutritionPlans();
  const profile = useProfilePage();
  const week = useOwnTrainingWeek(userId, remote);
  const capGate = useWorkoutTotalCapGate();
  const { switchMode } = useModeSwitch();
  const openDrawer = useDrawer((s) => s.openDrawer);

  const unit: WeightUnit = profile.payload?.profile.weightUnit ?? "kg";
  const p = practice.data;
  const name =
    p?.trainer.name.trim() ||
    profile.payload?.profile.fullName?.trim() ||
    "Coach";
  const initials =
    name !== "Coach" ? initialsOf(name) : initialsOf(session?.email ?? "");

  const practiceView: PracticeView = useMemo(() => {
    if (p) {
      return {
        state: "ok",
        month: monthName(p.month.from),
        delta: practiceDelta(p),
        cells: practiceCells(p, today.data?.strip ?? null),
      };
    }
    if (practice.error) {
      return {
        state: "error",
        onRetry: () => void practice.refresh().catch(ignore),
      };
    }
    return { state: "loading" };
    // `practice.refresh` is stable per user; the object itself isn't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, practice.error, today.data?.strip]);

  const at = now();
  const ownSession = today.data
    ? ownSessionToday(today.data.schedule, at)
    : null;
  const active = home.data?.activeProgramme ?? null;
  const programme = active ? programmeLine(active, userId) : null;
  const mealPlan = mealPlanRow(plans.cache);

  const refreshPractice = practice.refresh;
  const refreshToday = today.refresh;
  const refreshHome = home.refresh;
  const refreshPlans = plans.refresh;
  const onRefresh = useCallback(() => {
    void Promise.all([
      refreshPractice(),
      refreshToday(),
      refreshHome(),
      refreshPlans(),
    ]).catch(ignore);
  }, [refreshPractice, refreshToday, refreshHome, refreshPlans]);
  // Kept-alive tab: refresh silently on re-entry (skips mount).
  const onFocusRefresh = useCallback(() => {
    void Promise.all([
      refreshPractice({ silent: true }),
      refreshToday({ silent: true }),
      refreshHome({ silent: true }),
    ]).catch(ignore);
  }, [refreshPractice, refreshToday, refreshHome]);
  useRefreshOnFocus(onFocusRefresh);

  const onStart = useCallback(
    (workoutId: string) => {
      // The same free-tier lock as Train's Start.
      if (capGate.isOverLimit) {
        capGate.onLocked();
        return;
      }
      router.push(`/(app)/session?workoutId=${workoutId}` as never);
    },
    [capGate],
  );

  const openLibrary = useCallback((segment: "programmes" | "meals") => {
    if (segment === "programmes") {
      useCoachLibrarySegment.getState().setSegment("Programmes");
    }
    // The Library tab stays mounted, so a repeat push with the same
    // ?segment= doesn't re-run its param effect: set its segment too.
    useCoachLibraryTab.getState().setSegment(segment);
    router.push(`/(app)/(tabs)/library?segment=${segment}` as never);
  }, []);

  return (
    <CoachYouPresenter
      initials={initials}
      name={name}
      line={p ? coachLine(p) : null}
      practice={practiceView}
      session={ownSession}
      programme={programme}
      week={weekCells(week, unit)}
      mealPlan={mealPlan}
      isRefreshing={practice.isRefreshing}
      onRefresh={onRefresh}
      onOpenSettings={openDrawer}
      onOpenAthleteMode={() => void switchMode("athlete", "index")}
      onStart={onStart}
      onPlanTraining={() => openLibrary("programmes")}
      onPlanMeals={() => openLibrary("meals")}
      onOpenMealPlan={(planId) =>
        router.push(
          `/(app)/fuel/plan-edit?id=${encodeURIComponent(planId)}` as never,
        )
      }
      onOpenNotifications={() =>
        router.push({
          ...coachNotificationRoutes.settings(),
          params: { from: "you" },
        } as never)
      }
    />
  );
}
