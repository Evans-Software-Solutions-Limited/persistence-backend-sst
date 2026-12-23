import {
  databaseUrl,
  expoAccessToken,
  resendApiKey,
  sentryDsn,
} from "./secrets";
import { languageEnvironment } from "./languageFlag";

/**
 * Client invite delivery (POST /trainers/me/client-profiles/:id/invite).
 *
 * The API route only publishes `{ trainerId, profileId, code }`, the same
 * message for every address, and returns 201. This worker sends the invite
 * email and, when the address is a live account's, the `coach_invite`
 * notification and push. Moving that off the request is what keeps the
 * route's response time from showing the coach whether an address has an
 * account; an un-awaited promise in the API Lambda would not do, because the
 * runtime can freeze once the response is sent.
 *
 * Retries are safe (`application/coaching/clientInviteDelivery.ts`): the email
 * carries a per-code Idempotency-Key and the notice is skipped when one exists
 * for the code. The worker throws only for a failure a retry could fix.
 */
export const clientInviteDlq = new sst.aws.Queue("ClientInviteDlq");

export const clientInviteQueue = new sst.aws.Queue("ClientInviteQueue", {
  // Must exceed the worker timeout, or SQS hands a message still being
  // delivered to a second worker. 60 s worker + headroom.
  visibilityTimeout: "2 minutes",
  dlq: { queue: clientInviteDlq.arn, retry: 3 },
});

export const clientInviteWorker = clientInviteQueue.subscribe(
  {
    handler: "microservices/core/src/clientInviteWorker.handler",
    // One Resend send (10 s cap) beside one lookup and one notification
    // write + push. Explicit: SST defaults a function to 20 s.
    timeout: "60 seconds",
    environment: {
      ...languageEnvironment($app.stage),
      DATABASE_URL: databaseUrl.value,
      // The invite email. Empty = not configured: logged, not retried.
      RESEND_API_KEY: resendApiKey.value,
      // Same binding as the API route, so pushes work with Expo Enhanced
      // Security on. Optional.
      EXPO_ACCESS_TOKEN: expoAccessToken.value,
      // Sentry crash reporting (optional; empty DSN = disabled).
      SENTRY_DSN: sentryDsn.value,
    },
  },
  {
    // One invite per invocation: a throw retries exactly that message, with no
    // partial-batch reporting to get right.
    batch: { size: 1 },
    transform: {
      // Each worker holds DB sockets; invites are rare and small, so two at
      // a time is plenty (AWS floors this at 2). Caps, doesn't reserve.
      eventSourceMapping: { scalingConfig: { maximumConcurrency: 2 } },
    },
  },
);
