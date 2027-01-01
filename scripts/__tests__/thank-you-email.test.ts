import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResendSendError } from "../../microservices/core/src/application/leads/resendClient";
import { pickRecipients } from "../thank-you-email/recipients";
import {
  buildEmail,
  checkImages,
  loadRecipients,
  readOurRecords,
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
        user("stopped", "new-address@example.com"),
      ],
      [
        ...active("ok", "yes", "new", "us", "no", "stopped"),
        { id: "gone", deleted_at: confirmed },
      ],
      [
        { email: "yes@example.com", user_id: "yes", status: "subscribed" },
        { email: "NO@example.com", user_id: null, status: "declined" },
        {
          email: "old-address@example.com",
          user_id: "stopped",
          status: "unsubscribed",
        },
      ],
    );
    expect(recipients).toEqual([
      { email: "ann@example.com", mailbox: "ann@example.com" },
      { email: "yes@example.com", mailbox: "yes@example.com" },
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
      expect(recipients).toEqual([
        { email: "annb@gmail.com", mailbox: "annb@gmail.com" },
      ]);
      expect(counts.duplicateMailboxes).toBe(1);
    }
  });

  it("leaves out Apple private addresses only when asked", () => {
    const users = [
      user("a", "x1@privaterelay.appleid.com"),
      user("b", "ann@example.com"),
    ];
    const count = (leaveOutApple: boolean) =>
      pickRecipients(users, active("a", "b"), [], { leaveOutApple }).counts;
    expect(count(false)).toMatchObject({
      applePrivateAddresses: 1,
      recipients: 2,
    });
    expect(count(true)).toMatchObject({
      applePrivateAddresses: 1,
      recipients: 1,
    });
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
    { email: "a@example.com", mailbox: "a@example.com" },
    { email: "b@example.com", mailbox: "b@example.com" },
  ];
  const approved = { expected: 2, confirm: "send it", now: before };

  it("sends one email each at once, with a key per person", async () => {
    const send = vi.fn<Send>(async () => {});
    const result = await scheduleAll(people, approved, send, noWait);
    expect(result).toEqual({ scheduled: 2, failures: [] });
    expect(send.mock.calls.map(([e]) => e)).toMatchObject([
      {
        to: "a@example.com",
        subject: "Thank you",
        from: "Brad at Persistence <brad@noreply.evans-software-solutions.com>",
        replyTo: "admin@evans-software-solutions.com",
      },
      { to: "b@example.com" },
    ]);
    const keys = send.mock.calls.map(([e]) => e.idempotencyKey);
    expect(new Set(keys).size).toBe(2);
    expect(send.mock.calls[0]?.[0].scheduledAt).toBeUndefined();
    expect(keys.join()).not.toContain("example");
  });

  it("keeps one key per inbox, whichever of its addresses is picked", async () => {
    const send = vi.fn<Send>(async () => {});
    const one = { ...approved, expected: 1 };
    const mailbox = "annb@gmail.com";
    await scheduleAll(
      [{ email: "ann.b@gmail.com", mailbox }],
      one,
      send,
      noWait,
    );
    await scheduleAll(
      [{ email: "annb@gmail.com", mailbox }],
      one,
      send,
      noWait,
    );
    const [first, second] = send.mock.calls.map(([e]) => e.idempotencyKey);
    expect(first).toBe(second);
  });

  it.each([
    ["without the words", { ...approved, confirm: "yes" }],
    ["when the count changed", { ...approved, expected: 3 }],
    ["when no count was given", { ...approved, expected: Number(undefined) }],
    ["over a day ahead", { ...approved, now: before - 86_400_000 }],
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
    expect(result).toEqual({ scheduled: 1, failures: ["Resend 422"] });
    const keys = send.mock.calls.map(([e]) => e.idempotencyKey);
    expect(send.mock.calls.map(([e]) => e.to)).toEqual([
      "a@example.com",
      "b@example.com",
      "b@example.com",
    ]);
    expect(keys[1]).toBe(keys[2]);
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
      return json({ users: [user("last", "last@example.com")] });
    });
    const { recipients } = await loadRecipients(
      { leaveOutApple: false },
      fetchMock as unknown as typeof fetch,
      async () => ({
        profiles: active("u0", "last"),
        subscriptions: [
          { email: "u0@example.com", user_id: "u0", status: "declined" },
        ],
      }),
    );
    expect(recipients.map((r) => r.email)).toEqual(["last@example.com"]);
  });

  const fakeDb = (from: () => Promise<unknown[]>) => {
    const end = vi.fn(async () => {});
    const db = { select: () => ({ from }), $client: { end } };
    return { db: db as unknown as Parameters<typeof readOurRecords>[0], end };
  };

  it("reads profiles and email choices from the database, then disconnects", async () => {
    const answer = { email: "a@example.com", user_id: "a", status: "declined" };
    const { db, end } = fakeDb(
      vi
        .fn()
        .mockResolvedValueOnce([
          { id: "a", deletedAt: null },
          { id: "b", deletedAt: new Date(confirmed) },
        ])
        .mockResolvedValueOnce([answer]),
    );
    expect(await readOurRecords(db)).toEqual({
      profiles: [
        { id: "a", deleted_at: null },
        { id: "b", deleted_at: "2026-09-01T00:00:00.000Z" },
      ],
      subscriptions: [answer],
    });
    expect(end).toHaveBeenCalledOnce();
  });

  it("hides the driver's message and still disconnects when a read fails", async () => {
    const { db, end } = fakeDb(async () => {
      throw new Error("no route to db.secret-host");
    });
    await expect(readOurRecords(db)).rejects.toThrow(
      /^Reading the database failed\.$/,
    );
    expect(end).toHaveBeenCalledOnce();
  });

  it("counts only this email's results, across pages, and stops at older ones", async () => {
    vi.stubEnv("RESEND_API_KEY", "key");
    const mine = {
      from: "Brad at Persistence <brad@noreply.evans-software-solutions.com>",
      subject: "Thank you",
      created_at: "2027-01-01T10:00:00.000Z",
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
          has_more: true,
          data: [
            { ...mine, id: "3", last_event: "bounced" },
            { ...mine, id: "4", last_event: "delivered" },
            {
              ...mine,
              id: "5",
              last_event: "delivered",
              created_at: "2026-12-29T10:00:00.000Z",
            },
          ],
        }),
      );
    expect(
      await readResults(fetchMock as unknown as typeof fetch, noWait),
    ).toEqual({ delivered: 2, bounced: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toContain("after=2");
  });
});
