import { t } from "@persistence/i18n";
import { useCallback, useRef } from "react";
import { getApiBaseUrl } from "@/adapters/api";
import {
  COACH_NOTIFICATION_SETTINGS_TABLES,
  COACH_NOTIFICATIONS_TABLES,
  COACH_TODAY_TABLES,
  SYNC_QUEUE_TABLES,
} from "@/adapters/storage/tables";
import {
  COACH_EVENT_READ_ENTITY,
  COACH_EVENT_REMOVED_ENTITY,
  COACH_TODAY_ACTIONED_ENTITY,
  liveEntries,
  markCoachEventsReadCommand,
  markTodayActionedCommand,
  reconcileCoachFeed,
  reconcileCoachToday,
  removeCoachEventsCommand,
} from "@/application/commands/coachNotifications.command";
import { processSyncQueue } from "@/application/commands/sync.command";
import type {
  CoachEventRemoval,
  CoachFeedPage,
  CoachNotificationSettings,
  CoachNotificationSettingsInput,
  CoachTodayPayload,
} from "@/domain/models/coachNotifications";
import type { CoachSettingsSaveError } from "@/domain/ports/api.port";
import type { StoragePort } from "@/domain/ports/storage.port";
import type { Result } from "@/shared/errors";
import { fail } from "@/shared/errors/result";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

/**
 * PER-131 part 2 (APP-C3 on iPhone): cache-first reads for the coach's
 * Notifications, Today and notification settings, and the marks behind
 * them. Screens render the SQLite cache at once (offline too) and refresh in
 * the background; a read never drops a mark still queued.
 */

type Opts = { enabled?: boolean };

/** The latest 200 events (C10k) and the unread count (the header bell). */
export function useCoachFeed(
  opts: Opts = {},
): CachedResourceState<CoachFeedPage> {
  return useCachedResource<CoachFeedPage>({
    read: (s, uid) => ({
      value: s.getCachedCoachNotifications(uid),
      isStale: true,
    }),
    fetcher: (api) => api.getCoachNotifications(),
    reconcile: reconcileCoachFeed,
    preserveConcurrentCacheWrites: true,
    pendingWrites: (s, uid) => [
      ...liveEntries(s, COACH_EVENT_READ_ENTITY, uid),
      ...liveEntries(s, COACH_EVENT_REMOVED_ENTITY, uid),
    ],
    write: (s, uid, v) => s.cacheCoachNotifications(uid, v),
    tables: COACH_NOTIFICATIONS_TABLES,
    exerciseNames: "server",
    enabled: opts.enabled,
  });
}

/** Today (C2b): queue, counts, schedule and the per-area strip. */
export function useCoachToday(
  opts: Opts = {},
): CachedResourceState<CoachTodayPayload> {
  return useCachedResource<CoachTodayPayload>({
    read: (s, uid) => ({ value: s.getCachedCoachToday(uid), isStale: true }),
    fetcher: (api) => api.getCoachToday(),
    reconcile: reconcileCoachToday,
    preserveConcurrentCacheWrites: true,
    pendingWrites: (s, uid) => liveEntries(s, COACH_TODAY_ACTIONED_ENTITY, uid),
    write: (s, uid, v) => s.cacheCoachToday(uid, v),
    tables: COACH_TODAY_TABLES,
    enabled: opts.enabled,
  });
}

/** C6 settings, read cache-first. Saves need a connection. */
export function useCoachNotificationSettings(
  opts: Opts = {},
): CachedResourceState<CoachNotificationSettings> {
  return useCachedResource<CoachNotificationSettings>({
    read: (s, uid) => ({
      value: s.getCachedCoachNotificationSettings(uid),
      isStale: true,
    }),
    fetcher: (api) => api.getCoachNotificationSettings(),
    write: (s, uid, v) => s.cacheCoachNotificationSettings(uid, v),
    tables: COACH_NOTIFICATION_SETTINGS_TABLES,
    enabled: opts.enabled,
  });
}

/** Give up waiting on another drain's send after this long. */
export const MARK_SETTLE_TIMEOUT_MS = 30_000;

/**
 * Resolves once this event's done mark is no longer being sent by some other
 * drain (one that claimed it before ours ran, so ours skipped it). Waiting
 * means a feed read issued afterwards sees the server's readAt.
 */
export function whenDoneMarkSettled(
  storage: StoragePort,
  userId: string,
  eventId: string,
  timeoutMs = MARK_SETTLE_TIMEOUT_MS,
): Promise<void> {
  const entityId = `${userId}:${eventId}`;
  const sending = () =>
    storage
      .getUncompletedMutations()
      .some(
        (e) =>
          e.entityType === COACH_TODAY_ACTIONED_ENTITY &&
          e.entityId === entityId &&
          e.status === "in_flight",
      );
  if (!sending()) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      unsubscribe();
      clearTimeout(timer);
      resolve();
    };
    const unsubscribe = storage.subscribe(SYNC_QUEUE_TABLES, () => {
      if (!sending()) finish();
    });
    const timer = setTimeout(finish, timeoutMs);
  });
}

/**
 * Read and done marks, and removals: shown at once, queued, then sent. The sync drain
 * runs in the background; offline, the marks wait for the next drain.
 * `markDone` resolves once its mark has been sent (by this drain or one
 * already sending it) or left queued, so a read after it sees the change.
 */
export function useCoachNotificationMarks(
  opts: { onLocalWrite?: () => void } = {},
) {
  const { auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  // Re-read the screen's cache right after a mark, without waiting for the
  // storage change bus (as the resources screens do, PER-143).
  const onLocalWrite = useRef(opts.onLocalWrite);
  onLocalWrite.current = opts.onLocalWrite;

  const drain = useCallback(async () => {
    try {
      await processSyncQueue(storage, auth, getApiBaseUrl());
    } catch (err) {
      console.error("[useCoachNotificationMarks] queue flush failed:", err);
    }
  }, [auth, storage]);

  const markRead = useCallback(
    async (ids: readonly string[] | "all") => {
      if (!userId) return;
      if (!markCoachEventsReadCommand({ storage, userId }, ids)) return;
      onLocalWrite.current?.();
      await drain();
    },
    [storage, userId, drain],
  );

  const remove = useCallback(
    async (removal: CoachEventRemoval) => {
      if (!userId) return;
      removeCoachEventsCommand({ storage, userId }, removal);
      onLocalWrite.current?.();
      await drain();
    },
    [storage, userId, drain],
  );

  const markDone = useCallback(
    async (eventId: string) => {
      if (!userId) return;
      markTodayActionedCommand({ storage, userId }, eventId);
      onLocalWrite.current?.();
      await drain();
      await whenDoneMarkSettled(storage, userId, eventId);
    },
    [storage, userId, drain],
  );

  return { markRead, markDone, remove };
}

/**
 * Save C6 settings (online only, design C D6 doesn't queue them). A saved
 * copy goes into the cache, which wakes the settings screen.
 */
export function useSaveCoachNotificationSettings() {
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  return useCallback(
    async (
      input: CoachNotificationSettingsInput,
    ): Promise<Result<CoachNotificationSettings, CoachSettingsSaveError>> => {
      if (!userId) {
        return fail({
          kind: "api",
          code: "unauthorized",
          message: t("coach:words.signedOut"),
        });
      }
      const result = await api.putCoachNotificationSettings(input);
      if (result.ok)
        storage.cacheCoachNotificationSettings(userId, result.value);
      else if (result.error.current) {
        storage.cacheCoachNotificationSettings(userId, result.error.current);
      }
      return result;
    },
    [api, storage, userId],
  );
}
