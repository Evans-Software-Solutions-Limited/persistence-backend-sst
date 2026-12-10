import type { StoragePort } from "@/domain/ports/storage.port";
import { isAutoResolvableSyncEntry } from "@/domain/ports/sync.types";

/**
 * The user's "Show template workouts" preference (Settings, PR #430), read
 * from the device: the newest queued profile write wins over the cached
 * profile, and anything unreadable means "show". Shared by the Train >
 * Workouts list and the Home carousel so both honour the same choice.
 */
export function readShowTemplateWorkouts(
  storage: StoragePort,
  userId: string,
): boolean {
  // A profile refresh can race an offline optimistic toggle and briefly cache
  // older server truth. The newest queued preference is the user's latest
  // intent, so it wins until the sync entry completes.
  const queued = storage.getQueuedEntriesForEntity("profile", userId);
  for (let index = queued.length - 1; index >= 0; index -= 1) {
    if (!isAutoResolvableSyncEntry(queued[index])) continue;
    try {
      const payload = JSON.parse(queued[index].payload) as {
        showTemplateWorkouts?: unknown;
      };
      if (typeof payload.showTemplateWorkouts === "boolean") {
        return payload.showTemplateWorkouts;
      }
    } catch {
      // A malformed unrelated profile patch should not hide templates.
    }
  }
  return (
    storage.getCachedProfilePage(userId)?.payload.profile
      .showTemplateWorkouts !== false
  );
}
