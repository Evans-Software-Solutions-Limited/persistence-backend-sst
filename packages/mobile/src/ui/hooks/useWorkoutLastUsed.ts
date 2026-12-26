import { useEffect, useMemo, useState } from "react";
import { TRAINING_LOG_TABLES } from "@/adapters/storage/tables";
import { keptWorkoutUse, type WorkoutUseRecord } from "@/state/workout-use";
import { useAdapters } from "./useAdapters";
import { useCacheRevision } from "./useCacheRevision";

/** How far back the phone's training log is read. */
const LOG_DAYS = 180;

const NONE: ReadonlyMap<string, number> = new Map();

/**
 * When each workout was last done, in ms, from what this phone already has:
 * the counts Home keeps and the training log. It never asks the server, so a
 * workout missing here may still have been done.
 *
 * The log is read only while `active`; Home's counts are read at once, so
 * they are there by the time the list is.
 */
export function useWorkoutLastUsed(
  userId: string | null,
  active: boolean,
): ReadonlyMap<string, number> {
  const { storage } = useAdapters();
  const revision = useCacheRevision(TRAINING_LOG_TABLES);
  const [kept, setKept] = useState<{
    userId: string;
    record: WorkoutUseRecord | null;
  } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let here = true;
    void keptWorkoutUse.read(userId).then((record) => {
      if (here) setKept({ userId, record });
    });
    return () => {
      here = false;
    };
  }, [userId]);

  return useMemo(() => {
    void revision;
    if (!userId || !active) return NONE;
    const last = new Map<string, number>();
    const add = (id: string, iso: string | null) => {
      const at = iso ? Date.parse(iso) : NaN;
      if (at > (last.get(id) ?? -Infinity)) last.set(id, at);
    };
    const counts = kept?.userId === userId ? kept.record?.counts : null;
    for (const [id, use] of Object.entries(counts ?? {})) add(id, use.lastAt);
    const from = new Date(Date.now() - LOG_DAYS * 86_400_000).toISOString();
    for (const s of storage.getTrainingLog(userId, { from }))
      if (s.workoutId) add(s.workoutId, s.completedAt ?? s.startedAt);
    return last;
  }, [storage, userId, active, kept, revision]);
}
