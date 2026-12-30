import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResendSendError } from "../../microservices/core/src/application/leads/resendClient";
import { pickRecipients } from "../thank-you-email/recipients";
import {
  buildEmail,
  checkImages,
  loadRecipients,
  readResults,
  scheduleAll,
  SEND_AT,
  type Send,
} from "../thank-you-email/send";

const confirmed = "2026-09-01T00:00:00Z";
const user = (id: string, email: string, at: string | null = confirmed) => ({
  id,
  email,
  email_confirmed_at: at,
});
const active = (...ids: string[]) =>
  ids.map((id) => ({ id, deleted_at: null as string | null }));
const before = Date.parse(SEND_AT) - 3_600_000;
const noWait = async () => {};
const json = (body: unknown) => new Response(JSON.stringify(body));

afterEach(() => vi.unstubAllEnvs());

describe("pickRecipients", () => {
  it("leaves out unconfirmed, deleted, company and opted-out accounts", () => {
    const { recipients, counts } = pickRecipients(
      [
        user("ok", " Ann@Example.com "),
        user("yes", "yes@example.com"),
        user("new", "new@example.com", null),
        user("gone", "gone@example.com"),
        user("orphan", "orphan@example.com"),
        user("us", "someone+qa@evans-software-solutions.com"),
        user("no", "no@example.com"),
        user("stopped", "stopped@example.com"),
      ],
      [
        ...active("ok", "yes", "new", "us", "no", "stopped"),
        { id: "gone", deleted_at: confirmed },
      ],
      [
        { email: "yes@example.com", status: "subscribed" },
        { email: "NO@example.com", status: "declined" },
        { email: "stopped@example.com", status: "unsubscribed" },
      ],
    );
    expect(recipients).toEqual([
      { id: "ok", email: "ann@example.com" },
      { id: "yes", email: "yes@example.com" },
    ]);
    expect(counts).toMatchObject({
      accounts: 8,
      unconfirmed: 1,
      deletedOrNoProfile: 2,
      companyAddresses: 1,
      saidNoToEmail: 2,
      recipients: 2,
    });
  });

  it("sends once per mailbox, to the untagged address in either order", () => {
    const tagged = user("t", "ann.b+test@gmail.com");
    const plain = user("p", "annb@gmail.com");
    for (const users of [
      [tagged, plain],
      [plain, tagged],
    ]) {
      const { recipients, counts } = pickRecipients(
        users,
        active("t", "p"),
        [],
      );
      expect(recipients).toEqual([{ id: "p", email: "annb@gmail.com" }]);
      expect(counts.duplicateMailboxes).toBe(1);
    }
  });
});

