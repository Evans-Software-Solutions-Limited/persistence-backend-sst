import type { SQSEvent } from "aws-lambda";
import { parseClientInviteMessage } from "./clientInviteQueue";
import { deliverClientInvite, type DeliveryDeps } from "./clientInviteDelivery";

/**
 * The `ClientInviteQueue` consumer (`infra/invites.ts`, batch size 1).
 *
 * Throwing is the retry: the message stays on the queue, comes back after the
 * visibility timeout and, after the redrive limit, goes to the DLQ. So this
 * throws only when `deliverClientInvite` says a step could succeed later.
 * A redelivery (SQS is at-least-once) or a retry sends nothing twice: the
 * email has a per-code Idempotency-Key and the notice is skipped when one
 * already exists for the code.
 */
export async function handleClientInviteEvent(
  event: SQSEvent,
  deps?: DeliveryDeps,
): Promise<{ status: string }> {
  const record = event.Records?.[0];
  if (!record) return { status: "empty" };
  const message = parseClientInviteMessage(record.body);
  if (!message) {
    // No retry can fix a malformed body: drop it (ids only in the log).
    console.error(
      `[client-invite:summary] ${JSON.stringify({
        status: "unparseable",
        messageId: record.messageId,
      })}`,
    );
    return { status: "unparseable" };
  }
  const outcome = await deliverClientInvite(
    message.trainerId,
    message.profileId,
    message.code,
    deps,
  );
  console.log(
    `[client-invite:summary] ${JSON.stringify({
      profileId: message.profileId,
      messageId: record.messageId,
      ...outcome,
    })}`,
  );
  if (outcome.retry) {
    throw new Error(
      `client invite delivery for profile ${message.profileId} will be retried`,
    );
  }
  return { status: outcome.status };
}
