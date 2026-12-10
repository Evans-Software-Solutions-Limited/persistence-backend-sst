import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";

/**
 * The client-invite delivery queue (`ClientInviteQueue`, `infra/invites.ts`).
 *
 * The invite route publishes one message per issued invite, the same message
 * for every address, and returns. The worker (`clientInviteWorker.ts`) does
 * everything that depends on the address: the email, the account lookup and
 * the `coach_invite` notice. That keeps the route's work, and so its response
 * time, the same whether or not the address has an account.
 */
export interface ClientInviteMessage {
  trainerId: string;
  profileId: string;
  code: string;
}

/** The port the route depends on; tests inject their own. */
export interface ClientInviteQueue {
  send(message: ClientInviteMessage): Promise<void>;
}

/** No queue is configured, or the publish failed. */
export class ClientInviteQueueUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClientInviteQueueUnavailableError";
    Object.setPrototypeOf(this, ClientInviteQueueUnavailableError.prototype);
  }
}

/**
 * The SST-linked queue URL (`Resource.ClientInviteQueue.url`), else the
 * `CLIENT_INVITE_QUEUE_URL` env var (scripts). Tests and local runs without
 * either get `ClientInviteQueueUnavailableError`, which the route handles
 * like any other failed publish.
 */
function queueUrl(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Resource } = require("sst");
    if (Resource.ClientInviteQueue?.url) {
      return Resource.ClientInviteQueue.url as string;
    }
  } catch {
    // No linked resources outside a deployed Lambda: fall through.
  }
  const url = process.env.CLIENT_INVITE_QUEUE_URL?.trim();
  if (!url) {
    throw new ClientInviteQueueUnavailableError(
      "client invite queue is not configured (no linked ClientInviteQueue and no CLIENT_INVITE_QUEUE_URL)",
    );
  }
  return url;
}

let client: SQSClient | null = null;

/** Test-only reset of the cached SQS client. */
export function __resetClientInviteQueueClient(): void {
  client = null;
}

export const sqsClientInviteQueue: ClientInviteQueue = {
  async send(message) {
    const QueueUrl = queueUrl();
    client ??= new SQSClient({});
    try {
      await client.send(
        new SendMessageCommand({
          QueueUrl,
          MessageBody: JSON.stringify(message),
        }),
      );
    } catch (err) {
      // Ids only: the message carries the invite code.
      throw new ClientInviteQueueUnavailableError(
        `failed to queue the invite for profile ${message.profileId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  },
};

/** Parse a queue body; null when it isn't a client-invite message. */
export function parseClientInviteMessage(
  body: string,
): ClientInviteMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const { trainerId, profileId, code } = value as Record<string, unknown>;
  if (
    typeof trainerId !== "string" ||
    typeof profileId !== "string" ||
    typeof code !== "string" ||
    !trainerId ||
    !profileId ||
    !code
  ) {
    return null;
  }
  return { trainerId, profileId, code };
}
