import { eq } from "drizzle-orm";
import { profiles } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { NotificationDispatcher } from "../notifications/push/notificationDispatcher";
import {
  notice,
  type OnBehalfAction,
} from "../notifications/text/notificationText";
import type { NotificationType } from "../repositories/notificationRepository";

export interface TrainerOnBehalfNotificationArgs {
  /** The client the notification is delivered TO (`notifications.user_id`). */
  clientId: string;
  /** The acting trainer — used to resolve the coach's display name. */
  trainerId: string;
  type: NotificationType;
  /** What the coach did: picks the title and message. */
  action: OnBehalfAction;
  /** Deep-link route per cross-cuts § 5 (stored under `data.deepLink`). */
  deepLink: string;
  relatedEntityType: string;
  relatedEntityId: string;
  /** PER-262: hold the push until then, in case a chat reply says the same. */
  pushHeldUntil?: Date;
}

/**
 * Best-effort emit of a trainer on-behalf notification TO THE CLIENT, called
 * AFTER the on-behalf write has committed (Phase 3 / cross-cuts § 5). These
 * notification types default opt-in "on".
 *
 * This NEVER throws: the target row is already committed, so a notification
 * hiccup (missing profile, push failure, transient DB error) must not fail the
 * action — same posture as the streak post-commit advance in
 * `logClientMeasurementOnBehalf` and the trainer notification in the
 * accept-invite-code handler. Errors are logged and swallowed.
 *
 * The coach's display name is resolved from `profiles.full_name`; if absent
 * the message falls back to "your coach".
 */
export async function emitTrainerOnBehalfNotification(
  args: TrainerOnBehalfNotificationArgs,
): Promise<void> {
  try {
    const rows = await getDb()
      .select({ fullName: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.id, args.trainerId))
      .limit(1);

    await new NotificationDispatcher().createAndDispatch(args.clientId, {
      type: args.type,
      ...notice("onBehalf", {
        action: args.action,
        coach: rows[0]?.fullName || null,
      }),
      relatedEntityType: args.relatedEntityType,
      relatedEntityId: args.relatedEntityId,
      data: { deepLink: args.deepLink },
      ...(args.pushHeldUntil ? { pushHeldUntil: args.pushHeldUntil } : {}),
    });
  } catch (err) {
    console.error(
      `[trainer-on-behalf] failed to emit ${args.type} notification for client ${args.clientId}`,
      err,
    );
  }
}
