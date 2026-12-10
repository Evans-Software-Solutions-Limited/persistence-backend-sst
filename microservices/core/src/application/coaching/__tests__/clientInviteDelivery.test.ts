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

import {
  buildClientInviteEmail,
  deliverClientInvite,
  inviteNotification,
} from "../clientInviteDelivery";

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
    expect(email.subject).toBe("Your coaching invite from Ellie <Coach> & Co");
    expect(email.text).toContain("Hi Lena, Ellie <Coach> & Co has set up");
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
      data: {
        code: "AB23CD",
        deepLink: "persistencemobile://accept-invite?code=AB23CD",
      },
    });
  });
});

describe("deliverClientInvite", () => {
  it("never throws: a failed lookup is logged and reported, and nothing is sent", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const mailer = vi.fn();
    const createAndDispatch = vi.fn();
    await expect(
      deliverClientInvite(
        "coach-1",
        "profile-1",
        {
          code: "AB23CD",
          link: "persistencemobile://accept-invite?code=AB23CD",
          expiresAt: "2026-12-17T12:00:00Z",
        },
        { mailer, dispatcher: { createAndDispatch } },
      ),
    ).resolves.toBeUndefined();
    expect(mailer).not.toHaveBeenCalled();
    expect(createAndDispatch).not.toHaveBeenCalled();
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
