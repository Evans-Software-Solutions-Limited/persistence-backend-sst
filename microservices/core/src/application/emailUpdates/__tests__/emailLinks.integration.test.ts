import { createHmac, randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import type { Db } from "@persistence/db/client";
import * as schema from "@persistence/db/schema";
import { asc, eq } from "drizzle-orm";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

/**
 * PER-266, PR 2: the website form's sign-ups, the unsubscribe link and the
 * Resend webhook. A real Postgres with the shipped migrations and the real
 * routes. Resend, the bot check and analytics are stand-ins: no live call,
 * and no email is sent.
 */
const holder = vi.hoisted(() => ({
  db: null as unknown,
  /** What Resend was told: [email, subscribed]. */
  resend: [] as [string, boolean][],
  resendFails: null as Error | null,
  resendLandsThenTimesOut: false,
  /** What Resend holds, for the webhook's check. */
  contacts: new Map<string, boolean>(),
  contactFails: false,
  events: [] as unknown[],
}));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("../../leads/resendClient", async (original) => ({
  ...(await original<object>()),
  // Resend as the real client treats it: a contact that is unsubscribed
  // there is only turned back on for a yes whose giver proved the address.
  setMarketingContact: async (
    email: string,
    subscribed: boolean,
    _signal?: AbortSignal,
    options: { mayClearUnsubscribe?: boolean } = {},
  ) => {
    if (holder.resendFails) throw holder.resendFails;
    if (
      subscribed &&
      holder.contacts.get(email) &&
      !options.mayClearUnsubscribe
    )
      return "unsubscribed_at_resend";
    holder.resend.push([email, subscribed]);
    holder.contacts.set(email, !subscribed);
    // The change reached Resend, but its answer never reached us.
    if (holder.resendLandsThenTimesOut) {
      const cutOff = new Error("timed out");
      cutOff.name = "TimeoutError";
      throw cutOff;
    }
    return "done";
  },
  getMarketingContact: async (email: string) => {
    if (holder.contactFails) throw new Error(`Resend said no about ${email}`);
    return holder.contacts.has(email)
      ? { unsubscribed: holder.contacts.get(email)! }
      : null;
  },
}));
vi.mock("../../leads/turnstile", () => ({
  verifyTurnstile: async () => "skipped",
}));
vi.mock("../../analytics/emitEvent", () => ({
  emitEvent: async (event: unknown) => {
    holder.events.push(event);
  },
}));

import { leadsRoutes } from "../../leads/leadsRoutes";
import { resetRateLimits } from "../../leads/rateLimit";
import {
  drizzleOn,
  emptyDatabase,
  sqlFile,
} from "../../translation/__tests__/translationTestKit";
import { emailRefusal, recordEmailAnswer } from "../emailConsent";
import {
  answerByToken,
  emailLinkPreflight,
  handleResubscribeLink,
  handleUnsubscribeLink,
  unsubscribeLinks,
} from "../emailLinks";
import { pushToResend } from "../emailListSync";
import {
  handleResendWebhook,
  isValidResendSignature,
} from "../resendWebhookHandler";
import type { EmailSurface } from "../surfaces";

const FIRST = "20261229180000_email_marketing_consent";
const TOKENS = "20261230090000_email_marketing_unsubscribe_token";
const subs = schema.emailMarketingSubscriptions;
const events = schema.emailMarketingConsentEvents;

/** Ada has an account. Wren only ever used the website. */
const ada = { id: randomUUID(), email: "ada@example.test" };
const WREN = "wren@example.test";
const SECRET = `whsec_${Buffer.from("a webhook signing key").toString("base64")}`;

let pg: PGlite;
let db: PgliteDatabase<typeof schema>;
let core: Db;

const record = (
  email: string,
  wants: boolean,
  surface: EmailSurface,
  more: { userId?: string; linkAccount?: boolean } = {},
  at: Date = new Date(),
) =>
  core.transaction((tx) =>
    recordEmailAnswer(tx, { email, wants, surface, ...more }, at),
  );
const rowOf = async (email: string) =>
  (await db.select().from(subs).where(eq(subs.email, email)))[0];
const history = async (email: string) =>
  (
    await db
      .select()
      .from(events)
      .where(eq(events.email, email))
      .orderBy(asc(events.id))
  ).map((e) => `${e.action}:${e.surface}`);
const logged = () => JSON.stringify(vi.mocked(console.error).mock.calls);
async function breakTheList() {
  await pg.exec(
    `alter table email_marketing_subscriptions rename to email_marketing_subscriptions_away`,
  );
  return () =>
    pg.exec(
      `alter table email_marketing_subscriptions_away rename to email_marketing_subscriptions`,
    );
}

beforeAll(async () => {
  pg = await emptyDatabase();
  await pg.exec(sqlFile("rollbacks", FIRST));
  await pg.exec(sqlFile("migrations", FIRST));
  await pg.exec(sqlFile("migrations", TOKENS));
  db = drizzleOn(pg);
  holder.db = db;
  core = db as unknown as Db;
});
afterAll(() => pg.close());
beforeEach(async () => {
  await pg.exec(
    `truncate email_marketing_subscriptions, email_marketing_consent_events, profiles cascade`,
  );
  await db.insert(schema.profiles).values([ada]);
  holder.resend = [];
  holder.resendFails = null;
  holder.resendLandsThenTimesOut = false;
  holder.contacts = new Map();
  holder.contactFails = false;
  holder.events = [];
  resetRateLimits();
  vi.stubEnv("RESEND_WEBHOOK_SECRET", SECRET);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the unsubscribe token migration", () => {
  it("gives every existing row its own token, and can be run again and rolled back", async () => {
    await pg.exec(sqlFile("rollbacks", TOKENS));
    await pg.exec(sqlFile("rollbacks", TOKENS));
    await pg.exec(
      `insert into email_marketing_subscriptions (email, status, basis, surface, wording_version) values
        ('one@example.test', 'subscribed', 'consent', 'website_form', 'box-1'),
        ('two@example.test', 'subscribed', 'consent', 'website_form', 'box-1')`,
    );
    await pg.exec(sqlFile("migrations", TOKENS));
    const before = await pg.query<{ unsubscribe_token: string }>(
      `select unsubscribe_token from email_marketing_subscriptions order by email`,
    );
    const tokens = before.rows.map((r) => r.unsubscribe_token);
    expect(tokens).toHaveLength(2);
    expect(tokens[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(tokens[0]).not.toBe(tokens[1]);

    // Running it again keeps the links already sent.
    await pg.exec(sqlFile("migrations", TOKENS));
    const after = await pg.query<{ unsubscribe_token: string }>(
      `select unsubscribe_token from email_marketing_subscriptions order by email`,
    );
    expect(after.rows.map((r) => r.unsubscribe_token)).toEqual(tokens);
    await expect(
      pg.query(
        `insert into email_marketing_subscriptions (email, status, surface, wording_version, unsubscribe_token) values ('three@example.test', 'declined', 'website_form', 'box-1', $1)`,
        [tokens[0]],
      ),
    ).rejects.toThrow(/token_uq/);
  });
});

describe("the website form", () => {
  const signUp = (body: object) =>
    leadsRoutes.handle(
      new Request("http://localhost/leads/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wording: "box-1", ...body }),
      }),
    );

  it("saves the yes with its page, campaign and wording, and puts it on the list", async () => {
    const res = await signUp({
      email: " Wren@Example.test ",
      source: "home",
      campaign: "ig",
      event_id: "e1",
    });
    expect(await res.json()).toEqual({ ok: true });
    expect(await rowOf(WREN)).toMatchObject({
      status: "subscribed",
      basis: "consent",
      surface: "website_form",
      campaign: "ig",
      wordingVersion: "box-1",
      userId: null,
      syncNeededAt: null,
    });
    const [proof] = await db.select().from(events);
    expect(proof).toMatchObject({
      email: WREN,
      action: "grant",
      basis: "consent",
      surface: "website_form",
      campaign: "ig",
      wordingVersion: "box-1",
    });
    expect(holder.resend).toEqual([[WREN, true]]);
    expect(holder.events).toHaveLength(1);
    expect(await emailRefusal(core, WREN)).toBeNull();
  });

  it("records the /updates page as its own place", async () => {
    await signUp({ email: WREN, source: "updates" });
    expect(await rowOf(WREN)).toMatchObject({
      surface: "website_updates_page",
      campaign: null,
    });
  });

  it("keeps the record when Resend is down, for the scheduler to send on", async () => {
    holder.resendFails = new Error("Resend is down");
    const res = await signUp({ email: WREN });
    expect(res.status).toBe(200);
    const row = await rowOf(WREN);
    expect(row?.status).toBe("subscribed");
    expect(row?.syncNeededAt).not.toBeNull();
  });

  it("a second yes keeps where they first joined", async () => {
    await signUp({ email: WREN, source: "home", campaign: "ig" });
    await signUp({ email: WREN, source: "updates", campaign: "li" });
    expect(await rowOf(WREN)).toMatchObject({
      surface: "website_form",
      campaign: "ig",
    });
    expect(await history(WREN)).toEqual([
      "grant:website_form",
      "grant:website_updates_page",
    ]);
  });

  it("never brings back someone who unsubscribed, and answers the same", async () => {
    await signUp({ email: WREN });
    await record(WREN, false, "unsubscribe_link");
    await pushToResend(core, WREN);
    holder.resend = [];
    holder.events = [];

    const res = await signUp({ email: WREN });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect((await rowOf(WREN))?.status).toBe("unsubscribed");
    expect(await history(WREN)).toEqual([
      "grant:website_form",
      "withdraw:unsubscribe_link",
    ]);
    expect(holder.resend).toEqual([]);
    expect(holder.events).toEqual([]);
  });

  it("never overrides an unsubscribe made at Resend that we never heard of", async () => {
    // A coach enquirer who used the link in a Broadcast: Resend holds the
    // unsubscribe, we hold no row. Anyone can type their address here.
    holder.contacts.set(WREN, true);
    const res = await signUp({ email: WREN });
    expect(await res.json()).toEqual({ ok: true });
    expect(holder.contacts.get(WREN)).toBe(true);
    expect(holder.resend).toEqual([]);
    expect(await rowOf(WREN)).toMatchObject({
      status: "unsubscribed",
      surface: "resend_webhook",
    });
    // Not a sign-up, so not counted as one.
    expect(holder.events).toEqual([]);
    expect(await emailRefusal(core, WREN)).toBe("withdrawn");
    // And the form can't bring them back afterwards either.
    await pushToResend(core, WREN);
    await signUp({ email: WREN });
    expect((await rowOf(WREN))?.status).toBe("unsubscribed");
    expect(holder.contacts.get(WREN)).toBe(true);
  });

  it('a "not now" in the app doesn\'t open the door for the form', async () => {
    // Unsubscribed at Resend only; then a "not now" in the app, which tells
    // Resend "unsubscribed" too. The form still can't turn them on.
    holder.contacts.set(ada.email, true);
    await record(ada.email, false, "app_prompt_existing", {
      userId: ada.id,
      linkAccount: true,
    });
    await pushToResend(core, ada.email);
    await signUp({ email: ada.email });
    expect(holder.contacts.get(ada.email)).toBe(true);
    expect((await rowOf(ada.email))?.status).toBe("unsubscribed");
  });

  it("a yes in the app is the person's own, and does clear it", async () => {
    holder.contacts.set(ada.email, true);
    const saved = await record(ada.email, true, "app_settings", {
      userId: ada.id,
      linkAccount: true,
    });
    expect(await pushToResend(core, ada.email)).toBe("synced");
    expect(holder.contacts.get(ada.email)).toBe(false);
    // What the app was told matches what is saved.
    expect(saved.status).toBe("subscribed");
    expect((await rowOf(ada.email))?.status).toBe("subscribed");
  });

  it("a yes in the app over a form yes that hasn't reached Resend yet is kept", async () => {
    // Unsubscribed at Resend only. The form's yes is saved but Resend is
    // down, so it waits. Then the person says yes in the app themselves.
    holder.contacts.set(ada.email, true);
    holder.resendFails = new Error("Resend is down");
    await signUp({ email: ada.email });
    holder.resendFails = null;
    const waiting = (await rowOf(ada.email))!;
    expect(waiting).toMatchObject({
      status: "subscribed",
      surface: "website_form",
    });
    await db
      .update(subs)
      .set({ syncLeaseUntil: null })
      .where(eq(subs.email, ada.email));

    await record(ada.email, true, "app_settings", {
      userId: ada.id,
      linkAccount: true,
    });
    // A newer answer: a push of the form's yes still in flight can't withdraw it.
    expect(await rowOf(ada.email)).toMatchObject({
      surface: "app_settings",
      syncVersion: waiting.syncVersion + 1,
    });
    expect(await pushToResend(core, ada.email)).toBe("synced");
    expect(holder.contacts.get(ada.email)).toBe(false);
    expect((await rowOf(ada.email))?.status).toBe("subscribed");
    expect(await history(ada.email)).toEqual([
      "grant:website_form",
      "grant:app_settings",
    ]);
  });

  it("a form yes over a waiting form yes changes nothing", async () => {
    await record(WREN, true, "website_form");
    const before = (await rowOf(WREN))!;
    await record(WREN, true, "website_updates_page");
    expect(await rowOf(WREN)).toMatchObject({
      surface: "website_form",
      syncVersion: before.syncVersion,
    });
  });

  it("Resubscribe by their own link holds, even when our unsubscribe was never acknowledged", async () => {
    await signUp({ email: WREN });
    const token = (await rowOf(WREN))!.unsubscribeToken;
    // The unsubscribe lands at Resend, but its answer is lost.
    holder.resendLandsThenTimesOut = true;
    expect(await answerByToken(core, token, false)).toBe("off");
    expect(holder.contacts.get(WREN)).toBe(true);
    holder.resendLandsThenTimesOut = false;
    await db
      .update(subs)
      .set({ syncLeaseUntil: null })
      .where(eq(subs.email, WREN));

    expect(await answerByToken(core, token, true)).toBe("on");
    expect(holder.contacts.get(WREN)).toBe(false);
    expect(await rowOf(WREN)).toMatchObject({
      status: "subscribed",
      surface: "resubscribe_link",
      syncNeededAt: null,
    });
  });

  it("a waiting yes loses to an unsubscribe made at Resend meanwhile", async () => {
    // The first push only half landed: they are live at Resend, and our mark
    // is still set when they use a Broadcast's unsubscribe link.
    await signUp({ email: WREN });
    await db
      .update(subs)
      .set({ syncNeededAt: new Date() })
      .where(eq(subs.email, WREN));
    holder.contacts.set(WREN, true);
    expect(await pushToResend(core, WREN)).toBe("withdrawn");
    expect(holder.contacts.get(WREN)).toBe(true);
    expect((await rowOf(WREN))?.status).toBe("unsubscribed");
    expect(await history(WREN)).toEqual([
      "grant:website_form",
      "withdraw:resend_webhook",
    ]);
    // The withdrawal is copied like any other, and then it is our flag.
    expect(await pushToResend(core, WREN)).toBe("synced");
    expect(await rowOf(WREN)).toMatchObject({
      syncNeededAt: null,
      syncLeaseUntil: null,
    });
    // Their own link still brings them back.
    await record(WREN, true, "resubscribe_link");
    expect(await pushToResend(core, WREN)).toBe("synced");
    expect(holder.contacts.get(WREN)).toBe(false);
  });

  it.each([
    ["has no row", false],
    ["only ever said no", true],
  ])(
    "never subscribes a deleted account's address that %s",
    async (_name, declined) => {
      if (declined)
        await record(ada.email, false, "app_prompt_existing", {
          userId: ada.id,
          linkAccount: true,
        });
      await db
        .update(schema.profiles)
        .set({ deletedAt: new Date() })
        .where(eq(schema.profiles.id, ada.id));
      const res = await signUp({ email: ada.email });
      expect(await res.json()).toEqual({ ok: true });
      expect((await rowOf(ada.email))?.status).toBe(
        declined ? "declined" : undefined,
      );
      expect(holder.resend).toEqual([]);
      expect(holder.events).toEqual([]);
    },
  );

  it("can turn on an account's address that only ever said no", async () => {
    await record(ada.email, false, "app_prompt_existing", {
      userId: ada.id,
      linkAccount: true,
    });
    await signUp({ email: ada.email });
    expect(await rowOf(ada.email)).toMatchObject({
      status: "subscribed",
      userId: ada.id,
      surface: "website_form",
    });
  });

  it("answers 503 without the address in the log when nothing can be saved", async () => {
    const mend = await breakTheList();
    const res = await signUp({ email: WREN });
    await mend();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "unavailable" });
    expect(logged()).not.toContain(WREN);
    expect(holder.resend).toEqual([]);
  });
});

