import type {
  CoachEventRemoval,
  CoachFeedPage,
  CoachTodayPayload,
} from "@/domain/models/coachNotifications";
import type { StoragePort, SyncQueueEntry } from "@/domain/ports/storage.port";
import { isAutoResolvableSyncEntry } from "@/domain/ports/sync.types";
import {
  withRead,
  withoutEvents,
  withoutItems,
} from "@/domain/services/coachNotifications.service";

/**
 * PER-131 part 2 (APP-C3 on iPhone): the offline side of the coach's
 * Notifications and Today (design C D6).
 *
 * Queued, so they work offline, and shown on the phone at once:
 *   - read marks (`POST /trainers/me/notifications/read`, `{ids}` or
 *     `{all: true}`; idempotent on the server);
 *   - removals from Notifications (`POST /trainers/me/notifications/dismiss`,
 *     PER-242; idempotent; Today keeps the events);
 *   - Today's done marks (`POST /trainers/me/today/:eventId/actioned`;
 *     idempotent).
 * A mark already waiting in the queue isn't queued twice, and reads keep
 * queued marks on top of the server's copy until they sync.
 */

export const COACH_EVENT_READ_ENTITY = "coach_event_read";
export const COACH_EVENT_REMOVED_ENTITY = "coach_event_removed";
export const COACH_TODAY_ACTIONED_ENTITY = "coach_today_actioned";

export const READ_ENDPOINT = "/trainers/me/notifications/read";

/** The route takes at most 500 ids in one body. */
const MAX_IDS = 500;

export type CoachNotificationsDeps = {
  storage: StoragePort;
  userId: string;
  now?: () => Date;
};

function nowIso(deps: CoachNotificationsDeps): string {
  return (deps.now?.() ?? new Date()).toISOString();
}

