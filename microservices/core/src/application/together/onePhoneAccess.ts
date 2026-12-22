import { and, eq, inArray, isNotNull, or } from "drizzle-orm";
import {
  notifications,
  togetherOnePhoneSettings as settings,
  togetherPartnerPermissions as permissions,
  togetherSentWorkouts as sent,
} from "@persistence/db/schema";
import { evaluateTogetherEligibility } from "../entitlement/togetherEligibility";
import type { TogetherTx } from "./shared";

/** `related_entity_type` of every notification about a sent workout. */
export const SENT_WORKOUT_ENTITY = "sent_workout";

/** "Partners can log for me" is on and `owner` hasn't muted `partner`. */
export async function acceptsWorkoutsFrom(
  tx: TogetherTx,
  owner: string,
  partner: string,
) {
  const [own] = await tx
    .select({ partnersCanLog: settings.partnersCanLog })
    .from(settings)
    .where(eq(settings.userId, owner));
  if (own && !own.partnersCanLog) return false;
  const muted = await tx
    .select({ ownerId: permissions.ownerId })
    .from(permissions)
    .where(
      and(
        eq(permissions.ownerId, owner),
        eq(permissions.partnerId, partner),
        isNotNull(permissions.mutedSince),
      ),
    );
  return muted.length === 0;
}

/** The pick list's one flag. Callers must never say which part failed. */
export async function canReceiveOnePhoneWorkout(
  tx: TogetherTx,
  owner: string,
  partner: string,
) {
  return (
    (await acceptsWorkoutsFrom(tx, owner, partner)) &&
    (await evaluateTogetherEligibility(tx, owner))
  );
}

/**
 * Removing or blocking a partner: workouts waiting between the two go, with
 * their notifications, and previous numbers stop both ways. A block also takes
 * the notifications of settled workouts, since they name the other person. A
 * mute stays, so adding the person again doesn't quietly undo it. Caller holds
 * both locks.
 */
export async function clearOnePhonePair(
  tx: TogetherTx,
  a: string,
  b: string,
  reason: "block" | "friend_removed",
) {
  const between = or(
    and(eq(sent.senderId, a), eq(sent.recipientId, b)),
    and(eq(sent.senderId, b), eq(sent.recipientId, a)),
  );
  const waiting = and(eq(sent.status, "waiting"), between);
  // Before the workouts go: the notifications are found through them.
  await tx.delete(notifications).where(
    and(
      inArray(notifications.userId, [a, b]),
      eq(notifications.relatedEntityType, SENT_WORKOUT_ENTITY),
      inArray(
        notifications.relatedEntityId,
        tx
          .select({ id: sent.id })
          .from(sent)
          .where(reason === "block" ? between : waiting),
      ),
    ),
  );
  await tx.delete(sent).where(waiting);
  await tx
    .update(permissions)
    .set({ previousNumbersSince: null })
    .where(
      or(
        and(eq(permissions.ownerId, a), eq(permissions.partnerId, b)),
        and(eq(permissions.ownerId, b), eq(permissions.partnerId, a)),
      ),
    );
}
