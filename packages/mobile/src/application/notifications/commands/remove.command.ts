/**
 * Remove notifications from the list (PER-242): gone at once on the phone, then
 * sent from the queue. The server hides them; what they were about isn't
 * touched.
 */

import type { Notification } from "@/domain/models/notification";
import type { StoragePort, SyncQueueEntry } from "@/domain/ports/storage.port";

/** Its own queue type: `pendingReadState` counts every "notification" as read. */
export const NOTIFICATION_REMOVAL_ENTITY = "notification-removal";

export function removeNotificationCommand(
  storage: StoragePort,
  { id, createdAt }: Pick<Notification, "id" | "createdAt">,
): void {
  storage.removeCachedNotification(id, createdAt);
  storage.enqueueMutation({
    entityType: NOTIFICATION_REMOVAL_ENTITY,
    entityId: id,
    operation: "update",
    payload: { seenAt: createdAt },
    endpoint: `/notifications/${id}/dismiss`,
    method: "POST",
  });
}

/** `seenAt`: the newest `createdAt` on screen, so later arrivals stay. */
export function clearNotificationsCommand(
  storage: StoragePort,
  seenAt: string,
): void {
  storage.removeCachedNotificationsUpTo(seenAt);
  storage.enqueueMutation({
    entityType: NOTIFICATION_REMOVAL_ENTITY,
    operation: "update",
    payload: { seenAt },
    endpoint: "/notifications/dismiss",
    method: "POST",
  });
}

/** The server no longer has it (404), so there is nothing left to remove. */
export const isGoneNotificationRemoval = (
  entry: SyncQueueEntry,
  status: number,
): boolean =>
  entry.entityType === NOTIFICATION_REMOVAL_ENTITY && status === 404;
