import { and, eq } from "drizzle-orm";
import {
  chatChannels,
  ptClientRelationships,
  type ChatChannel,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { Language } from "@persistence/i18n";
import { AI_COSTS } from "@persistence/subscription-catalog/ai-costs";
import {
  languagesOffered,
  recipientLanguages,
} from "../notifications/text/recipientLanguage";
import type { AiUsageLogRepository } from "../repositories/aiUsageLogRepository";
import { mayTranslate } from "../translation/translationConsent";
import { translationOn } from "../translation/translationSwitch";
import {
  hasWords,
  MAX_TRANSLATABLE_CHARS,
  TranslationError,
} from "../translation/text";
import { metered } from "../translation/metered";
import { translateText } from "../translation/translator";
import { forgetTranslation, recordTranslation } from "./chatTranslationRemoval";
import {
  currentTranslation,
  fitsOnMessage,
  storedTranslation,
  type StoredTranslation,
} from "./messageTranslation";
import {
  STREAM_CHANNEL_TYPE,
  type StreamChatClient,
  type StreamMessage,
} from "./streamClient";

/**
 * Translates one chat message for the person it was sent to, and saves the
 * result on the Stream message (PER-246). Used by the queue's worker, and by
 * "Try again" in the apps.
 *
 * Everything is checked here again, from Stream and our own tables, because
 * things change while a message waits: the switch, either person's language,
 * the message itself, whether they still work together, and whether the client
 * still agrees to it.
 *
 * Message text is held in memory only. Nothing here logs it or stores it in
 * our database, and no error carries it.
 */

/** `ai_usage_log.endpoint` for these calls. */
export const CHAT_TRANSLATION_ENDPOINT =
  AI_COSTS.chat_translation.usageEndpoint;

/** "Try again" runs inside a 29 s request, beside a few Stream calls. */
const REQUEST_TIMEOUT_MS = 15_000;

/** Translations one person can cause in a day (UTC). */
export const DAILY_LIMIT = 500;

export type TranslateOutcome =
  /** The message now has a signed `translation` for its reader. */
  | { status: "saved" | "already"; translation: StoredTranslation }
  /** Both read the same language, or there are no words in it. */
  | { status: "not_needed" }
  /**
   * Deleted, or not a message between two people who work together, or one the
   * client hasn't agreed to have translated.
   */
  | { status: "not_found" }
  /** Edited while it was being translated; the edit is translated instead. */
  | { status: "changed" }
  | { status: "limit_reached" }
  /** No usable answer from the model, or Stream won't store it. */
  | { status: "unusable" }
  /** The switch is off, or a key is missing. */
  | { status: "not_available" };

/**
 * The open chat with this Stream id: coaching is active, neither account is
 * deleted, and the client agrees to translating what the two write. Ending coaching is how one person blocks the other here, and it
 * stops translation straight away, even before Stream has frozen the channel.
 */
async function openChat(channelId: string): Promise<ChatChannel | null> {
  const db = getDb();
  const rows = await db
    .select({ channel: chatChannels })
    .from(chatChannels)
    .innerJoin(
      ptClientRelationships,
      eq(ptClientRelationships.id, chatChannels.relationshipId),
    )
    .where(
      and(
        eq(chatChannels.streamChannelType, STREAM_CHANNEL_TYPE),
        eq(chatChannels.streamChannelId, channelId),
        eq(chatChannels.state, "active"),
        eq(ptClientRelationships.status, "active"),
      ),
    )
    .limit(1);
  const channel = rows[0]?.channel;
  if (!channel) return null;
  return (await mayTranslate(db, channel, true)) ? channel : null;
}

export interface ReaderLanguages {
  readerId: string;
  /** The reader's language, or null when both read the same one. */
  language: Language | null;
}

/** Who a message is for, and the language to put it in if it differs. */
export async function readerOf(
  chat: Pick<ChatChannel, "trainerId" | "clientId">,
  senderId: string,
): Promise<ReaderLanguages | null> {
  if (senderId !== chat.trainerId && senderId !== chat.clientId) return null;
  const readerId = senderId === chat.trainerId ? chat.clientId : chat.trainerId;
  if (!languagesOffered()) return { readerId, language: null };
  const languageOf = await recipientLanguages([senderId, readerId]);
  const language = languageOf(readerId);
  return {
    readerId,
    language: language === languageOf(senderId) ? null : language,
  };
}

const isWritten = (m: StreamMessage) =>
  !m.deleted && !m.shadowed && (m.type === "regular" || m.type === "reply");

export async function translateChatMessage(
  /**
   * Handed in, not looked up: `chatChannels.ts` reaches the photo code, and
   * nothing that calls a model may (`media/__tests__/noAiPhotos.test.ts`).
   */
  stream: StreamChatClient | null,
  messageId: string,
  /** Set for "Try again": who asked, and the chat they asked in. */
  request?: { userId: string; channelId: string },
  usageLog?: AiUsageLogRepository,
): Promise<TranslateOutcome> {
  if (!stream || !translationOn()) return { status: "not_available" };

  // Someone asking must be in the chat before Stream is asked anything.
  let chat: ChatChannel | null = null;
  if (request) {
    chat = await openChat(request.channelId);
    if (
      !chat ||
      (request.userId !== chat.trainerId && request.userId !== chat.clientId)
    ) {
      return { status: "not_found" };
    }
  }
  const message = await stream.getMessage(messageId);
  if (
    !message ||
    !isWritten(message) ||
    message.channelType !== STREAM_CHANNEL_TYPE ||
    (request && message.channelId !== request.channelId)
  ) {
    return { status: "not_found" };
  }
  chat ??= await openChat(message.channelId);
  if (!chat && message.translation) {
    // A message is only queued while it has no translation of ours, so this one
    // was saved as the chat closed and an earlier try couldn't clear it.
    await stream.clearMessageTranslation(messageId, message.senderId);
  }
  if (!chat) return { status: "not_found" };
  const reader = await readerOf(chat, message.senderId);
  if (!reader) return { status: "not_found" };
  const { language } = reader;
  if (!language || !hasWords(message.text)) return { status: "not_needed" };

  const existing = currentTranslation(
    message,
    language,
    stream.translationKeys,
  );
  // From here the message has a translation, or is about to: note which one it
  // is, so it can be taken off again when the client stops agreeing.
  const claim = () => recordTranslation(chat, message);
  if (existing) {
    const claimed = await claim();
    if (!claimed) return { status: "not_found" };
    // The client may have turned it off and on again: a removal can have taken
    // it off since we read the message. If so, it is translated again.
    const now =
      claimed === "listed" ? message : await stream.getMessage(messageId);
    if (!now || !isWritten(now)) return { status: "not_found" };
    if (now.text !== message.text) return { status: "changed" };
    const kept = currentTranslation(now, language, stream.translationKeys);
    if (kept) return { status: "already", translation: kept };
  }

  const save = async (
    t: Pick<StoredTranslation, "status" | "sourceLanguage" | "text">,
  ): Promise<TranslateOutcome> => {
    const make = (parts: typeof t) =>
      storedTranslation(
        messageId,
        message.text,
        { ...parts, language },
        stream.translationKeys,
      );
    const whole = make(t);
    const marker = () => make({ ...t, status: "too_long", text: null });
    let translation = fitsOnMessage(whole) ? whole : marker();
    // It may have been edited or deleted while the model was working.
    const now = await stream.getMessage(messageId);
    if (!now || !isWritten(now)) return { status: "not_found" };
    if (now.text !== message.text) return { status: "changed" };
    // So may the coaching or the agreement have ended, or either account been
    // set for deletion.
    if (!(await openChat(message.channelId)) || !(await claim())) {
      return { status: "not_found" };
    }
    const put = () =>
      stream.saveMessageTranslation(messageId, message.senderId, translation);
    let saved = await put();
    // The sender's own custom data may leave room for the small marker only.
    // It stops every "Try again" paying for a translation that can't be kept.
    if (saved === "refused" && translation.text !== null) {
      translation = marker();
      saved = await put();
    }
    // No room even for that. The worker doesn't retry, so what limits repeats
    // is that each edit or "Try again" counts towards someone's DAILY_LIMIT.
    if (saved === "refused") {
      console.warn("[chat-translation] Stream refused the save", { messageId });
      return { status: "unusable" };
    }
    if (saved === "gone") return { status: "not_found" };
    // Stream can't be locked, so the chat may have closed during the write. If
    // clearing fails this throws. It is on the list to be cleared by then.
    if (!(await openChat(message.channelId))) {
      await forgetTranslation(stream, chat, message);
      return { status: "not_found" };
    }
    return { status: "saved", translation };
  };

  if (message.text.length > MAX_TRANSLATABLE_CHARS) {
    return save({ status: "too_long", sourceLanguage: null, text: null });
  }

  // Reading the message from Stream took a moment.
  if (!(await openChat(message.channelId))) return { status: "not_found" };

  // Automatic translations count towards the sender's allowance, "Try again"
  // towards the person who asked. The count is taken before the paid call.
  try {
    const translated = await metered(
      {
        userId: request?.userId ?? message.senderId,
        endpoint: CHAT_TRANSLATION_ENDPOINT,
        dailyLimit: DAILY_LIMIT,
      },
      () =>
        translateText(
          message.text,
          language,
          request ? REQUEST_TIMEOUT_MS : undefined,
        ),
      usageLog,
    );
    if (!translated) return { status: "limit_reached" };
    const { text, sourceLanguage } = translated;
    return await save(
      sourceLanguage === language || text === message.text.trim()
        ? { status: "not_needed", sourceLanguage, text: null }
        : { status: "translated", sourceLanguage, text },
    );
  } catch (err) {
    if (err instanceof TranslationError && err.reason !== "provider") {
      return {
        status: err.reason === "unusable" ? "unusable" : "not_available",
      };
    }
    throw err;
  }
}
