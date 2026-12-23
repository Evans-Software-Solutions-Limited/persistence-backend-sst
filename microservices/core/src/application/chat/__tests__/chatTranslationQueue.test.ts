import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as { input: unknown; options: unknown }[]);
vi.mock("@aws-sdk/client-sqs", () => ({
  SQSClient: class {
    async send(command: { input: unknown }, options: unknown) {
      sent.push({ input: command.input, options });
    }
  },
  SendMessageCommand: class {
    readonly input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  },
}));

import {
  parseChatTranslationMessage,
  sqsChatTranslationQueue,
} from "../chatTranslationQueue";

beforeEach(() => {
  sent.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

it("sends the message id and nothing else, with a time limit", async () => {
  vi.stubEnv("CHAT_TRANSLATION_QUEUE_URL", "https://sqs.example/q");
  await sqsChatTranslationQueue.send("m1");
  expect(sent).toEqual([
    {
      input: {
        QueueUrl: "https://sqs.example/q",
        MessageBody: '{"messageId":"m1"}',
      },
      options: { abortSignal: expect.any(AbortSignal) },
    },
  ]);
  expect(parseChatTranslationMessage('{"messageId":"m1"}')).toBe("m1");
});

it("fails without a queue", async () => {
  vi.stubEnv("CHAT_TRANSLATION_QUEUE_URL", "");
  await expect(sqsChatTranslationQueue.send("m1")).rejects.toThrow(
    "not configured",
  );
});
