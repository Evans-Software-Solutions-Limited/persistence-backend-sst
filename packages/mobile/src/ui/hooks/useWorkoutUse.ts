import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TRAINING_LOG_TABLES } from "@/adapters/storage/tables";
import { isWorkoutHistoryStale } from "@/domain/models/workout";
import type { WorkoutUse } from "@/domain/services/homeWorkoutCarousel";
import { useAdapters } from "./useAdapters";
import { useCacheRevision } from "./useCacheRevision";

/** How far back the phone's training log is read to count workouts. */
const LOG_DAYS = 180;
const USE_TABLES = [...TRAINING_LOG_TABLES, "cached_workout_history"] as const;

const later = (a: string | null, b: string | null) =>
  !a ? b : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b;

/**
 * How often each workout was done (PER-247, Home's "Most used"). The phone's
 * training log counts what finished here, offline included; the server's
 * per-workout history (cached by the workout page and by
 * `useRefreshWorkoutHistory`) covers sessions from before this phone kept a
 * log. The larger count wins, as both describe the same sessions. `reload`
 * re-reads after a write the change bus didn't carry.
 */
export function useWorkoutUse(
  userId: string | null,
  workoutIds: readonly string[],
): { use: ReadonlyMap<string, WorkoutUse>; reload(): void } {
  const { storage } = useAdapters();
  const revision = useCacheRevision(USE_TABLES);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const key = workoutIds.join("|");
  const use = useMemo(() => {
    void revision;
    void tick;
    const use = new Map<string, WorkoutUse>();
    if (!userId || !key) return use;
    const ids = new Set(key.split("|"));
    const from = new Date(Date.now() - LOG_DAYS * 86_400_000).toISOString();
    for (const s of storage.getTrainingLog(userId, { from })) {
      if (!s.workoutId || !ids.has(s.workoutId)) continue;
      const seen = use.get(s.workoutId);
      use.set(s.workoutId, {
        count: (seen?.count ?? 0) + 1,
        lastAt: later(seen?.lastAt ?? null, s.completedAt),
      });
    }
    for (const id of ids) {
      const history = storage.getCachedWorkoutHistory(userId, id)?.history;
      if (!history || history.completedCount === 0) continue;
      const local = use.get(id);
      use.set(id, {
        count: Math.max(local?.count ?? 0, history.completedCount),
        lastAt: later(local?.lastAt ?? null, history.lastCompletedAt),
      });
    }
    return use;
  }, [storage, userId, key, revision, tick]);
  return { use, reload };
}

/**
 * Fill in the server's history for the few workouts on show, once each per
 * mount and only when the cached copy is missing or stale. Best effort: a
 * failed read leaves the phone's own count standing.
 */
export function useRefreshWorkoutHistory(
  userId: string | null,
  workoutIds: readonly string[],
  onWrite: () => void,
): void {
  const { api, storage } = useAdapters();
  const asked = useRef(new Set<string>());
  const owner = useRef(userId);
  owner.current = userId;
  const key = workoutIds.join("|");
  useEffect(() => {
    if (!userId || !key) return;
    for (const id of key.split("|")) {
      const ask = `${userId}|${id}`;
      if (id.startsWith("local-") || asked.current.has(ask)) continue;
      if (!isWorkoutHistoryStale(storage.getCachedWorkoutHistory(userId, id)))
        continue;
      asked.current.add(ask);
      void api
        .getWorkoutHistory(id)
        .then((result) => {
          if (!result.ok || owner.current !== userId) return;
          storage.cacheWorkoutHistory(userId, id, result.value);
          onWrite();
        })
        .catch(() => {});
    }
  }, [api, storage, userId, key, onWrite]);
}
