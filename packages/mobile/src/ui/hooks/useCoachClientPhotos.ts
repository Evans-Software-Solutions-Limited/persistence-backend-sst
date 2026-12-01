import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CoachPhotosDenial,
  CoachProgressPhotos,
} from "@/domain/models/coachProgressPhotos";
import type { ProgressPhotoSet } from "@/domain/models/progressPhotos";
import { coachSetsNewestFirst } from "@/domain/services/coachProgressPhotos.service";
import type { ApiError } from "@/shared/errors";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";

/** Under the coach's 5-minute view links, so a link is fresh when it loads. */
export const COACH_PHOTOS_REFRESH_MS = 4 * 60_000;

export type CoachClientPhotosState = {
  /** Ready sets, newest first (empty before the first read). */
  sets: ProgressPhotoSet[];
  /** True once a read (cached or live) has answered with sets. */
  hasData: boolean;
  /** Why the server refused; nothing is shown then, cached or not. */
  denial: CoachPhotosDenial | null;
  /** The last read's failure (offline, server), with any cached sets kept. */
  error: ApiError | null;
  isRefreshing: boolean;
  refresh(): Promise<void>;
  /** Re-read the saved list (no network). */
  reload(): void;
};

const NO_SETS: ProgressPhotoSet[] = [];

/**
 * PER-160: refusals seen per coach and client, from any screen (the tab and
 * compare each read). A read that started before a refusal can't apply its
 * success afterwards, so a stale 200 never brings back photos a refusal
 * cleared, even one read by another screen.
 */
const refusals = new Map<string, number>();
const refusalsOf = (key: string) => refusals.get(key) ?? 0;

/**
 * PER-138 (APP-F2): a client's progress photos for their coach (C3.4). Shows
 * the last read at once (offline too), then reads again on every open and
 * every 4 minutes, so the 5-minute view links are fresh; images are cached
 * on disk by photo id (`PhotoImage`), so already-viewed ones show offline.
 * The server has the final say: a refusal (switch off, not shared, coaching
 * ended) drops the cached list, and nothing is shown.
 */
export function useCoachClientPhotos(
  clientId: string,
  opts: { refreshKey?: number } = {},
): CoachClientPhotosState {
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const readCache = useCallback(
    () =>
      userId && clientId
        ? storage.getCachedCoachClientPhotos(userId, clientId)
        : null,
    [storage, userId, clientId],
  );
  const [data, setData] = useState<CoachProgressPhotos | null>(readCache);
  const [denial, setDenial] = useState<CoachPhotosDenial | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [isRefreshing, setRefreshing] = useState(false);
  const current = useRef({ userId, clientId, mounted: true });
  const inflight = useRef<string | null>(null);
  /** Each read's number; only the latest read's answer is applied. */
  const latest = useRef(0);

  useEffect(() => {
    current.current = { userId, clientId, mounted: true };
    setData(readCache());
    setDenial(null);
    setError(null);
    return () => {
      current.current.mounted = false;
    };
  }, [readCache, userId, clientId]);

  const refresh = useCallback(async () => {
    const key = `${userId}|${clientId}`;
    if (!userId || !clientId || inflight.current === key) return;
    inflight.current = key;
    const mine = ++latest.current;
    const seen = refusalsOf(key);
    setRefreshing(true);
    const result = await api.getCoachClientProgressPhotos(clientId);
    if (inflight.current === key) inflight.current = null;
    // A refusal clears the saved photos and counts, whatever is on screen
    // now: both are keyed by the coach and client this read was for, so a
    // 403 landing after the screen closed or switched client still applies.
    const refusal = !result.ok && result.error.denial;
    if (refusal) {
      refusals.set(key, refusalsOf(key) + 1);
      storage.clearCachedCoachClientPhotos(userId, clientId);
    }
    const now = current.current;
    // A late answer for another coach or client, or after leaving, isn't
    // shown.
    if (!now.mounted || now.userId !== userId || now.clientId !== clientId) {
      return;
    }
    // A refusal is always applied: clearing is the safe direction. Any other
    // answer from a read a newer one replaced is dropped, and so is a success
    // from a read that started before a refusal, so an older 200 can't bring
    // back photos a newer refusal cleared.
    const older = mine !== latest.current;
    const overtaken = result.ok && refusalsOf(key) !== seen;
    if (!refusal && (older || overtaken)) {
      if (!older) setRefreshing(false);
      return;
    }
    setRefreshing(false);
    if (result.ok) {
      storage.cacheCoachClientPhotos(userId, clientId, result.value);
      setData(result.value);
      setDenial(null);
      setError(null);
    } else if (result.error.denial) {
      setData(null);
      setDenial(result.error.denial);
      setError(null);
    } else {
      setError(result.error);
    }
  }, [api, storage, userId, clientId]);

  /**
   * Re-read the saved list, with no network: another screen (compare) may
   * have dropped it after a refusal while this one stayed mounted.
   */
  const reload = useCallback(() => setData(readCache()), [readCache]);

  useEffect(() => {
    void refresh();
  }, [refresh, opts.refreshKey]);

  useEffect(() => {
    const timer = setInterval(() => void refresh(), COACH_PHOTOS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const sets = useMemo(
    () => (data && !denial ? coachSetsNewestFirst(data.sets) : NO_SETS),
    [data, denial],
  );

  return {
    sets,
    hasData: data !== null && denial === null,
    denial,
    error,
    isRefreshing,
    refresh,
    reload,
  };
}
