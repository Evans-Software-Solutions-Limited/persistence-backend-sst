import { and, eq } from "drizzle-orm";
import {
  notifications,
  profiles,
  type togetherSentWorkouts,
} from "@persistence/db/schema";
import { NotificationDispatcher } from "../notifications/push/notificationDispatcher";
import {
  NotificationRepository,
  type AppNotification,
} from "../repositories/notificationRepository";
import { SENT_WORKOUT_ENTITY } from "./onePhoneAccess";
import type { TogetherTx } from "./shared";
import { notice } from "../notifications/text/notificationText";

type SentWorkout = typeof togetherSentWorkouts.$inferSelect;
export type RecipientNotice = "received" | "reminder" | "last_reminder";
/** A save sends the sender nothing: they see it in the workout's status. */
export type SenderNotice = "not_saved" | "expired";
/** Written in the transaction, pushed by the caller once it has committed. */
export interface PendingNotice {
  userId: string;
  notification: AppNotification;
}

const DEFAULT_TIME_ZONE = "Europe/London";
async function person(tx: TogetherTx, userId: string) {
  const [row] = await tx
    .select({ name: profiles.fullName, timeZone: profiles.timezone })
    .from(profiles)
    .where(eq(profiles.id, userId));
  return {
    firstName: row?.name?.trim().split(/\s+/)[0] || null,
    timeZone: row?.timeZone || DEFAULT_TIME_ZONE,
  };
}
/** Copy from the signed-off canvas (PER-252, P1). Times are the recipient's. */
export function recipientCopy(
  action: RecipientNotice,
  sender: string | null,
  workout: Pick<SentWorkout, "workoutName" | "startedAt" | "expiresAt">,
  timeZone: string,
  now: Date,
) {
  const shared = { sender, workout: workout.workoutName, timeZone };
  const expiresAt = workout.expiresAt.toISOString();
  switch (action) {
    case "received":
      return notice("sentWorkoutReceived", {
        ...shared,
        startedAt: workout.startedAt.toISOString(),
      });
    case "reminder":
      return notice("sentWorkoutReminder", { ...shared, expiresAt });
    case "last_reminder":
      return notice("sentWorkoutLastReminder", {
        ...shared,
        expiresAt,
        now: now.toISOString(),
      });
  }
}
export function senderCopy(
  action: SenderNotice,
  recipient: string | null,
  workoutName: string,
) {
  return notice(
    action === "not_saved" ? "sentWorkoutNotSaved" : "sentWorkoutExpired",
    { recipient },
    workoutName,
  );
}

/** A reminder replaces the earlier row, so one workout is one notification. */
export async function noticeForRecipient(
  tx: TogetherTx,
  workout: SentWorkout,
  action: RecipientNotice,
  now: Date,
): Promise<PendingNotice> {
  const sender = await person(tx, workout.senderId);
  const recipient = await person(tx, workout.recipientId);
  await tx
    .delete(notifications)
    .where(
      and(
        eq(notifications.userId, workout.recipientId),
        eq(notifications.relatedEntityType, SENT_WORKOUT_ENTITY),
        eq(notifications.relatedEntityId, workout.id),
      ),
    );
  return {
    userId: workout.recipientId,
    notification: await new NotificationRepository().create(
      workout.recipientId,
      {
        type: "sent_workout",
        ...recipientCopy(
          action,
          sender.firstName,
          workout,
          recipient.timeZone,
          now,
        ),
        data: {
          action,
          sentWorkoutId: workout.id,
          // A custom-scheme link: a build without the screen opens Home.
          deepLink: `persistencemobile://together/sent-workouts/${workout.id}`,
        },
        relatedEntityType: SENT_WORKOUT_ENTITY,
        relatedEntityId: workout.id,
      },
      tx,
    ),
  };
}
/** Tells the sender the outcome only: never sets, ratings or a reason. */
export async function noticeForSender(
  tx: TogetherTx,
  workout: SentWorkout,
  action: SenderNotice,
): Promise<PendingNotice> {
  const recipient = await person(tx, workout.recipientId);
  return {
    userId: workout.senderId,
    notification: await new NotificationRepository().create(
      workout.senderId,
      {
        type: "sent_workout",
        ...senderCopy(action, recipient.firstName, workout.workoutName),
        data: {
          action,
          sentWorkoutId: workout.id,
          clientWorkoutId: workout.clientWorkoutId,
          deepLink: `persistencemobile://together/sent-workouts/sent/${workout.clientWorkoutId}`,
        },
        relatedEntityType: SENT_WORKOUT_ENTITY,
        relatedEntityId: workout.id,
      },
      tx,
    ),
  };
}
/** Best effort after commit; the dispatcher logs and swallows failures. */
export async function pushNotice(notice: PendingNotice | undefined) {
  if (notice)
    await new NotificationDispatcher().dispatchExisting(
      notice.userId,
      notice.notification,
    );
}
