import { and, eq, or } from "drizzle-orm";
import { chatChannels, chatTranslationReports } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { isLanguage } from "@persistence/i18n";
import { currentTranslation } from "./messageTranslation";
import { STREAM_CHANNEL_TYPE, type StreamChatClient } from "./streamClient";

/**
 * "Report translation" on a chat message (PER-246, M3). Keeps who reported it,
 * Stream's message id, the chat, the language and the time. Never any text,
 * and nothing happens automatically.
 *
 * The message is read from Stream first, so only the id of a real message with
 * a translation of ours is ever kept, never something a caller typed. A chat
 * that has ended can still be read, so its translations can be reported too.
 */
export async function reportChatTranslation(
  stream: StreamChatClient,
  input: { reporterId: string; channelId: string; messageId: string },
): Promise<"reported" | "not_found"> {
  const { reporterId, channelId, messageId } = input;
  const db = getDb();
  const [chat] = await db
    .select({ relationshipId: chatChannels.relationshipId })
    .from(chatChannels)
    .where(
      and(
        eq(chatChannels.streamChannelType, STREAM_CHANNEL_TYPE),
        eq(chatChannels.streamChannelId, channelId),
        or(
          eq(chatChannels.trainerId, reporterId),
          eq(chatChannels.clientId, reporterId),
        ),
      ),
    )
    .limit(1);
  if (!chat) return "not_found";

  const message = await stream.getMessage(messageId);
  if (
    !message ||
    message.deleted ||
    message.channelType !== STREAM_CHANNEL_TYPE ||
    message.channelId !== channelId
  ) {
    return "not_found";
  }
  const { language } = (message.translation ?? {}) as { language?: unknown };
  const ours =
    isLanguage(language) &&
    currentTranslation(message, language, stream.translationKeys);
  if (!ours || ours.status !== "translated") return "not_found";

  await db
    .insert(chatTranslationReports)
    .values({
      reporterId,
      relationshipId: chat.relationshipId,
      messageId,
      language: ours.language,
    })
    .onConflictDoNothing();
  return "reported";
}
