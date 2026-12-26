import type { SQSEvent } from "aws-lambda";
import { TranslationError } from "../translation/text";
import { getStreamClient } from "./chatChannels";
import {
  parseChatTranslationMessage,
  parseChatTranslationRemoval,
} from "./chatTranslationQueue";
import { removeChatTranslations } from "./chatTranslationRemoval";
import { StreamApiError } from "./streamClient";
import { translateChatMessage } from "./translateChatMessage";

/**
 * What went wrong, for a log or an error: never a provider's own words, which
 * could quote the message. Stream's answer is cut to its status and code.
 */
export function safeTranslationFailure(err: unknown): string {
  if (err instanceof TranslationError) return err.message;
  if (err instanceof StreamApiError) {
    return `stream ${err.status}${err.code === null ? "" : ` (code ${err.code})`}`;
  }
  return err instanceof Error ? err.name : "unknown error";
}

async function removeFrom(relationshipId: string): Promise<{ status: string }> {
  const stream = getStreamClient();
  if (!stream) return { status: "not_available" };
  const { removed, failed } = await removeChatTranslations(stream, {
    relationshipId,
  });
  console.log(
    `[chat-translation:summary] ${JSON.stringify({ relationshipId, removed, failed })}`,
  );
  // The queue tries again, and after that the scheduler does.
  if (failed > 0) {
    throw new Error(`chat translations not removed yet: ${failed}`);
  }
  return { status: "removed" };
}

/**
 * The `ChatTranslationQueue` consumer (`infra/translation.ts`, one message at a
 * time). Throwing is the retry: the item comes back later and, after three
 * tries, goes to the dead-letter queue. Until then, and if it never works, the
 * apps show the original.
 */
export async function handleChatTranslationEvent(
  event: SQSEvent,
): Promise<{ status: string }> {
  const record = event.Records?.[0];
  if (!record) return { status: "empty" };
  const removeFor = parseChatTranslationRemoval(record.body);
  if (removeFor) return removeFrom(removeFor);
  const messageId = parseChatTranslationMessage(record.body);
  if (!messageId) {
    console.error("[chat-translation:summary] unparseable queue item");
    return { status: "unparseable" };
  }
  let status: string;
  try {
    ({ status } = await translateChatMessage(getStreamClient(), messageId));
  } catch (err) {
    // A new error: the original's message or cause must not reach Sentry.
    throw new Error(
      `chat translation will be retried: ${safeTranslationFailure(err)}`,
    );
  }
  console.log(
    `[chat-translation:summary] ${JSON.stringify({ messageId, status })}`,
  );
  return { status };
}
