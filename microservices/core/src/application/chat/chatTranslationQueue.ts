import { sendToQueue } from "../translation/translationQueues";

/**
 * The queue of chat messages to translate (`infra/translation.ts`). A queued
 * item is the Stream message id and nothing else: no text, no people.
 */
export interface ChatTranslationQueue {
  send(messageId: string): Promise<void>;
}

export const sqsChatTranslationQueue: ChatTranslationQueue = {
  send: (messageId) =>
    sendToQueue("ChatTranslationQueue", "CHAT_TRANSLATION_QUEUE_URL", {
      messageId,
    }),
};

/** The message id in a queue body; null when it isn't one of ours. */
export function parseChatTranslationMessage(body: string): string | null {
  try {
    const id = (JSON.parse(body) as { messageId?: unknown } | null)?.messageId;
    return typeof id === "string" && id !== "" ? id : null;
  } catch {
    return null;
  }
}
