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
/** Each holds a connection: fewer than the pool has (`packages/db` client.ts). */
const AT_ONCE = 3;
/** Rows read by one run. The next takes the rest. */
const PER_RUN = 500;

type Chat = Pick<ChatChannel, "relationshipId" | "trainerId" | "clientId">;
type Message = Pick<StreamMessage, "id" | "senderId">;

/**
 * Lists a message as having a translation, before Stream gets it. False when it
 * may not have one: the check and the row are one transaction, so an agreement
 * that ends afterwards always finds the row.
 *
 * `unsure` when the row was missing or marked: a removal may have cleared the
 * message since the caller read it, or its call may still be on the way. From
 * here on none will start.
 */
export async function recordTranslation(
  chat: Chat,
  message: Message,
): Promise<false | "listed" | "unsure"> {
  return getDb().transaction(async (tx) => {
    // First, while nothing else is held: a removal can have this row for as
    // long as Stream takes, and turning translation off must not wait for it.
    const [row] = await tx
      .select({ removeAt: chatTranslations.removeAt })
      .from(chatTranslations)
      .where(eq(chatTranslations.messageId, message.id))
      .for("update");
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
    return row && !row.removeAt ? "listed" : "unsure";
  });
}

/**
 * Clears one message in Stream if it is still marked. Its row is held
 * meanwhile, so a client who agrees again either keeps the translation or gets
 * a new one: `recordTranslation` waits, for at most Stream's 8 s timeout.
 * Turning translation off doesn't wait: it only touches rows not yet marked.
 */
async function clearIfMarked(
  stream: StreamChatClient,
  messageId: string,
): Promise<"cleared" | "not_marked"> {
  const result = await getDb().transaction(async (tx) => {
    const thisOne = eq(chatTranslations.messageId, messageId);
    const [row] = await tx
      .select({ senderId: chatTranslations.senderId })
      .from(chatTranslations)
      .where(and(thisOne, isNotNull(chatTranslations.removeAt)))
      .for("update");
    if (!row) return { status: "not_marked" as const };
    try {
      await stream.clearMessageTranslation(messageId, row.senderId);
    } catch (error) {
      // To the back of the line, so it never holds up the others.
      await tx
        .update(chatTranslations)
        .set({ removeAt: sql`now()` })
        .where(thisOne);
      return { status: "failed" as const, error };
    }
    // One saved a moment ago may still be on its way to Stream: its row stays,
    // and a later run clears it once more.
    await tx
      .delete(chatTranslations)
      .where(
        and(
          thisOne,
          lte(
            chatTranslations.savedAt,
            new Date(Date.now() - MAY_STILL_BE_SAVING_MS),
          ),
        ),
      );
    return { status: "cleared" as const };
  });
  // Thrown out here, so that its new place in the line is kept.
  if (result.status === "failed") throw result.error;
  return result.status;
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
  await clearIfMarked(stream, message.id);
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
    .select({ id: chatTranslations.messageId })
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
      marked.slice(at, at + AT_ONCE).map(({ id }) => clearIfMarked(stream, id)),
    );
    const failed = results.filter((r) => r.status === "rejected").length;
    outcome.failed += failed;
    outcome.removed += results.filter(
      (r) => r.status === "fulfilled" && r.value === "cleared",
    ).length;
    // Stream is down or asks us to slow down.
    if (failed === results.length) break;
  }
  return outcome;
}
