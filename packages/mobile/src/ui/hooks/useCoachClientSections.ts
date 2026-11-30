import type {
  CoachClientChanges,
  CoachClientTrainingWeek,
} from "@/domain/models/coachClientSections";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

/**
 * PER-159: a client's last 7 days of training (C3 / C3.1), for their coach.
 * Shows the last read at once (offline too), then reads again on open.
 */
export function useCoachClientTrainingWeek(
  clientId: string,
): CachedResourceState<CoachClientTrainingWeek> {
  return useCachedResource<CoachClientTrainingWeek>({
    read: (s, uid) => ({
      value: s.getCachedCoachClientTrainingWeek(uid, clientId),
      isStale: true,
    }),
    fetcher: (api) => api.getCoachClientTrainingWeek(clientId),
    write: (s, uid, v) => s.cacheCoachClientTrainingWeek(uid, clientId, v),
    enabled: clientId.length > 0,
  });
}

/** PER-159: the changes this coach made to the client's training (C3.1). */
export function useCoachClientChanges(
  clientId: string,
): CachedResourceState<CoachClientChanges> {
  return useCachedResource<CoachClientChanges>({
    read: (s, uid) => ({
      value: s.getCachedCoachClientChanges(uid, clientId),
      isStale: true,
    }),
    fetcher: (api) => api.getCoachClientChanges(clientId),
    write: (s, uid, v) => s.cacheCoachClientChanges(uid, clientId, v),
    enabled: clientId.length > 0,
  });
}
