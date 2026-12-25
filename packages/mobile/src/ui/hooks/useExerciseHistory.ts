import { useCallback, useRef, useState } from "react";
import type {
  ExerciseHistoryOverview,
  ExerciseHistoryPage,
  ExerciseHistoryWorkout,
} from "@/domain/models/exerciseHistory";
import type { ApiError } from "@/shared/errors";
import { useAdapters } from "./useAdapters";
import { useCachedResource } from "./useCachedResource";

/** The first page is kept on the phone, so it still shows offline. */
const cacheKey = (exerciseId: string) => `exercise-history:${exerciseId}`;

type Older = {
  /**
   * The first page's cursor they follow. A refresh behind the list usually
   * ends the first page in the same place, and then they still belong.
   */
  from: string;
  workouts: ExerciseHistoryWorkout[];
  nextCursor: string | null;
};

/** One exercise's past workouts, newest first, a page at a time. */
export function useExerciseHistory(exerciseId: string): {
  overview: ExerciseHistoryOverview | null;
  /** Null until there is an answer, from the phone or the server. */
  workouts: ExerciseHistoryWorkout[] | null;
  hasMore: boolean;
  isLoadingMore: boolean;
  /** The last try for older workouts failed. */
  moreFailed: boolean;
  isRefreshing: boolean;
  error: ApiError | null;
  refresh: () => void;
  loadMore: () => void;
} {
  const { api } = useAdapters();
  const first = useCachedResource<ExerciseHistoryPage>({
    read: (storage, userId) => ({
      value:
        (storage.getCachedYouRemote(userId, cacheKey(exerciseId))
          ?.payload as ExerciseHistoryPage) ?? null,
      isStale: true,
    }),
    fetcher: (server) => server.getExerciseHistory(exerciseId),
    write: (storage, userId, page) =>
      storage.cacheYouRemote(userId, cacheKey(exerciseId), page),
  });
  const page = first.data;
  const from = page?.nextCursor ?? null;
  const [older, setOlder] = useState<Older | null>(null);
  const [more, setMore] = useState<{
    cursor: string;
    state: "loading" | "failed";
  } | null>(null);
  const loaded = older && older.from === from ? older : null;
  const nextCursor = loaded ? loaded.nextCursor : from;
  const moreState = more && more.cursor === nextCursor ? more.state : null;

  // The list can ask twice before a render: one request per page.
  const asking = useRef<string | null>(null);
  const loadMore = useCallback(async () => {
    if (!from || !nextCursor || asking.current === nextCursor) return;
    asking.current = nextCursor;
    setMore({ cursor: nextCursor, state: "loading" });
    const res = await api
      .getExerciseHistory(exerciseId, nextCursor)
      .catch(() => null);
    // A newer request took over: the first page ends elsewhere now.
    if (asking.current !== nextCursor) return;
    asking.current = null;
    if (!res?.ok) {
      setMore({ cursor: nextCursor, state: "failed" });
      return;
    }
    setOlder({
      from,
      workouts: [...(loaded?.workouts ?? []), ...res.value.workouts],
      nextCursor: res.value.nextCursor,
    });
    setMore(null);
  }, [api, exerciseId, from, nextCursor, loaded]);

  const { refresh } = first;
  return {
    overview: page?.overview ?? null,
    workouts: page && [...page.workouts, ...(loaded?.workouts ?? [])],
    hasMore: nextCursor != null,
    isLoadingMore: moreState === "loading",
    moreFailed: moreState === "failed",
    isRefreshing: first.isRefreshing,
    error: first.error,
    refresh: useCallback(() => void refresh(), [refresh]),
    loadMore: useCallback(() => void loadMore(), [loadMore]),
  };
}
