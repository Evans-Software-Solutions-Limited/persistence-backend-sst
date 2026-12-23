import { useEffect } from "react";
import { MY_COACHES_TABLES } from "@/adapters/storage/tables";
import type { MyCoach, MyCoaching } from "@/domain/models/myCoaching";
import type { SharingAreas } from "@/domain/models/sharingAreas";
import type { StoragePort } from "@/domain/ports/storage.port";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

export type MyCoachesState = CachedResourceState<MyCoaching> & {
  /** The athlete's active coaches, oldest relationship first; [] until read. */
  coaches: MyCoach[];
};

const NO_COACHES: MyCoach[] = [];

/**
 * Every mounted `useMyCoaches` re-reads the cache through this, synchronously,
 * whenever any of them (or `notifyMyCoachesChanged`) writes it.
 *
 * The storage change bus is not enough on its own: it delivers on a debounced
 * timer (and not at all where the native listener is unavailable), so the tab
 * layout would still lack the Coach tab when the accept flow navigates to it,
 * and the stranded-route guard would bounce the athlete to Home (Inspector
 * Brad, #547). A synchronous re-read lands in the same React batch as the
 * navigation.
 */
const reloaders = new Set<() => void>();

/** Re-read `cached_my_coaches` in every mounted `useMyCoaches`, now. */
export function notifyMyCoachesChanged(): void {
  for (const reload of [...reloaders]) reload();
}

/** The last sharing saved per relationship, numbered in the order saved. */
const sharingSaves = new Map<string, { nth: number; areas: SharingAreas }>();
let saves = 0;

function withSharing(
  value: MyCoaching,
  areasFor: (relationshipId: string) => SharingAreas | undefined,
): MyCoaching {
  return {
    ...value,
    coaches: value.coaches.map((c) => {
      const areas = areasFor(c.relationshipId);
      return areas ? { ...c, sharing: areas } : c;
    }),
  };
}

/**
 * The server saved what a coach can see: every screen that reads the coach
 * list shows its answer now, whether or not the next read gets through.
 */
export function rememberCoachSharing(
  storage: StoragePort,
  userId: string,
  relationshipId: string,
  areas: SharingAreas,
): void {
  saves += 1;
  sharingSaves.set(relationshipId, { nth: saves, areas });
  const cached = storage.getCachedMyCoaches(userId);
  if (!cached) return;
  storage.cacheMyCoaches(
    userId,
    withSharing(cached, (id) => (id === relationshipId ? areas : undefined)),
  );
  notifyMyCoachesChanged();
}

/**
 * PER-126 (APP-A3): the athlete's active coaches (`GET /users/me/coaching`),
 * cache-first from `cached_my_coaches` with a background refresh. Drives the
 * Coach tab (shown only while coached, one chip per coach) and You → Coaching.
 *
 * Reads the cache on every mount so the tab and list survive offline; always
 * refreshes once, because a coach can end coaching from their side at any
 * time. Writers outside this hook (leaving a coach) call
 * `notifyMyCoachesChanged` after writing the cache.
 */
export function useMyCoaches(opts?: { enabled?: boolean }): MyCoachesState {
  const res = useCachedResource<MyCoaching>({
    read: (storage, userId) => ({
      value: storage.getCachedMyCoaches(userId),
      isStale: true,
    }),
    fetcher: async (api) => {
      const sentAfter = saves;
      const result = await api.getMyCoaching();
      if (!result.ok) return result;
      // A read sent before a save landed may still hold the old choice. One
      // sent after it is newer, even when it says what was there before, so
      // an older read still on its way takes this one's answer instead.
      for (const c of result.value.coaches) {
        const save = sharingSaves.get(c.relationshipId);
        if (save && save.nth <= sentAfter && c.sharing) save.areas = c.sharing;
      }
      const value = withSharing(result.value, (id) => {
        const save = sharingSaves.get(id);
        return save && save.nth > sentAfter ? save.areas : undefined;
      });
      return { ok: true, value };
    },
    write: (storage, userId, value) => {
      storage.cacheMyCoaches(userId, value);
      notifyMyCoachesChanged();
    },
    tables: MY_COACHES_TABLES,
    enabled: opts?.enabled,
  });

  const reload = res.reload;
  useEffect(() => {
    reloaders.add(reload);
    return () => {
      reloaders.delete(reload);
    };
  }, [reload]);

  return { ...res, coaches: res.data?.coaches ?? NO_COACHES };
}
