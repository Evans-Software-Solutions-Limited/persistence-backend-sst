import { isHomeStale, type HomePayload } from "@/domain/models/progress";
import { HOME_TABLES } from "@/adapters/storage";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";
import {
  noteHomeReadSent,
  noteReadSent,
  readSentAt,
} from "@/domain/services/programmeOrder.service";

/**
 * Cache-first Home aggregate (06-progress-goals, Phase 06.7). Backs the Home
 * cold-start render — rings, micro-pills, weekly volume, recent PRs, habits in
 * one read. 5-min TTL via `getHomeAge`.
 *
 * PER-140: notes when each Home read was requested, for Train's Next (#598).
 */
export function useGetHome(): CachedResourceState<HomePayload> {
  return useCachedResource<HomePayload>({
    read: (storage, userId) => ({
      value: storage.getCachedHome(userId),
      isStale: isHomeStale(storage.getHomeAge(userId), Date.now()),
    }),
    fetcher: async (api) => {
      const sentAt = new Date().toISOString();
      const result = await api.getHome();
      if (result.ok) noteReadSent(result.value, sentAt);
      return result;
    },
    write: (storage, userId, value) => {
      storage.cacheHome(userId, value);
      noteHomeReadSent(userId, readSentAt(value));
    },
    tables: HOME_TABLES,
    exerciseNames: "saved",
  });
}
