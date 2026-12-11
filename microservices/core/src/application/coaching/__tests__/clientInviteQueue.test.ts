import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendMock = vi.fn();

vi.mock("@aws-sdk/client-sqs", () => ({
  SQSClient: vi.fn().mockImplementation(function () {
    return { send: sendMock };
  }),
  SendMessageCommand: vi.fn().mockImplementation(function (input: unknown) {
    return { input };
  }),
}));

import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import {
  ClientInviteQueueUnavailableError,
  __resetClientInviteQueueClient,
  parseClientInviteMessage,
  sqsClientInviteQueue,
} from "../clientInviteQueue";

const message = {
  trainerId: "coach-1",
  profileId: "profile-1",
  code: "AB23CD",
};

describe("sqsClientInviteQueue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetClientInviteQueueClient();
    sendMock.mockResolvedValue({});
    vi.stubEnv("CLIENT_INVITE_QUEUE_URL", "https://sqs.test/invites");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("publishes the ids and the code, nothing about the address", async () => {
    await sqsClientInviteQueue.send(message);
    await sqsClientInviteQueue.send(message);
    expect(SendMessageCommand).toHaveBeenCalledWith({
      QueueUrl: "https://sqs.test/invites",
      MessageBody: JSON.stringify(message),
    });
    expect(sendMock).toHaveBeenCalledTimes(2);
    // One client per warm container.
    expect(SQSClient).toHaveBeenCalledTimes(1);
  });

  it("with no queue configured (tests, local runs) it refuses explicitly", async () => {
    vi.stubEnv("CLIENT_INVITE_QUEUE_URL", "");
    await expect(sqsClientInviteQueue.send(message)).rejects.toBeInstanceOf(
      ClientInviteQueueUnavailableError,
    );
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("wraps a transport failure without the code in the message", async () => {
    sendMock.mockRejectedValueOnce(new Error("network unreachable"));
    const err = await sqsClientInviteQueue.send(message).catch((e) => e);
    expect(err).toBeInstanceOf(ClientInviteQueueUnavailableError);
    expect(err.message).toBe(
      "failed to queue the invite for profile profile-1: network unreachable",
    );
    sendMock.mockRejectedValueOnce("string failure");
    await expect(sqsClientInviteQueue.send(message)).rejects.toThrow(
      /string failure/,
    );
  });
});

describe("parseClientInviteMessage", () => {
  it("accepts exactly the three non-empty strings", () => {
    expect(parseClientInviteMessage(JSON.stringify(message))).toEqual(message);
    expect(
      parseClientInviteMessage(JSON.stringify({ ...message, extra: 1 })),
    ).toEqual(message);
    for (const bad of [
      "{",
      "null",
      "7",
      JSON.stringify({ ...message, code: "" }),
      JSON.stringify({ ...message, profileId: 3 }),
      JSON.stringify({ trainerId: "c", code: "X" }),
    ]) {
      expect(parseClientInviteMessage(bad)).toBeNull();
    }
  });
});
