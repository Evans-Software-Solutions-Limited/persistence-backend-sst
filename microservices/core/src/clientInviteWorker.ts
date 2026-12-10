import type { SQSEvent } from "aws-lambda";
import { initSentry, wrapLambda } from "./shared/sentry";
import { handleClientInviteEvent } from "./application/coaching/clientInviteWorker";

/**
 * Client invite delivery worker, subscribed to `ClientInviteQueue` in
 * `infra/invites.ts`. The logic (and why a throw means "retry") is in
 * `application/coaching/clientInviteWorker.ts`.
 */
initSentry();
export const handler = wrapLambda(async (event: SQSEvent) =>
  handleClientInviteEvent(event),
);
