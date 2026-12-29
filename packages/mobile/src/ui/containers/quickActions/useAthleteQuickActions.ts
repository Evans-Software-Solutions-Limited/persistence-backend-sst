import { t } from "@persistence/i18n";
import { router } from "expo-router";
import { TOGETHER_NEARBY_ENABLED } from "@/domain/models/togetherNearby";
import { defaultMealSlot } from "@/domain/services/nutrition.service";
import { defaultUserMealIdForSlot } from "@/domain/services/userMeals.service";
import { workoutLibrary } from "@/domain/services/workoutLibrary.service";
import { localDayISO } from "@/shared/utils/date";
import { useFuelSheets } from "@/state/fuel-sheets";
import { useHomeSheets } from "@/state/home-sheets";
import { usePlanSheets } from "@/state/plan-sheets";
import {
  IconApple,
  IconList,
  IconPlus,
  IconScales,
  IconUsers,
} from "@/ui/components/icons";
import { useAuth } from "@/ui/hooks/useAuth";
import { useLoadoutGate } from "@/ui/hooks/useLoadoutGate";
import { useLanguage } from "@/ui/hooks/useT";
import { useStartEmptyWorkout } from "@/ui/hooks/useStartEmptyWorkout";
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { useWorkouts } from "@/ui/hooks/useWorkouts";
import { openTogether } from "@/ui/navigation/openTogether";
import type { QuickActionRow } from "@/ui/presenters/quickActions/QuickActionsRow";

/** The server sends at most this many workouts a list, so a full one is a floor. */
const LIST_LIMIT = 20;

/** "Your 4 workouts", or no number when the phone doesn't know it. */
export function savedWorkoutsLine(count: number | null): string {
  if (!count) return t("train:quickActions.yourWorkouts");
  return t("train:quickActions.savedCount", { count });
}

/** How many workouts Library shows, assigned and their own, each once. */
function useSavedWorkoutCount(): number | null {
  const userId = useAuth().session?.userId ?? null;
  const { mine, assigned } = useWorkouts({ autoRefresh: false });
  const saved = [...mine.workouts, ...assigned.workouts];
  const hasLoadout = saved.some((w) => w.variationKind === "loadout");
  const gate = useLoadoutGate(hasLoadout);
  if (mine.cached === null || assigned.cached === null) return null;
  if (
    mine.workouts.length >= LIST_LIMIT ||
    assigned.workouts.length >= LIST_LIMIT
  ) {
    return null;
  }
  const shown = workoutLibrary({
    mine: mine.workouts,
    assigned: assigned.workouts,
    coaches: [],
    plans: [],
    userId,
  });
  return [...shown.assigned, ...shown.mine].filter(
    ({ workout }) => gate.allowed || workout.variationKind !== "loadout",
  ).length;
}

export function openLibraryWorkouts() {
  const train = useTrainSegment.getState();
  train.setPendingSegment("Workouts");
  train.setSegment("Workouts");
  router.navigate("/(app)/(tabs)/train" as never);
}

/**
 * The athlete's list (canvas FA7, FA8). `running`: the start actions wait.
 * `openWorkouts` shows the saved workouts in the panel, in place of this list.
 */
export function useAthleteQuickActions(
  running: boolean,
  openWorkouts: () => void,
): QuickActionRow[] {
  // The rows below are read in the language on screen.
  useLanguage();
  const startEmptyWorkout = useStartEmptyWorkout();
  const saved = useSavedWorkoutCount();
  const { meals } = useUserMeals(false);

  const logFood = () => {
    // Quick add logs to the day Fuel is showing: put that on today first, so
    // a past day left open there can't take this food.
    const today = localDayISO();
    const slot = defaultMealSlot(new Date());
    useFuelSheets.getState().setDate(today);
    usePlanSheets.getState().showFuelSection("log", today);
    useFuelSheets
      .getState()
      .openQuickAdd(slot, defaultUserMealIdForSlot(meals, slot), true);
  };

  return [
    {
      id: "empty-workout",
      icon: IconPlus,
      title: t("train:quickActions.emptyWorkout"),
      subtitle: t("train:quickActions.emptyWorkoutBody"),
      isNew: true,
      disabled: running,
      onPress: startEmptyWorkout,
    },
    {
      id: "saved-workout",
      icon: IconList,
      title: t("train:quickActions.savedWorkout"),
      subtitle: savedWorkoutsLine(saved),
      disabled: running,
      staysOpen: true,
      onPress: openWorkouts,
    },
    {
      id: "train-together",
      icon: IconUsers,
      title: t("train:quickActions.together"),
      subtitle: TOGETHER_NEARBY_ENABLED
        ? t("train:quickActions.togetherNearby")
        : t("train:quickActions.togetherOnline"),
      disabled: running,
      onPress: openTogether,
    },
    {
      id: "log-food",
      icon: IconApple,
      title: t("train:quickActions.logFood"),
      subtitle: t("train:quickActions.logFoodBody"),
      onPress: logFood,
    },
    {
      id: "weigh-in",
      icon: IconScales,
      title: t("train:quickActions.weighIn"),
      subtitle: t("train:quickActions.weighInBody"),
      onPress: () =>
        useHomeSheets.getState().openWeighIn("weight", "quickActions"),
    },
  ];
}
