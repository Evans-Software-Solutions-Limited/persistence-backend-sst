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

/** The other kind of item: take this relationship's translations off again. */
export const queueChatTranslationRemoval = (
  relationshipId: string,
): Promise<void> =>
  sendToQueue("ChatTranslationQueue", "CHAT_TRANSLATION_QUEUE_URL", {
    removeFor: relationshipId,
  });

function idIn(body: string, field: "messageId" | "removeFor"): string | null {
  try {
    const id = (JSON.parse(body) as Record<string, unknown> | null)?.[field];
    return typeof id === "string" && id !== "" ? id : null;
  } catch {
    return null;
  }
}

/** The message id in a queue body; null when it isn't one of ours. */
export const parseChatTranslationMessage = (body: string): string | null =>
  idIn(body, "messageId");

/** The relationship in a removal; null for any other body. */
export const parseChatTranslationRemoval = (body: string): string | null =>
  idIn(body, "removeFor");
