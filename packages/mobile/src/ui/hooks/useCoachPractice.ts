import type { CoachPractice } from "@/domain/models/coachPractice";
import { COACH_PRACTICE_TABLES } from "@/adapters/storage/tables";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

/**
 * PER-216 (C2c): the coach's practice numbers (`GET /trainers/me/practice`),
 * cache-first from `cached_coach_practice`, so Coach You opens offline with
 * the last read. Always refreshed on open (the numbers move during the day).
 */
export function useCoachPractice(): CachedResourceState<CoachPractice> {
  return useCachedResource<CoachPractice>({
    read: (s, uid) => ({ value: s.getCachedCoachPractice(uid), isStale: true }),
    fetcher: (api) => api.getCoachPractice(),
    write: (s, uid, v) => s.cacheCoachPractice(uid, v),
    tables: COACH_PRACTICE_TABLES,
    exerciseNames: "server",
  });
}
