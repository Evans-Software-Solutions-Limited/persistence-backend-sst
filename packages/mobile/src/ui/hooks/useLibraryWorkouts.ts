import { useMemo } from "react";
import type { Workout } from "@/domain/models/workout";
import {
  workoutLibrary,
  type WorkoutLibrary,
} from "@/domain/services/workoutLibrary.service";
import { useAuth } from "./useAuth";
import { useCoachPlans } from "./useCoachPlans";
import { useGetHome } from "./useGetHome";
import { useLoadoutGate } from "./useLoadoutGate";
import { useMyCoaches } from "./useMyCoaches";
import { useLanguage } from "./useT";
import type { WorkoutsState } from "./useWorkouts";

/**
 * What Train › Library › Workouts lists as assigned and as the person's own:
 * without Loadout copies their plan doesn't open, in the coach's order, each
 * with its line. P's quick actions show the same workouts.
 */
export function useLibraryWorkouts(
  workouts: Pick<WorkoutsState, "mine" | "assigned">,
): { library: WorkoutLibrary; refreshPlans: () => void } {
  const language = useLanguage();
  const userId = useAuth().session?.userId ?? null;
  const loadoutAllowed = useLoadoutGate().allowed;
  // The coaches' programmes name and order what they assigned.
  const { coaches } = useMyCoaches();
  const { plans, refresh: refreshPlans } = useCoachPlans({
    userId,
    coaches,
    enabled: coaches.length > 0,
    home: useGetHome().data,
  });
  const { mine, assigned } = workouts;
  const library = useMemo(() => {
    void language; // the row lines are written in the language on screen
    const allowed = (list: Workout[]) =>
      list.filter((w) => loadoutAllowed || w.variationKind !== "loadout");
    return workoutLibrary({
      mine: allowed(mine.workouts),
      assigned: allowed(assigned.workouts),
      coaches,
      plans,
      userId,
    });
  }, [loadoutAllowed, mine, assigned, coaches, plans, userId, language]);
  return { library, refreshPlans };
}
