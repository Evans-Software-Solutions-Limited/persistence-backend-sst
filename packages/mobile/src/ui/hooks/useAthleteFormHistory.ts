import { FORM_HISTORY_TABLES } from "@/adapters/storage/tables";
import type { AthleteFormHistory } from "@/domain/models/athleteForms";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

/**
 * PER-154: the athlete's past forms ("Done and missed": completed with the
 * coach's reply, missed, paused), cache-first from `cached_form_history`,
 * so the Coach tab and a past response show offline.
 */
export function useAthleteFormHistory(opts?: {
  enabled?: boolean;
}): CachedResourceState<AthleteFormHistory> {
  return useCachedResource<AthleteFormHistory>({
    read: (s, uid) => ({ value: s.getCachedFormHistory(uid), isStale: true }),
    fetcher: (api) => api.getMyFormHistory(),
    write: (s, uid, value) => s.cacheFormHistory(uid, value),
    tables: FORM_HISTORY_TABLES,
    enabled: opts?.enabled,
  });
}
