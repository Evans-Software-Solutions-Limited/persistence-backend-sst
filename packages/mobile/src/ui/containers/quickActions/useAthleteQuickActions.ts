import { router } from "expo-router";
import { TOGETHER_NEARBY_ENABLED } from "@/domain/models/togetherNearby";
import { defaultMealSlot } from "@/domain/services/nutrition.service";
import { defaultUserMealIdForSlot } from "@/domain/services/userMeals.service";
import { localDayISO } from "@/shared/utils/date";
import { useFuelSheets } from "@/state/fuel-sheets";
import { useHomeSheets } from "@/state/home-sheets";
import { usePlanSheets } from "@/state/plan-sheets";
import {
  IconApple,
  IconList,
  IconMessage,
  IconPlus,
  IconScales,
  IconUsers,
} from "@/ui/components/icons";
import { useLoadoutGate } from "@/ui/hooks/useLoadoutGate";
import { useStartEmptyWorkout } from "@/ui/hooks/useStartEmptyWorkout";
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { useWorkouts } from "@/ui/hooks/useWorkouts";
import { openTogether } from "@/ui/navigation/openTogether";
import type { QuickActionRow } from "@/ui/presenters/quickActions/QuickActionsPanelPresenter";

/** The server sends at most this many workouts a list, so a full one is a floor. */
const LIST_LIMIT = 20;

/** "Your 4 workouts", or no number when the phone doesn't know it. */
export function savedWorkoutsLine(count: number | null): string {
  if (!count) return "Your workouts";
  return `Your ${count} workout${count === 1 ? "" : "s"}`;
}

/** The number on Library's "MY WORKOUTS · N SAVED", from the same lists. */
function useSavedWorkoutCount(): number | null {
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
  return saved.filter((w) => gate.allowed || w.variationKind !== "loadout")
    .length;
}

function openLibraryWorkouts() {
  const train = useTrainSegment.getState();
  train.setPendingSegment("Workouts");
  train.setSegment("Workouts");
  router.navigate("/(app)/(tabs)/train" as never);
}

/** The athlete's list (canvas FA7, FA8). `running`: the start actions wait. */
export function useAthleteQuickActions(running: boolean): QuickActionRow[] {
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
      .openQuickAdd(slot, defaultUserMealIdForSlot(meals, slot));
  };

  return [
    {
      id: "empty-workout",
      icon: IconPlus,
      title: "Empty workout",
      subtitle: "Add exercises as you go",
      isNew: true,
      disabled: running,
      onPress: startEmptyWorkout,
    },
    {
      id: "saved-workout",
      icon: IconList,
      title: "From a saved workout",
      subtitle: savedWorkoutsLine(saved),
      disabled: running,
      onPress: openLibraryWorkouts,
    },
    {
      id: "train-together",
      icon: IconUsers,
      title: "Train together",
      subtitle: TOGETHER_NEARBY_ENABLED
        ? "Nearby or online, up to 4 people"
        : "Online, up to 4 people",
      disabled: running,
      onPress: openTogether,
    },
    {
      id: "log-food",
      icon: IconApple,
      title: "Log food",
      subtitle: "Snap, scan, search or quick add",
      onPress: logFood,
    },
    {
      id: "weigh-in",
      icon: IconScales,
      title: "Weigh in",
      subtitle: "Log today's weight",
      onPress: () => useHomeSheets.getState().openWeighIn(),
    },
    // Placeholder only: nothing behind it yet.
    {
      id: "talk-to-log",
      icon: IconMessage,
      title: "Talk to log",
      subtitle: "Being scoped",
    },
  ];
}
