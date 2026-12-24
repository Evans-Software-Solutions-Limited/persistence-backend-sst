import { and, asc, eq, isNotNull, lte, sql } from "drizzle-orm";
import { chatTranslations, type ChatChannel } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { mayTranslate } from "../translation/translationConsent";
import type { StreamChatClient, StreamMessage } from "./streamClient";

/**
 * Taking translations off chat messages again (PER-246, H8). They live on the
 * messages in Stream, so `chat_translations` lists which have one. When the
 * client stops agreeing, or coaching ends, the database marks them
 * (20261224120000_translation_consents.sql). The apps hide them at once; this
 * removes them, right away through the queue and every 15 minutes for whatever
 * Stream didn't take.
 */

/** Longer than a worker or a request that is saving one can still be running. */
const MAY_STILL_BE_SAVING_MS = 2 * 60_000;
const AT_ONCE = 5;
/** Rows read by one run. The next takes the rest. */
const PER_RUN = 500;

type Chat = Pick<ChatChannel, "relationshipId" | "trainerId" | "clientId">;
type Message = Pick<StreamMessage, "id" | "senderId">;

/**
 * Lists a message as having a translation, before Stream gets it. False when it
 * may not have one: the check and the row are one transaction, so an agreement
 * that ends afterwards always finds the row.
 */
export async function recordTranslation(
  chat: Chat,
  message: Message,
): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    if (!(await mayTranslate(tx, chat, true, { hold: true }))) return false;
    await tx
      .insert(chatTranslations)
      .values({
        messageId: message.id,
        relationshipId: chat.relationshipId,
        senderId: message.senderId,
      })
      .onConflictDoUpdate({
        target: chatTranslations.messageId,
        set: { savedAt: sql`now()`, removeAt: null },
      });
    return true;
  });
}

/**
 * Takes one off that was saved just as the agreement ended. It is marked first:
 * a run may already have dealt with the row before the translation landed.
 */
export async function forgetTranslation(
  stream: StreamChatClient,
  chat: Chat,
  message: Message,
): Promise<void> {
  await getDb()
    .insert(chatTranslations)
    .values({
      messageId: message.id,
      relationshipId: chat.relationshipId,
      senderId: message.senderId,
      removeAt: sql`now()`,
    })
    .onConflictDoUpdate({
      target: chatTranslations.messageId,
      set: { removeAt: sql`now()` },
    });
  await stream.clearMessageTranslation(message.id, message.senderId);
}

export interface RemovalOutcome {
  removed: number;
  /** Stream didn't take these. They stay marked for the next run. */
  failed: number;
}

/** Removes what is marked, for one relationship or for all of them. */
export async function removeChatTranslations(
  stream: StreamChatClient,
  {
    relationshipId,
    withinMs = 40_000,
  }: { relationshipId?: string; withinMs?: number } = {},
): Promise<RemovalOutcome> {
  const db = getDb();
  const startedAt = Date.now();
  const marked = await db
    .select({
      id: chatTranslations.messageId,
      senderId: chatTranslations.senderId,
    })
    .from(chatTranslations)
    .where(
      and(
        isNotNull(chatTranslations.removeAt),
        relationshipId
          ? eq(chatTranslations.relationshipId, relationshipId)
          : undefined,
      ),
    )
    .orderBy(asc(chatTranslations.removeAt))
    .limit(PER_RUN);

  const outcome = { removed: 0, failed: 0 };
  for (let at = 0; at < marked.length; at += AT_ONCE) {
    if (Date.now() - startedAt > withinMs) break;
    const results = await Promise.allSettled(
      marked.slice(at, at + AT_ONCE).map(async ({ id, senderId }) => {
        const stillMarked = and(
          eq(chatTranslations.messageId, id),
          isNotNull(chatTranslations.removeAt),
        );
        try {
          await stream.clearMessageTranslation(id, senderId);
        } catch (err) {
          // To the back of the line, so it never holds up the others.
          await db
            .update(chatTranslations)
            .set({ removeAt: sql`now()` })
            .where(stillMarked);
          throw err;
        }
        // One saved a moment ago may still be on its way to Stream: its row
        // stays, and a later run clears it once more.
        await db
          .delete(chatTranslations)
          .where(
            and(
              stillMarked,
              lte(
                chatTranslations.savedAt,
                new Date(Date.now() - MAY_STILL_BE_SAVING_MS),
              ),
            ),
          );
      }),
    );
    const failed = results.filter((r) => r.status === "rejected").length;
    outcome.failed += failed;
    outcome.removed += results.length - failed;
    // Stream is down or asks us to slow down.
    if (failed === results.length) break;
  }
  return outcome;
}
