import { useCallback, useEffect, useRef, useState } from "react";
import type { CoachTrainingReview } from "@/domain/models/coachTrainingReview";
import type { ApiError } from "@/shared/errors";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useLanguage } from "./useT";

export type CoachTrainingReviewState = {
  /** The last answer (cached or live), or null before the first one. */
  review: CoachTrainingReview | null;
  /** The server refused (coaching ended): nothing is shown, cached or not. */
  denied: boolean;
  /** The last read's failure (offline, server), with any cached answer kept. */
  error: ApiError | null;
  isRefreshing: boolean;
  refresh(): Promise<void>;
};

const refused = (e: ApiError) => e.status === 403 || e.status === 404;

/**
 * PER-142 (APP-H2): a client's training review for their coach (C3, C3.1,
 * C8 muscle map). Shows the last answer at once, offline too, then reads
 * again on every open and when `refreshKey` changes. The server has the
 * final say: a refusal drops the cached answer.
 */
export function useCoachTrainingReview(
  clientId: string,
  opts: { refreshKey?: number } = {},
): CoachTrainingReviewState {
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const readCache = useCallback(
    () =>
      userId && clientId
        ? storage.getCachedCoachClientTraining(userId, clientId)
        : null,
    [storage, userId, clientId],
  );
  const [review, setReview] = useState<CoachTrainingReview | null>(readCache);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [isRefreshing, setRefreshing] = useState(false);
  const current = useRef({ userId, clientId, mounted: true });

  useEffect(() => {
    current.current = { userId, clientId, mounted: true };
    setReview(readCache());
    setDenied(false);
    setError(null);
    return () => {
      current.current.mounted = false;
    };
  }, [readCache, userId, clientId]);

  /** Each read's number; only the latest read's answer is applied. */
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId || !clientId) return;
    const mine = ++latest.current;
    setRefreshing(true);
    const result = await api.getCoachClientTrainingReview(clientId);
    const now = current.current;
    // A late answer for another coach or client, or after leaving, is
    // dropped. An older answer from a read a newer one replaced is dropped
    // too, so an older 200 can't bring back a review a newer refusal
    // cleared. A refusal is always applied: clearing is the safe direction.
    const stale =
      mine !== latest.current && !(!result.ok && refused(result.error));
    if (
      stale ||
      !now.mounted ||
      now.userId !== userId ||
      now.clientId !== clientId
    ) {
      return;
    }
    setRefreshing(false);
    if (result.ok) {
      storage.cacheCoachClientTraining(userId, clientId, result.value);
      setReview(result.value);
      setDenied(false);
      setError(null);
    } else if (refused(result.error)) {
      storage.clearCachedCoachClientTraining(userId, clientId);
      setReview(null);
      setDenied(true);
      setError(null);
    } else {
      setError(result.error);
    }
  }, [api, storage, userId, clientId]);

  const language = useLanguage();
  useEffect(() => {
    void refresh();
  }, [refresh, opts.refreshKey, language]);

  return { review, denied, error, isRefreshing, refresh };
}