describe("the unsubscribe link", () => {
  const post = (
    handler: (r: Request) => Promise<Response>,
    init: { token?: unknown; query?: string; form?: boolean; ip?: string },
  ) =>
    handler(
      new Request(
        `http://localhost/email-updates/x${init.query ? `?token=${init.query}` : ""}`,
        {
          method: "POST",
          headers: {
            "content-type": init.form
              ? "application/x-www-form-urlencoded"
              : "application/json",
            ...(init.ip ? { "x-forwarded-for": init.ip } : {}),
          },
          body: init.form
            ? "List-Unsubscribe=One-Click"
            : JSON.stringify({ token: init.token }),
        },
      ),
    );
  const tokenOf = async (email: string) =>
    (await rowOf(email))!.unsubscribeToken;

  it("turns updates off from the page, with no sign-in, and tells Resend", async () => {
    await record(WREN, true, "website_form");
    const res = await post(handleUnsubscribeLink, {
      token: await tokenOf(WREN),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, status: "off" });
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await rowOf(WREN)).toMatchObject({
      status: "unsubscribed",
      surface: "unsubscribe_link",
      wordingVersion: "unsubscribe-1",
    });
    expect(holder.resend).toEqual([[WREN, false]]);
    expect(await emailRefusal(core, WREN)).toBe("withdrawn");
  });

  it("works as a mail app's one-click unsubscribe", async () => {
    await record(WREN, true, "website_form");
    const res = await post(handleUnsubscribeLink, {
      query: await tokenOf(WREN),
      form: true,
    });
    expect(await res.json()).toEqual({ ok: true, status: "off" });
    expect((await rowOf(WREN))?.status).toBe("unsubscribed");
  });

  it("opening the link twice changes nothing more", async () => {
    await record(WREN, true, "website_form");
    const token = await tokenOf(WREN);
    await post(handleUnsubscribeLink, { token });
    const again = await post(handleUnsubscribeLink, { token });
    expect(await again.json()).toEqual({ ok: true, status: "off" });
    expect((await rowOf(WREN))?.status).toBe("unsubscribed");
    expect(holder.resend).toEqual([[WREN, false]]);
  });

  it("turns only that address off, and keeps the account's link for the app", async () => {
    await record(WREN, true, "website_form");
    await record(ada.email, true, "app_settings", {
      userId: ada.id,
      linkAccount: true,
    });
    await post(handleUnsubscribeLink, { token: await tokenOf(ada.email) });
    expect(await rowOf(ada.email)).toMatchObject({
      status: "unsubscribed",
      userId: ada.id,
    });
    expect((await rowOf(WREN))?.status).toBe("subscribed");
    const [proof] = (
      await db.select().from(events).where(eq(events.email, ada.email))
    ).slice(-1);
    expect(proof).toMatchObject({ action: "withdraw", userId: ada.id });
  });

  it("Resubscribe puts them back, as a yes with its own proof", async () => {
    await record(WREN, true, "founding_checkout");
    const token = await tokenOf(WREN);
    await post(handleUnsubscribeLink, { token });
    const res = await post(handleResubscribeLink, { token });
    expect(await res.json()).toEqual({ ok: true, status: "on" });
    expect(await rowOf(WREN)).toMatchObject({
      status: "subscribed",
      basis: "consent",
      surface: "resubscribe_link",
      unsubscribeToken: token,
    });
    expect(holder.resend).toEqual([
      [WREN, false],
      [WREN, true],
    ]);
    expect(await emailRefusal(core, WREN)).toBeNull();
  });

  it.each([
    ["a token nobody has", "0".repeat(64)],
    ["a token of the wrong shape", "' or 1=1 --"],
    ["no token", undefined],
    ["a token that isn't text", 12],
  ])(
    "says the link didn't work for %s, and changes nothing",
    async (_n, token) => {
      await record(WREN, true, "website_form");
      for (const handler of [handleUnsubscribeLink, handleResubscribeLink]) {
        const res = await post(handler, { token });
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({ ok: false, error: "invalid_link" });
      }
      expect((await rowOf(WREN))?.status).toBe("subscribed");
      expect(await history(WREN)).toEqual(["grant:website_form"]);
    },
  );

  it("says the same for a body that isn't JSON or is too long", async () => {
    const send = (body: string) =>
      handleUnsubscribeLink(
        new Request("http://localhost/email-updates/unsubscribe", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
        }),
      );
    expect((await send("{not json")).status).toBe(404);
    expect((await send("null")).status).toBe(404);
    expect(
      (await send(JSON.stringify({ token: "a".repeat(2000) }))).status,
    ).toBe(404);
  });

  it("won't resubscribe a deleted account's address, linked or not", async () => {
    await record(ada.email, true, "app_settings", {
      userId: ada.id,
      linkAccount: true,
    });
    const token = await tokenOf(ada.email);
    await post(handleUnsubscribeLink, { token });
    await db
      .update(schema.profiles)
      .set({ deletedAt: new Date() })
      .where(eq(schema.profiles.id, ada.id));
    expect((await post(handleResubscribeLink, { token })).status).toBe(404);
    expect((await rowOf(ada.email))?.status).toBe("unsubscribed");
    // It can still be turned off.
    expect((await post(handleUnsubscribeLink, { token })).status).toBe(200);

    // A website sign-up nobody linked, for a deleted account's address.
    const ben = { id: randomUUID(), email: "Ben@Example.test" };
    await db.insert(schema.profiles).values({ ...ben, deletedAt: new Date() });
    await record("ben@example.test", false, "unsubscribe_link");
    expect(
      await answerByToken(core, await tokenOf("ben@example.test"), true),
    ).toBe("invalid_link");
  });

  it("limits how often one address can try to resubscribe", async () => {
    const ip = "203.0.113.9";
    for (let i = 0; i < 20; i++) {
      expect(
        (await post(handleResubscribeLink, { token: "0".repeat(64), ip }))
          .status,
      ).toBe(404);
    }
    const res = await post(handleResubscribeLink, {
      token: "0".repeat(64),
      ip,
    });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ ok: false, error: "rate_limited" });
    // Someone else is not held up.
    expect(
      (
        await post(handleResubscribeLink, {
          token: "0".repeat(64),
          ip: "203.0.113.10",
        })
      ).status,
    ).toBe(404);
  });

  it("a mail provider's servers can unsubscribe many readers in a minute", async () => {
    // One-click unsubscribes come from the provider, not the reader.
    const ip = "203.0.113.20";
    for (let i = 0; i < 25; i++) {
      const email = `reader${i}@example.test`;
      await record(email, true, "website_form");
      const res = await post(handleUnsubscribeLink, {
        token: (await rowOf(email))!.unsubscribeToken,
        ip,
      });
      expect(res.status).toBe(200);
      expect((await rowOf(email))?.status).toBe("unsubscribed");
    }
    // Still bounded.
    let last = 200;
    for (let i = 0; i < 600 && last !== 429; i++)
      last = (await post(handleUnsubscribeLink, { token: "x", ip })).status;
    expect(last).toBe(429);
  });

  it("answers 503 without the address in the log when the database fails", async () => {
    await record(WREN, true, "website_form");
    const token = await tokenOf(WREN);
    const mend = await breakTheList();
    const res = await post(handleUnsubscribeLink, { token });
    await mend();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "unavailable" });
    expect(logged()).not.toContain(WREN);
  });

  it("answers a browser's preflight", () => {
    const res = emailLinkPreflight();
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-methods")).toBe(
      "POST, OPTIONS",
    );
  });

  it("builds links that carry the token and nothing else", () => {
    const token = "ab".repeat(32);
    vi.stubEnv("WEB_ORIGIN", "https://persistence.example.test/");
    vi.stubEnv("CORE_API_ORIGIN", "https://api.example.test");
    expect(unsubscribeLinks(token)).toEqual({
      page: `https://persistence.example.test/unsubscribe?token=${token}`,
      oneClick: `https://api.example.test/email-updates/unsubscribe?token=${token}`,
    });
    expect(unsubscribeLinks("not-a-token")).toBeNull();
  });
});

