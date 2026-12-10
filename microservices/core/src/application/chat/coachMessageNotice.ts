import { eq, sql } from "drizzle-orm";
import { profiles } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { NotificationRepository } from "../repositories/notificationRepository";

/**
 * The athlete's in-app row for messages from their coach (the coach side has
 * `message_received` coach events; the athlete had nothing in-app, so with
 * push off a coach's message went unseen until they opened the thread).
 *
 * One UNREAD row per coaching thread: the first message writes it, later
 * ones bump it in place ("3 new messages", moved to the top) instead of
 * stacking a row per message. Once the athlete reads it, the next message
 * starts a new row. A Stream retry of a message already counted changes
 * nothing (`data.messageIds`, the row's recent ids). Webhooks for one thread
 * can run at once in separate Lambdas, so the read-then-write holds a
 * per-thread advisory lock for its transaction. The row is never pushed: Stream already pushes the
 * message to a registered phone. Message text is never stored.
 *
 * Tapping it opens the thread (`data.deepLink`, an absolute app path, which
 * every app build passes through).
 */

export const COACH_MESSAGE_TYPE = "coach_message" as const;

export interface CoachMessageNoticeInput {
  clientId: string;
  trainerId: string;
  relationshipId: string;
  /** Stream's channel id: the app's thread route is keyed by it. */
  streamChannelId: string;
  messageId: string;
}

/** The app route of the athlete's thread. */
export function coachThreadDeepLink(streamChannelId: string): string {
  return `/(app)/chat/${encodeURIComponent(streamChannelId)}`;
}

export function coachMessageText(
  coachName: string,
  count: number,
): { title: string; message: string } {
  const name = coachName.trim();
  return {
    title: name
      ? `${name} sent you a message`
      : "Your coach sent you a message",
    message: count > 1 ? `${count} new messages. Tap to read.` : "Tap to read.",
  };
}

async function coachFirstName(trainerId: string): Promise<string> {
  const rows = await getDb()
    .select({ fullName: profiles.fullName })
    .from(profiles)
    .where(eq(profiles.id, trainerId))
    .limit(1);
  return rows[0]?.fullName?.trim().split(/\s+/)[0] ?? "";
}

const countOf = (data: Record<string, unknown>): number =>
  typeof data.count === "number" && data.count > 0 ? data.count : 1;

/** How many message ids an unread row remembers to skip Stream retries. */
export const REMEMBERED_MESSAGE_IDS = 50;

/** The ids already counted on a row (older rows only kept the last one). */
function countedIds(data: Record<string, unknown>): string[] {
  const ids = Array.isArray(data.messageIds)
    ? data.messageIds.filter((x): x is string => typeof x === "string")
    : [];
  const last = data.lastMessageId;
  return typeof last === "string" && !ids.includes(last) ? [...ids, last] : ids;
}

/** Write or bump the athlete's row. Never throws: the webhook still answers. */
export async function noteCoachMessageForAthlete(
  input: CoachMessageNoticeInput,
  repo: NotificationRepository = new NotificationRepository(),
): Promise<void> {
  try {
    const name = await coachFirstName(input.trainerId);
    const deepLink = coachThreadDeepLink(input.streamChannelId);
    await getDb().transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`coach_message_${input.clientId}_${input.relationshipId}`}))`,
      );
      const latest = await repo.latestForEntity(
        input.clientId,
        COACH_MESSAGE_TYPE,
        input.relationshipId,
        tx,
      );
      // Stream retries webhooks: a message never counts twice.
      if (latest && countedIds(latest.data).includes(input.messageId)) return;
      if (latest && !latest.isRead) {
        const count = countOf(latest.data) + 1;
        const bumped = await repo.refreshUnread(
          input.clientId,
          latest.id,
          {
            ...coachMessageText(name, count),
            data: {
              ...latest.data,
              count,
              lastMessageId: input.messageId,
              messageIds: [...countedIds(latest.data), input.messageId].slice(
                -REMEMBERED_MESSAGE_IDS,
              ),
              deepLink,
            },
          },
          tx,
        );
        if (bumped) return;
        // Read in the meantime: a new row below.
      }
      const text = coachMessageText(name, 1);
      await repo.create(
        input.clientId,
        {
          type: COACH_MESSAGE_TYPE,
          title: text.title,
          message: text.message,
          data: {
            count: 1,
            lastMessageId: input.messageId,
            messageIds: [input.messageId],
            channelId: input.streamChannelId,
            deepLink,
          },
          relatedEntityType: "coaching_relationship",
          relatedEntityId: input.relationshipId,
        },
        tx,
      );
    });
  } catch (err) {
    console.warn("[chat] athlete message notice failed", {
      relationshipId: input.relationshipId,
      error: err instanceof Error ? err.message : err,
    });
  }
}