describe("the email", () => {
  it("is the approved HTML, byte for byte", () => {
    expect(
      createHash("sha1")
        .update(buildEmail("a@example.com").html ?? "")
        .digest("hex"),
    ).toBe("706b5136bddf3ab51682e1bfc7e66252f49b5fc7");
  });

  it("has a plain-text version with the same words", () => {
    const words = (s: string) => s.match(/[\p{L}\p{N}’]+/gu);
    const { html = "", text } = buildEmail("a@example.com");
    const shown = html
      .replace(/<title>.*?<\/title>/s, "")
      .replace(/<div style="display:none.*?<\/div>/s, "")
      .replace(/<[^>]+>/g, " ")
      .replaceAll("&nbsp;", " ");
    expect(words(text.replace(/https:\S+/g, ""))).toEqual(words(shown));
  });
});

describe("scheduleAll", () => {
  const people = [
    { id: "1", email: "a@example.com" },
    { id: "2", email: "b@example.com" },
  ];
  const approved = { expected: 2, confirm: "send it", now: before };

  it("schedules one email each, with a key per person", async () => {
    const send = vi.fn<Send>(async () => {});
    const result = await scheduleAll(people, approved, send, noWait);
    expect(result).toEqual({ scheduled: 2, failures: [] });
    expect(send.mock.calls.map(([e]) => e)).toMatchObject([
      {
        to: "a@example.com",
        subject: "Thank you",
        from: "Brad at Persistence <brad@noreply.evans-software-solutions.com>",
        replyTo: "admin@evans-software-solutions.com",
        scheduledAt: "2026-12-31T16:00:00.000Z",
        idempotencyKey: "thank-you-2026/1",
      },
      { to: "b@example.com", idempotencyKey: "thank-you-2026/2" },
    ]);
  });

  it.each([
    ["without the words", { ...approved, confirm: "yes" }],
    ["when the count changed", { ...approved, expected: 3 }],
    ["when no count was given", { ...approved, expected: Number(undefined) }],
    ["at the send time", { ...approved, now: Date.parse(SEND_AT) }],
    ["just before it", { ...approved, now: Date.parse(SEND_AT) - 60_000 }],
  ])("sends nothing %s", async (_, options) => {
    const send = vi.fn<Send>(async () => {});
    await expect(scheduleAll(people, options, send, noWait)).rejects.toThrow(
      "Not sent",
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("retries a passing error with the same key, and carries on past a lasting one", async () => {
    const send = vi
      .fn<Send>(async () => {})
      .mockRejectedValueOnce(new ResendSendError(422, "bad"))
      .mockRejectedValueOnce(new ResendSendError(429, "slow down"));
    const result = await scheduleAll(people, approved, send, noWait);
    expect(result).toEqual({ scheduled: 1, failures: ["ResendSendError"] });
    expect(send.mock.calls.map(([e]) => e.idempotencyKey)).toEqual([
      "thank-you-2026/1",
      "thank-you-2026/2",
      "thank-you-2026/2",
    ]);
  });
});

describe("checkImages", () => {
  const answer = (type: string, status = 200) =>
    vi.fn(
      async () =>
        new Response("", { status, headers: { "content-type": type } }),
    ) as unknown as typeof fetch;

  it("passes for images and refuses the site's own page", async () => {
    await expect(checkImages(answer("image/jpeg"))).resolves.toBeUndefined();
    await expect(checkImages(answer("text/html"))).rejects.toThrow("Not an");
    await expect(checkImages(answer("image/png", 404))).rejects.toThrow("404");
  });
});

describe("reading from Supabase and Resend", () => {
  it("reads every page of accounts", async () => {
    vi.stubEnv("SUPABASE_PROJECT_REF", "ref");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key");
    const full = Array.from({ length: 200 }, (_, i) =>
      user(`u${i}`, `u${i}@example.com`),
    );
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("&per_page") && url.includes("page=1&"))
        return json({ users: full });
      if (url.includes("/admin/users"))
        return json({ users: [user("last", "last@example.com")] });
      if (url.includes("/profiles")) return json(active("u0", "last"));
      return json([{ email: "u0@example.com", status: "declined" }]);
    });
    const { recipients } = await loadRecipients(
      fetchMock as unknown as typeof fetch,
    );
    expect(recipients).toEqual([{ id: "last", email: "last@example.com" }]);
  });

  it("counts only this email's results, across pages", async () => {
    vi.stubEnv("RESEND_API_KEY", "key");
    const mine = {
      from: "Brad at Persistence <brad@noreply.evans-software-solutions.com>",
      subject: "Thank you",
      scheduled_at: SEND_AT,
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json({
          has_more: true,
          data: [
            { ...mine, id: "1", last_event: "delivered" },
            { ...mine, id: "2", last_event: "bounced", subject: "Other" },
          ],
        }),
      )
      .mockResolvedValueOnce(
        json({
          has_more: false,
          data: [
            { ...mine, id: "3", last_event: "bounced" },
            { ...mine, id: "4", last_event: "delivered", scheduled_at: null },
          ],
        }),
      );
    expect(await readResults(fetchMock as unknown as typeof fetch)).toEqual({
      "scheduled: delivered": 1,
      "scheduled: bounced": 1,
      "sent at once (test): delivered": 1,
    });
    expect(fetchMock.mock.calls[1]?.[0]).toContain("after=2");
  });
});
