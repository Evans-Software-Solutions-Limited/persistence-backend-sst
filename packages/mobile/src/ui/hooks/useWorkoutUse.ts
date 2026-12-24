import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TRAINING_LOG_TABLES, WORKOUT_TABLES } from "@/adapters/storage/tables";
import { WORKOUTS_LIST_STALE_AFTER_MS } from "@/domain/models/workout";
import type { Workout } from "@/domain/models/workout";
import type { ApiPort, ApiSession } from "@/domain/ports/api.port";
import {
  HOME_CAROUSEL_LIMIT,
  type WorkoutUse,
} from "@/domain/services/homeWorkoutCarousel";
import { useUserMode } from "@/state/user-mode";
import { keptWorkoutUse, type WorkoutUseRecord } from "@/state/workout-use";
import { bootstrapSettled } from "@/application/bootstrap/gate";
import { useAdapters } from "./useAdapters";
import { useCacheRevision } from "./useCacheRevision";
import { useExerciseNames } from "./useExerciseNames";

/** How far back the phone's training log is read to count workouts. */
const LOG_DAYS = 180;
const logStart = () => Date.now() - LOG_DAYS * 86_400_000;
const USE_TABLES = [...TRAINING_LOG_TABLES, ...WORKOUT_TABLES] as const;
/** `GET /workouts` answers with this many; a full page may have more behind it. */
const LIST_PAGE = 20;
const READ_PAGE = 200;
/** A stop for a misbehaving server: 2,000 finished workouts. */
const MAX_PAGES = 10;

const NONE: ReadonlyMap<string, WorkoutUse> = new Map();

const later = (a: string | null, b: string | null) =>
  !a ? b : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b;

const countIn = (
  counts: Record<string, WorkoutUse>,
  id: string,
  at: string | null,
) => {
  const seen = counts[id];
  counts[id] = {
    count: (seen?.count ?? 0) + 1,
    lastAt: later(seen?.lastAt ?? null, at),
  };
};

async function readPages<T extends { id: string }>(
  read: (offset: number) => Promise<T[] | null>,
): Promise<T[] | null> {
  // By id: a row added mid-read moves the last page along.
  const rows = new Map<string, T>();
  for (let page = 0; page < MAX_PAGES; page++) {
    const next = await read(page * READ_PAGE);
    if (!next) return null;
    for (const row of next) rows.set(row.id, row);
    if (next.length < READ_PAGE) break;
  }
  return [...rows.values()];
}

/** Every finished workout, in one call for all but a very long history. */
const finishedSessions = (api: ApiPort) =>
  readPages<ApiSession>(async (offset) => {
    const result = await api.getSessions({
      status: "completed",
      limit: READ_PAGE,
      offset,
    });
    return result.ok ? result.value : null;
  });

/**
 * How often the person did each of their own workouts (PER-247, Home's "Most
 * used"), with any much-used ones the 20-row workouts list leaves out.
 *
 * The counts come from the server's list of finished workouts, so they are
 * right on a new phone; workouts in the phone's log that the list didn't have
 * (still to upload, or finished since) are added by session id. They are kept on the phone and read again when 5 minutes old
 * (like the workouts list). Until they have been read once, `use` is empty,
 * so nothing is called most used on part of the history.
 */
