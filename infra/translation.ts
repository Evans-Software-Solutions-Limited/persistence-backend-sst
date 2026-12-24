import {
  anthropicApiKey,
  databaseUrl,
  sentryDsn,
  streamApiKey,
  streamApiSecret,
} from "./secrets";
import { languageEnvironment } from "./languageFlag";
import { translationEnvironment } from "./translationFlag";

/**
 * Translation (PER-246): chat first, then coaching text below.
 *
 * Chat:
 *
 * Stream's webhook (on the API route) publishes `{ messageId }` when the two
 * people in a chat read different languages. This worker fetches the message
 * from Stream, translates it on the Claude API and saves the translation on the
 * Stream message. No message text is ever on the queue, in our database or in
 * a log.
 *
 * It exists on every stage but does nothing until the switch is on
 * (`translationFlag.ts`; always off in production). There is no Bedrock
 * permission here on purpose: translation must never fall back to it.
 */
export const chatTranslationDlq = new sst.aws.Queue("ChatTranslationDlq");

export const chatTranslationQueue = new sst.aws.Queue("ChatTranslationQueue", {
  // Must exceed the worker timeout, or SQS hands a message still being
  // translated to a second worker. It is also the wait before a retry.
  visibilityTimeout: "90 seconds",
  dlq: { queue: chatTranslationDlq.arn, retry: 3 },
});

export const chatTranslationWorker = chatTranslationQueue.subscribe(
  {
    handler: "microservices/core/src/chatTranslationWorker.handler",
    // One Claude call (20 s cap) and up to four Stream calls (8 s cap each), plus a
    // few small queries. Explicit: SST defaults a function to 20 s.
    timeout: "60 seconds",
    environment: {
      ...languageEnvironment($app.stage),
      ...translationEnvironment($app.stage, process.env.TRANSLATION_ENABLED),
      DATABASE_URL: databaseUrl.value,
      STREAM_API_KEY: streamApiKey.value,
      STREAM_API_SECRET: streamApiSecret.value,
      // Empty = translation is refused, whatever the switch says.
      ANTHROPIC_API_KEY: anthropicApiKey.value,
      // Sentry crash reporting (optional; empty DSN = disabled).
      SENTRY_DSN: sentryDsn.value,
    },
  },
  {
    // One message per invocation: a throw retries exactly that one.
    batch: { size: 1 },
    transform: {
      // Two at a time is about 40 messages a minute, and AWS's minimum. It
      // caps, doesn't reserve, so it is safe on staging's small quota.
      eventSourceMapping: { scalingConfig: { maximumConcurrency: 2 } },
    },
  },
);

/**
 * Coaching text: what a coach writes and their client reads (workouts, plans,
 * forms, briefs). When a client reads some with no translation yet, the API
 * publishes `{ readerId, items: [{ entity, id }] }`. This worker reads the text
 * from our database, translates it and saves it in `content_translations`. Same
 * switch and same rules as chat; no text on the queue or in a log.
 */
export const contentTranslationDlq = new sst.aws.Queue("ContentTranslationDlq");

export const contentTranslationQueue = new sst.aws.Queue(
  "ContentTranslationQueue",
  {
    // Must exceed the worker timeout, as above.
    visibilityTimeout: "180 seconds",
    dlq: { queue: contentTranslationDlq.arn, retry: 3 },
  },
);

export const contentTranslationWorker = contentTranslationQueue.subscribe(
  {
    handler: "microservices/core/src/contentTranslationWorker.handler",
    // Starts no new batch after 80 s; a batch is one 20 s Claude call wide.
    timeout: "120 seconds",
    // To queue what it didn't get to.
    link: [contentTranslationQueue],
    environment: {
      ...languageEnvironment($app.stage),
      ...translationEnvironment($app.stage, process.env.TRANSLATION_ENABLED),
      DATABASE_URL: databaseUrl.value,
      // Empty = translation is refused, whatever the switch says.
      ANTHROPIC_API_KEY: anthropicApiKey.value,
      // Sentry crash reporting (optional; empty DSN = disabled).
      SENTRY_DSN: sentryDsn.value,
    },
  },
  {
    batch: { size: 1 },
    transform: {
      // AWS's minimum. It caps, doesn't reserve, as above.
      eventSourceMapping: { scalingConfig: { maximumConcurrency: 2 } },
    },
  },
);
