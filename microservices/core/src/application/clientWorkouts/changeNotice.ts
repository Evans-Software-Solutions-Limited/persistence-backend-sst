import { and, eq, gt, lt } from "drizzle-orm";
import { trainerActionsAudit } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import {
  NotificationRepository,
  WORKOUT_CHANGE,
} from "../repositories/notificationRepository";
import { emitTrainerOnBehalfNotification } from "../trainers/onBehalfNotifications";
import type { ClientToTell } from "./clientWorkoutsRepository";

/** Telling a client their coach changed a workout, once (PER-262). */

/** How long the coach has to send the chat reply they started from. */
export const REPLY_WINDOW_MS = 30 * 60_000;

/**
 * One notification for each client. With `replyFollows`, the push of the
 * client the coach is replying to waits for that reply (`noteChangeReply`).
 */
export async function tellClients(p: {
  trainerId: string;
  tell: readonly ClientToTell[];
  workoutId: string;
  /** The client whose chat this came from. */
  replyTo: string | null;
}): Promise<void> {
  await Promise.all(
    p.tell.map(({ clientId, changeId }) =>
      emitTrainerOnBehalfNotification({
        clientId,
        trainerId: p.trainerId,
        type: "workout_assigned",
        action: "workoutChanged",
        deepLink: `/workouts/${p.workoutId}`,
        relatedEntityType: WORKOUT_CHANGE,
        relatedEntityId: changeId,
        ...(clientId === p.replyTo
          ? { pushHeldUntil: new Date(Date.now() + REPLY_WINDOW_MS) }
          : {}),
      }),
    ),
  );
}

/** The window, and until the check after it has run. */
const HELD_AT_MOST_MS = 2 * REPLY_WINDOW_MS;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The coach's chat message says it is about a change: the message is the
 * client's alert, so the change's own is read and not pushed. The id comes
 * from the message, so it must be this coach's change for this client. Never
 * throws: at worst the client is told twice.
 */
export async function noteChangeReply(
  chat: { trainerId: string; clientId: string },
  changeId: string | null,
): Promise<void> {
  if (!changeId || !UUID.test(changeId)) return;
  try {
    const { id, trainerId, clientId, actionType, createdAt } =
      trainerActionsAudit;
    const theirs = and(
      eq(trainerId, chat.trainerId),
      eq(clientId, chat.clientId),
      eq(actionType, "workout_swapped"),
    );
    const db = getDb();
    const [change] = await db
      .select({ id, createdAt })
      .from(trainerActionsAudit)
      .where(and(eq(id, changeId), theirs))
      .limit(1);
    if (!change) return;
    // Saved more than once before this one reply: it is about those too.
    const at = change.createdAt;
    const earlier = await db
      .select({ id })
      .from(trainerActionsAudit)
      .where(
        and(
          theirs,
          lt(createdAt, at),
          gt(createdAt, new Date(at.getTime() - HELD_AT_MOST_MS)),
        ),
      );
    await new NotificationRepository().releaseHeldPush(
      chat.clientId,
      change.id,
      earlier.map((e) => e.id),
    );
  } catch (err) {
    console.error("[workout-change] reply not matched", err);
  }
}
