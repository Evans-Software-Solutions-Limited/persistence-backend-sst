import { useEffect, useMemo, useState } from "react";
import type { ChatExercise } from "@/domain/models/chat";
import { isWorkoutDetailStale } from "@/domain/models/workout";
import { workoutExercises } from "@/domain/services/askAboutWorkout.service";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useExerciseNames } from "./useExerciseNames";

/**
 * Each workout's exercises, by workout id: the saved copy at once, then the
 * server's for any that is missing or old. One that can't be read is absent.
 */
export function useWorkoutExercises(
  ids: readonly string[],
  enabled: boolean,
): ReadonlyMap<string, ChatExercise[]> {
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const names = useExerciseNames();
  const key = ids.join(",");
  const [reads, setReads] = useState(0);

  useEffect(() => {
    if (!enabled || !userId || !key) return;
    let alive = true;
    const old = key
      .split(",")
      .filter((id) =>
        isWorkoutDetailStale(storage.getCachedWorkoutDetail(userId, id)),
      );
    void Promise.all(
      old.map(async (id) => {
        const r = await api.getWorkout(id);
        if (!alive || !r.ok) return;
        storage.cacheWorkoutDetail(userId, r.value);
        setReads((n) => n + 1);
      }),
    );
    return () => {
      alive = false;
    };
  }, [api, storage, userId, enabled, key]);

  return useMemo(() => {
    void reads;
    void names;
    const byId = new Map<string, ChatExercise[]>();
    if (!enabled || !userId || !key) return byId;
    for (const id of key.split(",")) {
      const saved = storage.getCachedWorkoutDetail(userId, id);
      if (saved) byId.set(id, workoutExercises(saved.workout));
    }
    return byId;
  }, [storage, userId, enabled, key, names, reads]);
}