function newKey(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function parseObject(payload: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(payload) as unknown;
    return typeof v === "object" && v !== null && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Queue rows of one type for this user that can still reach the server. */
export function liveEntries(
  storage: StoragePort,
  entityType: string,
  userId: string,
): SyncQueueEntry[] {
  return storage
    .getUncompletedMutations()
    .filter(
      (e) =>
        e.entityType === entityType &&
        e.entityId?.startsWith(`${userId}:`) === true &&
        isAutoResolvableSyncEntry(e),
    );
}

/** What the queued read marks cover: every event, or these ids. */
export function queuedReads(
  storage: StoragePort,
  userId: string,
): Set<string> | "all" {
  const ids = new Set<string>();
  for (const e of liveEntries(storage, COACH_EVENT_READ_ENTITY, userId)) {
    const body = parseObject(e.payload);
    if (body?.all === true) return "all";
    if (Array.isArray(body?.ids)) {
      for (const id of body.ids) if (typeof id === "string") ids.add(id);
    }
  }
  return ids;
}

/** The Today items with a done mark still queued. */
export function queuedActioned(
  storage: StoragePort,
  userId: string,
): Set<string> {
  return new Set(
    liveEntries(storage, COACH_TODAY_ACTIONED_ENTITY, userId).map((e) =>
      e.entityId!.slice(userId.length + 1),
    ),
  );
}

// ── Read marks ────────────────────────────────────────────────────────────────

/**
 * Mark events read, offline too. The feed shows them read at once and the
 * mark waits in the queue. Ids already covered by a queued mark aren't sent
 * again. Returns false when there was nothing new to mark.
 */
export function markCoachEventsReadCommand(
  deps: CoachNotificationsDeps,
  ids: readonly string[] | "all",
): boolean {
  const { storage, userId } = deps;
  const queued = queuedReads(storage, userId);
  const fresh =
    ids === "all"
      ? "all"
      : queued === "all"
        ? []
        : [...new Set(ids)].filter((id) => !queued.has(id));
  if (fresh !== "all" && fresh.length === 0) return false;

  const cached = storage.getCachedCoachNotifications(userId);
  if (cached) {
    storage.cacheCoachNotifications(
      userId,
      withRead(cached, fresh === "all" ? "all" : new Set(fresh), nowIso(deps)),
    );
  }
  const bodies =
    fresh === "all"
      ? [{ all: true }]
      : Array.from({ length: Math.ceil(fresh.length / MAX_IDS) }, (_, i) => ({
          ids: fresh.slice(i * MAX_IDS, (i + 1) * MAX_IDS),
        }));
  for (const payload of bodies) {
    storage.enqueueMutation({
      entityType: COACH_EVENT_READ_ENTITY,
      entityId: `${userId}:${newKey()}`,
      operation: "update",
      payload,
      endpoint: READ_ENDPOINT,
      method: "POST",
    });
  }
  return true;
}

// ── Removals ──────────────────────────────────────────────────────────────────

export const REMOVE_ENDPOINT = "/trainers/me/notifications/dismiss";

/** Take events off Notifications, offline too: gone at once, sent when it can. */
export function removeCoachEventsCommand(
  { storage, userId }: CoachNotificationsDeps,
  removal: CoachEventRemoval,
): void {
  const cached = storage.getCachedCoachNotifications(userId);
  if (cached) {
    storage.cacheCoachNotifications(userId, withoutEvents(cached, removal));
  }
  storage.enqueueMutation({
    entityType: COACH_EVENT_REMOVED_ENTITY,
    entityId: `${userId}:${newKey()}`,
    operation: "update",
    payload: removal,
    endpoint: REMOVE_ENDPOINT,
    method: "POST",
  });
}

// ── Today's done marks ────────────────────────────────────────────────────────

export function actionedEndpoint(eventId: string): string {
  return `/trainers/me/today/${encodeURIComponent(eventId)}/actioned`;
}

/**
 * Mark a Today item done, offline too: it leaves the queue (and its counts)
 * at once and the mark waits in the sync queue.
 */
export function markTodayActionedCommand(
  deps: CoachNotificationsDeps,
  eventId: string,
): void {
  const { storage, userId } = deps;
  const cached = storage.getCachedCoachToday(userId);
  if (cached) {
    storage.cacheCoachToday(userId, withoutItems(cached, new Set([eventId])));
  }
  if (queuedActioned(storage, userId).has(eventId)) return;
  storage.enqueueMutation({
    entityType: COACH_TODAY_ACTIONED_ENTITY,
    entityId: `${userId}:${eventId}`,
    operation: "update",
    payload: {},
    endpoint: actionedEndpoint(eventId),
    method: "POST",
  });
}

/**
 * A queued done mark the server answered 404 `event_not_found`: the item is
 * gone (coaching ended, or it was never this coach's), so there's nothing
 * left to mark. Resolved, never retried.
 */
export function isGoneTodayActioned(
  entry: SyncQueueEntry,
  status: number,
): boolean {
  return entry.entityType === COACH_TODAY_ACTIONED_ENTITY && status === 404;
}

// ── Reconcile reads with queued intent ────────────────────────────────────────

/** The feed read keeps removals and read marks still waiting to sync. */
export function reconcileCoachFeed(
  storage: StoragePort,
  userId: string,
  server: CoachFeedPage,
): CoachFeedPage {
  const feed = liveEntries(storage, COACH_EVENT_REMOVED_ENTITY, userId).reduce(
    (page, e) =>
      withoutEvents(page, JSON.parse(e.payload) as CoachEventRemoval),
    server,
  );
  const queued = queuedReads(storage, userId);
  if (queued !== "all" && queued.size === 0) return feed;
  return withRead(feed, queued, new Date().toISOString());
}

/** Today's read leaves out items whose done mark is still queued. */
export function reconcileCoachToday(
  storage: StoragePort,
  userId: string,
  server: CoachTodayPayload,
): CoachTodayPayload {
  const queued = queuedActioned(storage, userId);
  return queued.size === 0 ? server : withoutItems(server, queued);
}
