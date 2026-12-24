import type { SQSEvent } from "aws-lambda";
import { initSentry, wrapLambda } from "./shared/sentry";
import { handleChatTranslationEvent } from "./application/chat/chatTranslationWorker";

/**
 * Chat translation worker, subscribed to `ChatTranslationQueue` in
 * `infra/translation.ts`. The logic (and why a throw means "retry") is in
 * `application/chat/chatTranslationWorker.ts`.
 */
initSentry();
export const handler = wrapLambda(async (event: SQSEvent) =>
  handleChatTranslationEvent(event),
);
