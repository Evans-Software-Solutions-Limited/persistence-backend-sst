import { router } from "expo-router";
import { recentFirst } from "@/domain/services/workoutLibrary.service";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useLibraryWorkouts } from "@/ui/hooks/useLibraryWorkouts";
import { useWorkouts } from "@/ui/hooks/useWorkouts";
import type { QuickWorkouts } from "@/ui/presenters/quickActions/QuickWorkoutsPresenter";

export type QuickWorkoutsRead = {
  /** False for the moment it takes to read what the phone has. */
  ready: boolean;
  state: QuickWorkouts["state"];
  rows: { id: string; title: string; subtitle: string }[];
  /** Null at the plan's limit, where Library doesn't offer it either. */
  onCreate: (() => void) | null;
  onRetry: () => void;
};

const openCreate = () => router.push("/(app)/workouts/create" as never);

/**
 * The workouts Library lists as assigned and as the person's own, most
 * recently done first (PER-242). From the cache at once, then refreshed when
 * old, as Library does.
 */
export function useQuickWorkouts(
  lastUsed: ReadonlyMap<string, number>,
): QuickWorkoutsRead {
  const { storage } = useAdapters();
  const userId = useAuth().session?.userId ?? null;
  const workouts = useWorkouts();
  const { library } = useLibraryWorkouts(workouts);
  const rows = recentFirst(library, lastUsed).map(({ workout, detail }) => ({
    id: workout.id,
    title: workout.name,
    subtitle: detail,
  }));
  const { mine, assigned, error, refresh } = workouts;
  const known = mine.cached !== null && assigned.cached !== null;
  // `useWorkouts` starts empty and has the cache a render or two later.
  const onPhone = (type: "mine" | "assigned") =>
    userId !== null && storage.getCachedWorkoutsList(userId, type) !== null;
  const ready =
    userId !== null && (known || !(onPhone("mine") && onPhone("assigned")));
  const { used = 0, limit = null } = mine.quota ?? {};
  return {
    ready,
    state:
      rows.length > 0 ? "list" : known ? "none" : error ? "failed" : "loading",
    rows,
    onCreate: limit !== null && used >= limit ? null : openCreate,
    onRetry: () => void refresh(),
  };
}
