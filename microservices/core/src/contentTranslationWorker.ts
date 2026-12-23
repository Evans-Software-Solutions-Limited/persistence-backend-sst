import type { SQSEvent } from "aws-lambda";
import { handleContentTranslationEvent } from "./application/translation/contentTranslationWorker";
import { initSentry, wrapLambda } from "./shared/sentry";

/**
 * Coaching text translation worker, subscribed to `ContentTranslationQueue` in
 * `infra/translation.ts`. The logic is in
 * `application/translation/contentTranslationWorker.ts`.
 */
initSentry();
export const handler = wrapLambda(async (event: SQSEvent) =>
  handleContentTranslationEvent(event),
);
