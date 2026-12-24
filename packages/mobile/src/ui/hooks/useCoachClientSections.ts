import { useEffect, useRef } from "react";
import type {
  CoachClientChanges,
  CoachClientTrainingWeek,
} from "@/domain/models/coachClientSections";
import type { CoachWeeklySummary } from "@/domain/models/coachWeeklySummary";
import type { StoragePort } from "@/domain/ports/storage.port";
import type { ApiError } from "@/shared/errors";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

/** The server refused the read (coaching ended, not this coach's client). */
export const isRefusal = (e: ApiError | null | undefined): boolean =>
  e?.status === 403;

/**
 * A refusal drops the saved copy, so a former client's data never shows
 * again (offline either), as `useCoachClientPhotos` does for photos. The
 * state hides it at once: `data` is null while the refusal stands.
 */
function useDropOnRefusal<T>(
  r: CachedResourceState<T>,
  clear: (s: StoragePort, userId: string) => void,
): CachedResourceState<T> {
  const { storage } = useAdapters();
  const userId = useAuth().session?.userId ?? null;
  const refused = isRefusal(r.error);
  // `clear` is rebuilt each render; keep the latest without re-running.
  const clearRef = useRef(clear);
  clearRef.current = clear;
  const reload = r.reload;
  useEffect(() => {
    if (!refused || !userId) return;
    clearRef.current(storage, userId);
    // Drop the in-memory copy too: the next `refresh` clears the error
    // before it fetches, so without this the old data would show again
    // (and stay, if that read fails offline). From here, only a successful
    // read puts data back.
    reload();
  }, [refused, storage, userId, reload]);
  return refused ? { ...r, data: null } : r;
}

/**
 * PER-159: a client's last 7 days of training (C3 / C3.1), for their coach.
 * Shows the last read at once (offline too), then reads again on open.
 */
export function useCoachClientTrainingWeek(
  clientId: string,
): CachedResourceState<CoachClientTrainingWeek> {
  const r = useCachedResource<CoachClientTrainingWeek>({
    read: (s, uid) => ({
      value: s.getCachedCoachClientTrainingWeek(uid, clientId),
      isStale: true,
    }),
    exerciseNames: "server",
    fetcher: (api) => api.getCoachClientTrainingWeek(clientId),
    write: (s, uid, v) => s.cacheCoachClientTrainingWeek(uid, clientId, v),
    enabled: clientId.length > 0,
  });
  return useDropOnRefusal(r, (s, uid) =>
    s.clearCachedCoachClientTrainingWeek(uid, clientId),
  );
}

/** PER-159: the changes this coach made to the client's training (C3.1). */
export function useCoachClientChanges(
  clientId: string,
): CachedResourceState<CoachClientChanges> {
  const r = useCachedResource<CoachClientChanges>({
    read: (s, uid) => ({
      value: s.getCachedCoachClientChanges(uid, clientId),
      isStale: true,
    }),
    fetcher: (api) => api.getCoachClientChanges(clientId),
    write: (s, uid, v) => s.cacheCoachClientChanges(uid, clientId, v),
    enabled: clientId.length > 0,
  });
  return useDropOnRefusal(r, (s, uid) =>
    s.clearCachedCoachClientChanges(uid, clientId),
  );
}

/**
 * PER-128: the coach's AI weekly summary for a client (C3 Overview, C8 row).
 * The server makes it on read and caches it for every device; the phone
 * keeps its last read so the summary shows offline with its "as of" time.
 * Reads again on open; a refusal drops the saved copy.
 */
export function useCoachClientWeeklySummary(
  clientId: string,
): CachedResourceState<CoachWeeklySummary> {
  const r = useCachedResource<CoachWeeklySummary>({
    read: (s, uid) => {
      const saved = s.getCachedCoachClientWeeklySummary(uid, clientId);
      // "Generating" is a moment, not a summary: never shown from the cache.
      return {
        value: saved?.state === "generating" ? null : saved,
        isStale: true,
      };
    },
    fetcher: (api) => api.getCoachClientWeeklySummary(clientId),
    // Only answers worth showing offline are saved, so a "generating" reply
    // never replaces the last summary.
    write: (s, uid, v) => {
      if (v.state !== "generating")
        s.cacheCoachClientWeeklySummary(uid, clientId, v);
    },
    enabled: clientId.length > 0,
  });
  return useDropOnRefusal(r, (s, uid) =>
    s.clearCachedCoachClientWeeklySummary(uid, clientId),
  );
}
