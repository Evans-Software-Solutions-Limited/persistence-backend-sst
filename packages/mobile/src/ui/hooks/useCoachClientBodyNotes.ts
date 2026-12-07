import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiMeasurement, ApiPort } from "@/domain/ports/api.port";
import type { CoachClientNotesTimeline } from "@/domain/models/coachClientNotes";
import type { BodyTrendPoint } from "@/domain/models/progress";
import type { ApiError, Result } from "@/shared/errors";
import { useAdapters } from "./useAdapters";
import type { CoachClientHabits } from "@/domain/models/coachClientHabits";

/** How many measurements the Body tab reads (its "Start" is the oldest). */
export const BODY_MEASUREMENTS_READ = 100;

export type ClientReadState<T> = {
  /** The last successful read, or null before one (or after a refusal). */
  data: T | null;
  isLoading: boolean;
  error: ApiError | null;
  refresh: () => Promise<void>;
};

/**
 * A network-only coach read of one client, as `useGetClientBodyTrend`: a
 * coach browses many clients, so per-client cache slots buy little, and the
 * tab wants fresh data right after the coach logs or writes something.
 * Reads again whenever `refreshKey` changes. A 403 (coaching ended, not
 * this coach's client) drops what was shown.
 */
function useClientRead<T>(
  clientId: string,
  refreshKey: number,
  fetcher: (api: ApiPort, clientId: string) => Promise<Result<T, ApiError>>,
): ClientReadState<T> {
  const { api } = useAdapters();
  const [data, setData] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  // Only the latest read may land (a slow read for an old client can't
  // overwrite a newer one).
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    if (!clientId) {
      setData(null);
      setIsLoading(false);
      return;
    }
    const result = await fetcherRef.current(api, clientId);
    if (mine !== seq.current) return;
    if (result.ok) {
      setData(result.value);
      setError(null);
    } else {
      if (result.error.status === 403) setData(null);
      setError(result.error);
    }
    setIsLoading(false);
  }, [api, clientId]);

  useEffect(() => {
    setIsLoading(true);
    void load();
  }, [load, refreshKey]);

  return { data, isLoading, error, refresh: load };
}

/**
 * PER-213 (C3.5b): the client's body measurements, newest first
 * (`GET /trainers/me/clients/:clientId/measurements`).
 */
export function useCoachClientMeasurements(
  clientId: string,
  refreshKey = 0,
): ClientReadState<ApiMeasurement[]> {
  return useClientRead(clientId, refreshKey, (api, id) =>
    api.getClientMeasurements(id, { limit: BODY_MEASUREMENTS_READ }),
  );
}

/** The Body tab's weight line covers this many days (as the web's). */
export const BODY_TREND_DAYS = 90;

/**
 * PER-213 (C3.5b): the client's weigh-ins over the last 90 days, bucketed
 * on the client's days (`GET /clients/:clientId/body-trend?window=90d`).
 */
export function useCoachClientBodyTrend(
  clientId: string,
  refreshKey: number,
): ClientReadState<BodyTrendPoint[]> {
  return useClientRead(clientId, refreshKey, (api, id) =>
    api.getClientBodyTrend(id, `${BODY_TREND_DAYS}d`),
  );
}

/**
 * PER-213 (C3.8b): this coach's notes timeline for the client
 * (`GET /trainers/me/clients/:clientId/notes-timeline`).
 */
export function useCoachClientNotesTimeline(
  clientId: string,
  refreshKey: number,
): ClientReadState<CoachClientNotesTimeline> {
  return useClientRead(clientId, refreshKey, (api, id) =>
    api.getCoachClientNotesTimeline(id),
  );
}

/**
 * PER-189 (C3.5d): the client's habits over the last 28 days
 * (`GET /trainers/me/clients/:clientId/habits-week?days=28`).
 */
export function useCoachClientHabits(
  clientId: string,
  refreshKey: number,
): ClientReadState<CoachClientHabits> {
  return useClientRead(clientId, refreshKey, (api, id) =>
    api.getCoachClientHabits(id),
  );
}
