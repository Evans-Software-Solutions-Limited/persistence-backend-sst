import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ fail: true }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => {
    if (db.fail) throw new Error("no database");
    return {};
  },
}));
const sentry = vi.hoisted(() => ({ capture: vi.fn() }));
vi.mock("../../../shared/sentry", () => ({
  captureServerError: sentry.capture,
}));

import type { SQSEvent } from "aws-lambda";
import {
  buildClientInviteEmail,
  deliverClientInvite,
  inviteNotification,
  requestClientInviteDelivery,
} from "../clientInviteDelivery";
import { handleClientInviteEvent } from "../clientInviteWorker";

afterEach(() => {
  vi.restoreAllMocks();
  sentry.capture.mockClear();
});

describe("buildClientInviteEmail", () => {
  const input = {
    coachName: "Ellie <Coach> & Co",
    clientFirst: "Lena",
    code: "AB23CD",
    link: "persistencemobile://accept-invite?code=AB23CD",
    expiresAt: new Date("2026-12-17T12:00:00Z"),
  };

  it("names the coach, gives the code, the expiry and the link", () => {
    const email = buildClientInviteEmail(input);
    expect(email.subject).toBe(
      "Ellie <Coach> & Co has set you up as their client on Persistence",
    );
    expect(email.text).toContain(
      "Hi Lena, Ellie <Coach> & Co has set you up as their client on Persistence",
    );
    // What having a coach means, by their first name, and what to do next.
    expect(email.text).toContain(
      "Once you accept, Ellie will be your coach. They can set your training and nutrition plans, send you check-ins",
    );
    expect(email.text).toContain(
      "download the Persistence app (or open it if you already have it) and accept the invite with your code",
    );
    expect(email.text).toContain("Your code: AB23CD");
    expect(email.text).toContain("Expires: 17 December 2026");
    expect(email.text).toContain(
      "Open the invite on your phone: persistencemobile://accept-invite?code=AB23CD",
    );
    expect(email.text).toContain(
      "Get the app: https://persistence.evans-software-solutions.com",
    );
    expect(email.text).not.toMatch(/scan|QR/i);
    expect(email.html).toContain(
      'href="persistencemobile://accept-invite?code=AB23CD"',
    );
    expect(email.html).toContain("AB23CD");
    expect(email.html).toContain("17 December 2026");
    // The HTML says what the text says.
    expect(email.html).toContain("Ellie will be your coach.");
    expect(email.html).toContain("accept the invite with your code");
  });

  it("reads as 'your coach' when the coach has no name", () => {
    for (const coachName of [null, "  "]) {
      const email = buildClientInviteEmail({ ...input, coachName });
      expect(email.subject).toBe(
        "Your coach has set you up as their client on Persistence",
      );
      expect(email.text).toContain(
        "Hi Lena, your coach has set you up as their client",
      );
      expect(email.text).toContain("Once you accept, they'll be your coach.");
      expect(email.text).toContain(
        "Check what your coach has set up and choose what they can see.",
      );
      expect(email.html).toContain("they&#39;ll be your coach");
    }
  });

  it("escapes the coach's name in the HTML", () => {
    const { html } = buildClientInviteEmail(input);
    expect(html).toContain("Ellie &lt;Coach&gt; &amp; Co");
    expect(html).not.toContain("<Coach>");
  });
});

describe("inviteNotification", () => {
  it("carries the code and the accept-invite deep link", () => {
    expect(
      inviteNotification(
        "Ellie",
        "AB23CD",
        "persistencemobile://accept-invite?code=AB23CD",
      ),
    ).toEqual({
      type: "coach_invite",
      title: "Ellie invited you to train with them",
      message: "Open the invite to see what's ready. Your code is AB23CD.",
      template: {
        key: "coachInvite",
        params: { coach: "Ellie", code: "AB23CD" },
      },
      data: {
        code: "AB23CD",
        deepLink: "persistencemobile://accept-invite?code=AB23CD",
      },
    });
  });
});

describe("deliverClientInvite", () => {
  it("never throws: a failed lookup is logged, reported and marked for retry, and nothing is sent", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const mailer = vi.fn();
    const create = vi.fn();
    const dispatchExisting = vi.fn();
    await expect(
      deliverClientInvite("coach-1", "profile-1", "AB23CD", {
        mailer,
        notices: { create },
        dispatcher: { dispatchExisting },
      }),
    ).resolves.toEqual({ status: "no_target", retry: true });
    expect(mailer).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(dispatchExisting).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      "[client-invite] lookup failed for profile profile-1:",
      "no database",
    );
    expect(sentry.capture).toHaveBeenCalledWith(expect.any(Error), {
      scope: "client-invite",
      step: "lookup",
      profileId: "profile-1",
    });
  });
});

describe("requestClientInviteDelivery", () => {
  it("only queues the message: no database read, no email, no notice", async () => {
    const send = vi.fn(async () => {});
    const mailer = vi.fn();
    await requestClientInviteDelivery("coach-1", "profile-1", "AB23CD", {
      queue: { send },
      mailer,
    });
    expect(send).toHaveBeenCalledWith({
      trainerId: "coach-1",
      profileId: "profile-1",
      code: "AB23CD",
    });
    expect(mailer).not.toHaveBeenCalled();
    expect(sentry.capture).not.toHaveBeenCalled();
  });

  it("a failed enqueue is reported and the inline email is tried; neither throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const failure = new Error("queue down");
    const mailer = vi.fn();
    await expect(
      requestClientInviteDelivery("coach-1", "profile-1", "AB23CD", {
        queue: { send: vi.fn(async () => Promise.reject(failure)) },
        mailer,
      }),
    ).resolves.toBeUndefined();
    expect(sentry.capture).toHaveBeenCalledWith(failure, {
      scope: "client-invite",
      step: "enqueue",
      profileId: "profile-1",
    });
    // The fallback's lookup fails here (no database): reported, not thrown.
    expect(sentry.capture).toHaveBeenCalledWith(expect.any(Error), {
      scope: "client-invite",
      step: "fallback email",
      profileId: "profile-1",
    });
    expect(mailer).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(2);
  });
});

describe("handleClientInviteEvent", () => {
  const event = (body?: string) =>
    ({
      Records: body === undefined ? [] : [{ messageId: "m-1", body }],
    }) as unknown as SQSEvent;

  it("drops an empty batch or a malformed body without retrying", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(handleClientInviteEvent(event())).resolves.toEqual({
      status: "empty",
    });
    for (const body of [
      "not json",
      "null",
      '"text"',
      JSON.stringify({ trainerId: "c", profileId: "p" }),
      JSON.stringify({ trainerId: "", profileId: "p", code: "X" }),
    ]) {
      await expect(handleClientInviteEvent(event(body))).resolves.toEqual({
        status: "unparseable",
      });
    }
    expect(error).toHaveBeenCalledWith(
      '[client-invite:summary] {"status":"unparseable","messageId":"m-1"}',
    );
  });

  it("throws (so SQS retries) when delivery says a retry could help", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    await expect(
      handleClientInviteEvent(
        event(
          JSON.stringify({
            trainerId: "coach-1",
            profileId: "profile-1",
            code: "AB23CD",
          }),
        ),
        {
          mailer: vi.fn(),
          notices: { create: vi.fn() },
          dispatcher: { dispatchExisting: vi.fn() },
        },
      ),
    ).rejects.toThrow(
      "client invite delivery for profile profile-1 will be retried",
    );
  });
});