describe("the Resend webhook", () => {
  const NOW = Date.parse("2026-12-30T12:00:00Z");
  const sign = (body: string, at = NOW, id = "msg_1", secret = SECRET) => {
    const timestamp = String(Math.floor(at / 1000));
    const key = Buffer.from(secret.replace("whsec_", ""), "base64");
    const signature = createHmac("sha256", key)
      .update(`${id}.${timestamp}.${body}`)
      .digest("base64");
    return {
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": `v1,${signature}`,
    };
  };
  const deliver = (
    event: object | string,
    headers?: Record<string, string>,
  ) => {
    const body = typeof event === "string" ? event : JSON.stringify(event);
    return handleResendWebhook(
      new Request("http://localhost/resend/webhook", {
        method: "POST",
        headers: headers ?? sign(body),
        body,
      }),
      undefined,
      () => NOW,
    );
  };
  const unsubscribed = (email: string) => ({
    type: "contact.updated",
    created_at: new Date(NOW).toISOString(),
    data: { id: "c1", email, unsubscribed: true },
  });
  /** On the list, and Resend has been told. */
  const settled = async (email: string, at = new Date(NOW - 3_600_000)) => {
    await record(email, true, "website_form", {}, at);
    await pushToResend(core, email);
    holder.resend = [];
  };

  it("records an unsubscribe made from a Broadcast, so the app agrees", async () => {
    await settled(WREN);
    holder.contacts.set(WREN, true);
    const res = await deliver(unsubscribed("Wren@Example.test"));
    expect(res.status).toBe(200);
    expect(await rowOf(WREN)).toMatchObject({
      status: "unsubscribed",
      surface: "resend_webhook",
    });
    expect(await history(WREN)).toEqual([
      "grant:website_form",
      "withdraw:resend_webhook",
    ]);
    expect(await emailRefusal(core, WREN)).toBe("withdrawn");
  });

  it("the same event again changes nothing", async () => {
    await settled(WREN);
    holder.contacts.set(WREN, true);
    await deliver(unsubscribed(WREN));
    expect((await deliver(unsubscribed(WREN))).status).toBe(200);
    expect(await history(WREN)).toHaveLength(2);
  });

  it("ignores a late echo: Resend holds a yes now, so the yes stands", async () => {
    await settled(WREN);
    // Unsubscribed, then back on: Resend now says subscribed again, and the
    // event for the earlier unsubscribe arrives after both.
    holder.contacts.set(WREN, false);
    await deliver(unsubscribed(WREN));
    expect((await rowOf(WREN))?.status).toBe("subscribed");
  });

  it("while a yes of ours waits to reach Resend, only a later unsubscribe counts", async () => {
    // Answered an hour ago, never pushed. An event made BEFORE that answer is
    // the echo of something older: the yes stands.
    await record(WREN, true, "website_form", {}, new Date(NOW - 3_600_000));
    holder.contacts.set(WREN, true);
    const older = {
      ...unsubscribed(WREN),
      created_at: new Date(NOW - 7_200_000).toISOString(),
    };
    expect((await deliver(older)).status).toBe(200);
    expect((await rowOf(WREN))?.status).toBe("subscribed");
    // So does one with no time we can read.
    await deliver({ ...unsubscribed(WREN), created_at: "soon" });
    await deliver({ ...unsubscribed(WREN), created_at: undefined });
    expect((await rowOf(WREN))?.status).toBe("subscribed");

    // One made after it is theirs: the retry must not switch them back on.
    expect((await deliver(unsubscribed(WREN))).status).toBe(200);
    expect((await rowOf(WREN))?.status).toBe("unsubscribed");
    expect(await history(WREN)).toEqual([
      "grant:website_form",
      "withdraw:resend_webhook",
    ]);
  });

  it('off then on in the app: the echo of our own "off" doesn\'t undo the yes', async () => {
    const more = { userId: ada.id, linkAccount: true };
    await record(ada.email, true, "app_settings", more, new Date(NOW - 60_000));
    await pushToResend(core, ada.email, undefined, () => NOW - 60_000);
    // Off: the push is sent at NOW - 5 s. On again a second later, before
    // Resend has answered, so the yes is left waiting.
    await record(ada.email, false, "app_settings", more, new Date(NOW - 6_000));
    await pushToResend(core, ada.email, undefined, () => NOW - 5_000);
    await record(ada.email, true, "app_settings", more, new Date(NOW - 4_000));
    expect(await rowOf(ada.email)).toMatchObject({
      status: "subscribed",
      resendOffSentAt: new Date(NOW - 5_000),
    });
    expect(holder.contacts.get(ada.email)).toBe(true);

    // Resend reports the flag change it made for us, stamped after the yes.
    const echo = {
      ...unsubscribed(ada.email),
      created_at: new Date(NOW - 3_000).toISOString(),
    };
    expect((await deliver(echo)).status).toBe(200);
    expect((await rowOf(ada.email))?.status).toBe("subscribed");
    // And the waiting yes then reaches Resend.
    expect(await pushToResend(core, ada.email)).toBe("synced");
    expect(holder.contacts.get(ada.email)).toBe(false);

    // Long after our push, an unsubscribe there is their own.
    await db
      .update(subs)
      .set({
        syncNeededAt: new Date(NOW),
        resendOffSentAt: new Date(NOW - 3_600_000),
      })
      .where(eq(subs.email, ada.email));
    holder.contacts.set(ada.email, true);
    await deliver(unsubscribed(ada.email));
    expect((await rowOf(ada.email))?.status).toBe("unsubscribed");
  });

  it("asks for the event again while a push of ours is in flight", async () => {
    await settled(WREN);
    holder.contacts.set(WREN, true);
    await db
      .update(subs)
      .set({ syncLeaseUntil: new Date(NOW + 10_000) })
      .where(eq(subs.email, WREN));
    expect((await deliver(unsubscribed(WREN))).status).toBe(503);
    expect((await rowOf(WREN))?.status).toBe("subscribed");
    expect(logged()).not.toContain("example.test");

    // Sent again once the push is over, it is applied.
    await db
      .update(subs)
      .set({ syncLeaseUntil: new Date(NOW - 1) })
      .where(eq(subs.email, WREN));
    expect((await deliver(unsubscribed(WREN))).status).toBe(200);
    expect((await rowOf(WREN))?.status).toBe("unsubscribed");
  });

  it("leaves alone an address we have no yes for, or have never seen", async () => {
    await record(ada.email, false, "app_prompt_existing", { userId: ada.id });
    holder.contacts.set(ada.email, true);
    expect((await deliver(unsubscribed(ada.email))).status).toBe(200);
    expect((await deliver(unsubscribed("nobody@example.test"))).status).toBe(
      200,
    );
    expect((await rowOf(ada.email))?.status).toBe("declined");
    expect(await rowOf("nobody@example.test")).toBeUndefined();
  });

  it("a spam complaint withdraws every recipient and unsubscribes them in Resend", async () => {
    await settled(WREN);
    await settled(ada.email);
    const res = await deliver({
      type: "email.complained",
      created_at: new Date(NOW).toISOString(),
      data: { to: ["Wren@Example.test", ada.email, 42, "not an address"] },
    });
    expect(res.status).toBe(200);
    expect((await rowOf(WREN))?.status).toBe("unsubscribed");
    expect((await rowOf(ada.email))?.status).toBe("unsubscribed");
    expect(holder.resend).toEqual([
      [WREN, false],
      [ada.email, false],
    ]);
  });

  it("a complaint about an old email doesn't undo a later yes", async () => {
    await settled(WREN, new Date(NOW - 1_000));
    await deliver({
      type: "email.complained",
      created_at: new Date(NOW - 60_000).toISOString(),
      data: { to: [WREN] },
    });
    expect((await rowOf(WREN))?.status).toBe("subscribed");
    // With no readable time, the complaint counts.
    await deliver({ type: "email.complained", data: { to: [WREN] } });
    expect((await rowOf(WREN))?.status).toBe("unsubscribed");
  });

  it("acknowledges and ignores everything else", async () => {
    await settled(WREN);
    holder.contacts.set(WREN, true);
    for (const event of [
      { type: "email.delivered", data: { to: [WREN] } },
      { type: "contact.updated", data: { email: WREN, unsubscribed: false } },
      { type: "contact.updated", data: { email: 7, unsubscribed: true } },
      { type: "contact.updated", data: { email: "x", unsubscribed: true } },
      { type: "email.complained", data: { to: WREN } },
      { type: "contact.updated" },
    ]) {
      expect((await deliver(event)).status).toBe(200);
    }
    expect((await rowOf(WREN))?.status).toBe("subscribed");
  });

  it("refuses anything not signed by Resend, before reading it", async () => {
    await settled(WREN);
    holder.contacts.set(WREN, true);
    const body = JSON.stringify(unsubscribed(WREN));
    const good = sign(body);
    const refusedWith = async (headers: Record<string, string>) => {
      const res = await deliver(body, headers);
      expect(res.status).toBe(401);
    };
    await refusedWith({});
    await refusedWith({ ...good, "svix-signature": "v1,AAAA" });
    await refusedWith({ ...good, "svix-signature": "nonsense" });
    await refusedWith({ ...good, "svix-id": "msg_2" });
    await refusedWith({ ...good, "svix-timestamp": "soon" });
    // Signed with another key, and signed long ago.
    await refusedWith(
      sign(
        body,
        NOW,
        "msg_1",
        `whsec_${Buffer.from("other").toString("base64")}`,
      ),
    );
    await refusedWith(sign(body, NOW - 6 * 60_000));
    await refusedWith(sign(body, NOW + 6 * 60_000));
    // A changed body no longer matches its signature.
    expect((await deliver(body.replace(WREN, ada.email), good)).status).toBe(
      401,
    );
    expect((await rowOf(WREN))?.status).toBe("subscribed");

    // One of several signatures matching is enough (Resend rotating its key).
    expect(
      isValidResendSignature(
        body,
        {
          id: good["svix-id"],
          timestamp: good["svix-timestamp"],
          signature: `v1,AAAA v2,zzz ${good["svix-signature"]}`,
        },
        SECRET,
        NOW,
      ),
    ).toBe(true);
    expect(
      isValidResendSignature(
        body,
        {
          id: good["svix-id"],
          timestamp: good["svix-timestamp"],
          signature: good["svix-signature"],
        },
        "whsec_",
        NOW,
      ),
    ).toBe(false);
  });

  it("answers 503 until its secret is set, and 400 for a signed body that isn't JSON", async () => {
    expect((await deliver("{nope")).status).toBe(400);
    vi.stubEnv("RESEND_WEBHOOK_SECRET", "");
    const res = await deliver(unsubscribed(WREN));
    expect(res.status).toBe(503);
  });

  it("asks Resend to send the event again when it can't be handled, without logging the address", async () => {
    await settled(WREN);
    holder.contactFails = true;
    expect((await deliver(unsubscribed(WREN))).status).toBe(503);
    expect((await rowOf(WREN))?.status).toBe("subscribed");

    const mend = await breakTheList();
    const res = await deliver({
      type: "email.complained",
      data: { to: [WREN] },
    });
    await mend();
    expect(res.status).toBe(503);
    expect(logged()).not.toContain(WREN);
  });
});