export function useWorkoutUse(
  userId: string | null,
  mine: readonly Workout[],
): {
  use: ReadonlyMap<string, WorkoutUse>;
  mine: readonly Workout[];
  /** Reads the counts again if they are old; `force` for a pull. */
  refresh(force?: boolean): void;
} {
  const { api, storage } = useAdapters();
  const ownerLibraryOnly = useUserMode((s) => s.isTrainerEligible);
  const revision = useCacheRevision(USE_TABLES);
  const names = useExerciseNames();
  const [kept, setKept] = useState<{
    userId: string;
    record: WorkoutUseRecord | null;
  } | null>(null);
  const loaded = kept !== null && kept.userId === userId;
  const record = loaded ? kept.record : null;
  // A full list page may leave some out: those have to be ranked too.
  const full =
    mine.filter((w) => !w.id.startsWith("local-")).length >= LIST_PAGE;
  const ready = record !== null && (!full || record.moreIds !== null);

  const owner = useRef<string | null>(null);
  useEffect(() => {
    owner.current = userId;
    if (userId)
      void keptWorkoutUse.read(userId).then((value) => {
        if (owner.current === userId) setKept({ userId, record: value });
      });
    return () => {
      owner.current = null;
    };
  }, [userId]);

  const reading = useRef<string | null>(null);
  const latest = useRef({ mine, full, ready, record });
  latest.current = { mine, full, ready, record };
  const refresh = useCallback(
    (force = false) => {
      const { ready, record } = latest.current;
      const age = record ? Date.now() - Date.parse(record.syncedAt) : Infinity;
      if (!userId || reading.current === userId) return;
      if (!force && ready && age < WORKOUTS_LIST_STALE_AFTER_MS) return;
      reading.current = userId;
      const here = () => owner.current === userId;
      const run = async () => {
        await bootstrapSettled(userId);
        if (!here()) return;
        const syncedAt = new Date().toISOString();
        const sessions = await finishedSessions(api);
        if (!sessions || !here()) return;
        const counts: Record<string, WorkoutUse> = {};
        for (const s of sessions)
          if (s.workoutId)
            countIn(counts, s.workoutId, s.completedAt ?? s.startedAt);

        let moreIds: string[] | null = null;
        if (latest.current.full) {
          const all = await readPages<Workout>(async (offset) => {
            const result = await api.getWorkouts({
              type: "mine",
              limit: READ_PAGE,
              offset,
              ownerLibraryOnly,
            });
            return result.ok ? result.value.workouts : null;
          });
          if (!all || !here()) return;
          const listed = new Set(latest.current.mine.map((w) => w.id));
          const more = all
            .filter((w) => counts[w.id] && !listed.has(w.id))
            .sort((a, b) => counts[b.id]!.count - counts[a.id]!.count)
            .slice(0, HOME_CAROUSEL_LIMIT);
          for (const w of more) storage.cacheWorkoutDetail(userId, w);
          moreIds = more.map((w) => w.id);
        }
        const from = logStart();
        const sessionIds = sessions
          .filter((s) => Date.parse(s.startedAt) >= from)
          .flatMap((s) =>
            s.clientSessionId ? [s.id, s.clientSessionId] : [s.id],
          );
        const value = { syncedAt, sessionIds, counts, moreIds };
        setKept({ userId, record: value });
        await keptWorkoutUse.write(userId, value);
      };
      void run()
        .catch(() => {})
        .finally(() => {
          if (reading.current === userId) reading.current = null;
        });
    },
    [api, storage, userId, ownerLibraryOnly],
  );

  // On mount, and again when the list turns out to be a full page (`record`:
  // that may have come out while a read was under way).
  useEffect(() => {
    if (loaded) refresh();
  }, [loaded, full, record, refresh]);

  return useMemo(() => {
    void revision;
    void names;
    if (!userId || !record || !ready) return { use: NONE, mine, refresh };
    // A workout deleted since has left the cache, and goes from here too.
    const listed = new Set(mine.map((w) => w.id));
    const more = (record.moreIds ?? [])
      .filter((id) => !listed.has(id))
      .flatMap(
        (id) => storage.getCachedWorkoutDetail(userId, id)?.workout ?? [],
      );
    const from = new Date(logStart()).toISOString();
    const counted = new Set(record.sessionIds);
    const counts = { ...record.counts };
    for (const s of storage.getTrainingLog(userId, { from }))
      if (s.workoutId && !counted.has(s.id))
        countIn(counts, s.workoutId, s.completedAt);
    const use = new Map<string, WorkoutUse>();
    for (const { id } of [...mine, ...more]) {
      const seen = counts[id];
      if (seen) use.set(id, seen);
    }
    return { use, mine: [...mine, ...more], refresh };
  }, [storage, userId, mine, record, ready, revision, names, refresh]);
}
