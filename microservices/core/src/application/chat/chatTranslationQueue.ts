import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";

/**
 * The queue of chat messages to translate (`infra/translation.ts`). A queued
 * item is the Stream message id and nothing else: no text, no people.
 */
export interface ChatTranslationQueue {
  send(messageId: string): Promise<void>;
}

/** Stream gives the webhook 6 seconds; queueing must not use them up. */
const SEND_TIMEOUT_MS = 2_000;

function queueUrl(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Resource } = require("sst");
    if (Resource.ChatTranslationQueue?.url) {
      return Resource.ChatTranslationQueue.url as string;
    }
  } catch {
    // No linked resources outside a deployed Lambda: fall through.
  }
  const url = process.env.CHAT_TRANSLATION_QUEUE_URL?.trim();
  if (!url) throw new Error("chat translation queue is not configured");
  return url;
}

let client: SQSClient | null = null;

export const sqsChatTranslationQueue: ChatTranslationQueue = {
  async send(messageId) {
    const QueueUrl = queueUrl();
    client ??= new SQSClient({});
    await client.send(
      new SendMessageCommand({
        QueueUrl,
        MessageBody: JSON.stringify({ messageId }),
      }),
      { abortSignal: AbortSignal.timeout(SEND_TIMEOUT_MS) },
    );
  },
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
