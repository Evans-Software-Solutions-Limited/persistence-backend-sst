import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";

/** Queueing happens inside a request or a webhook: it must not hold them up. */
const SEND_TIMEOUT_MS = 2_000;

let client: SQSClient | null = null;

function queueUrl(resource: string, variable: string): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Resource } = require("sst");
    if (Resource[resource]?.url) return Resource[resource].url as string;
  } catch {
    // No linked resources outside a deployed Lambda: fall through.
  }
  const url = process.env[variable]?.trim();
  if (!url) throw new Error(`${resource} is not configured`);
  return url;
}

/** Put one item on a queue from `infra/translation.ts`. */
export async function sendToQueue(
  resource: string,
  variable: string,
  item: object,
): Promise<void> {
  const QueueUrl = queueUrl(resource, variable);
  client ??= new SQSClient({});
  await client.send(
    new SendMessageCommand({ QueueUrl, MessageBody: JSON.stringify(item) }),
    { abortSignal: AbortSignal.timeout(SEND_TIMEOUT_MS) },
  );
}
