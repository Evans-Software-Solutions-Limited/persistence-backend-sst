import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import type { Db } from "@persistence/db/client";
import * as schema from "@persistence/db/schema";
import { asc, eq } from "drizzle-orm";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import Elysia from "elysia";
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
 * PER-266, PR 1: the marketing-email consent record, its API and the Resend
 * list. A real Postgres with the shipped migration, the real routes, service
 * and sync. Sign-in, Supabase's account lookup and Resend are stand-ins: no
 * live call, and no email is sent.
 */
const holder = vi.hoisted(() => ({
  db: null as unknown,
  /** What Resend was told: [email, subscribed]. */
  resend: [] as [string, boolean][],
  resendFails: null as Error | null,
  /** Runs while a push is in flight. */
  duringPush: null as null | (() => Promise<void>),
  sent: [] as Record<string, unknown>[],
}));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  // "Bearer <user id>|<email>", plus "|admin" for an admin.
  getAuthUser: async (header?: string) => {
    if (!header?.startsWith("Bearer ")) return null;
    const [sub, email, admin] = header.slice(7).split("|");
    return {
      sub,
      ...(email ? { email } : {}),
      app_metadata: { admin: admin === "admin" },
    };
  },
}));
vi.mock("../../leads/resendClient", async (original) => ({
  ...(await original<object>()),
  setMarketingContact: async (email: string, subscribed: boolean) => {
    if (holder.duringPush) await holder.duringPush();
    if (holder.resendFails) throw holder.resendFails;
    holder.resend.push([email, subscribed]);
  },
  sendEmail: async (input: Record<string, unknown>) => {
    holder.sent.push(input);
  },
}));

import { accountDeleteHandler } from "../../account/delete/accountDeleteHandler";
import { adminEmailListHandler } from "../../admin/marketing/adminEmailListHandler";
import { COACH_SCHEDULER_JOBS } from "../../coaching/scheduler/jobs";
import { emailListSyncJob } from "../../coaching/scheduler/jobs/emailListSync";
import { resetRateLimits } from "../../leads/rateLimit";
import { ResendNotConfiguredError } from "../../leads/resendClient";
import {
  drizzleOn,
  emptyDatabase,
  sqlFile,
} from "../../translation/__tests__/translationTestKit";
import { AccountRepository } from "../../account/accountRepository";
import {
  cleanEmail,
  emailListNumbers,
  emailRefusal,
  EmailUpdatesStoreError,
  recordEmailAnswer,
  withdrawDeletedAccounts,
  withdrawForDeletedAccount,
  withoutAddressInErrors,
} from "../emailConsent";
import {
  PUSH_LEASE_MS,
  type PushOutcome,
  pushToResend,
  syncEmailList,
} from "../emailListSync";
import {
  ANSWERS_PER_MINUTE,
  emailUpdatesRoutesWith,
} from "../emailUpdatesHandler";
import {
  MARKETING_FROM,
  MarketingEmailRefusedError,
  sendMarketingEmail,
} from "../sendMarketingEmail";
import {
  APP_SURFACES,
  basisFor,
  EMAIL_SURFACES,
  type EmailSurface,
  provesOwnership,
  wordingFor,
} from "../surfaces";

const MIGRATION = "20261229180000_email_marketing_consent";
/** PR 2 added each row's unsubscribe token. */
const TOKEN_MIGRATION = "20261230090000_email_marketing_unsubscribe_token";
const subs = schema.emailMarketingSubscriptions;
const events = schema.emailMarketingConsentEvents;

/** Ada and Ben have accounts. Wren only ever used the website. */
const ada = { id: randomUUID(), email: "ada@example.test" };
const ben = { id: randomUUID(), email: "ben@example.test" };
const WREN = "wren@example.test";

let pg: PGlite;
let db: PgliteDatabase<typeof schema>;
/** The same database, as the service functions type it. */
let core: Db;
/** Which account ids Supabase says have a confirmed address. */
let confirmed: Set<string>;
let identityDown: boolean;

const app = new Elysia()
  .use(
    emailUpdatesRoutesWith(async (id) => {
      if (identityDown) throw new Error("supabase is down");
      const who = [ada, ben].find((p) => p.id === id)!;
      return {
        id,
        email: who.email.toUpperCase(),
        emailConfirmedAt: confirmed.has(id) ? "2026-12-01T00:00:00Z" : null,
      };
    }),
  )
  .use(adminEmailListHandler)
  .use(accountDeleteHandler);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
async function call(
  method: "GET" | "PUT" | "DELETE",
  path: string,
  who: { id: string; email?: string } | null,
  body?: object,
  admin = false,
) {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        ...(who
          ? {
              authorization: `Bearer ${who.id}|${who.email ?? ""}${admin ? "|admin" : ""}`,
            }
          : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
  return { status: res.status, body: (await res.json()) as Json };
}
const read = (who: typeof ada) => call("GET", "/me/email-updates", who);
const answer = (
  who: { id: string; email?: string },
  wants: boolean,
  more: { surface?: string; wording?: string | null; campaign?: string } = {},
) => {
  const surface = more.surface ?? "app_settings";
  const known = Object.hasOwn(EMAIL_SURFACES, surface)
    ? wordingFor(surface as EmailSurface)
    : "box-1";
  // The app says which wording it showed. `null` leaves it out.
  const { wording = wants ? known : null, ...rest } = more;
  return call("PUT", "/me/email-updates", who, {
    wants,
    ...rest,
    surface,
    ...(wording ? { wording } : {}),
  });
};
/** An answer from a surface with no route yet (website, checkout). */
const record = (
  email: string,
  wants: boolean,
  surface: EmailSurface,
  more: { campaign?: string; userId?: string } = {},
) =>
  core.transaction((tx) =>
    recordEmailAnswer(tx, { email, wants, surface, ...more }),
  );
const rowOf = async (email: string) =>
  (await db.select().from(subs).where(eq(subs.email, email)))[0];
const history = (email: string) =>
  db
    .select()
    .from(events)
    .where(eq(events.email, email))
    .orderBy(asc(events.id));

beforeAll(async () => {
  pg = await emptyDatabase();
  // The kit made every table from the Drizzle schema. Ours come from the
  // migration instead, so its constraints and indexes are the real ones.
  await pg.exec(sqlFile("rollbacks", MIGRATION));
  await pg.exec(sqlFile("migrations", MIGRATION));
  await pg.exec(sqlFile("migrations", TOKEN_MIGRATION));
  db = drizzleOn(pg);
  holder.db = db;
  core = db as unknown as Db;
});
afterAll(() => pg.close());
beforeEach(async () => {
  await pg.exec(
    `truncate email_marketing_subscriptions, email_marketing_consent_events, profiles cascade`,
  );
  await db.insert(schema.profiles).values([ada, ben]);
  holder.resend = [];
  holder.resendFails = null;
  holder.duringPush = null;
  holder.sent = [];
  confirmed = new Set([ada.id, ben.id]);
  identityDown = false;
  resetRateLimits();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the migration", () => {
  it("can be run again, rolled back and run forward again", async () => {
    await record(WREN, true, "website_form");
    await pg.exec(sqlFile("migrations", MIGRATION));
    expect((await rowOf(WREN))?.status).toBe("subscribed");

    await pg.exec(sqlFile("rollbacks", MIGRATION));
    await pg.exec(sqlFile("rollbacks", MIGRATION));
    const left = await pg.query(
      `select 1 from information_schema.tables where table_name like 'email_marketing_%'`,
    );
    expect(left.rows).toHaveLength(0);

    await pg.exec(sqlFile("migrations", MIGRATION));
    await pg.exec(sqlFile("migrations", TOKEN_MIGRATION));
    expect(await rowOf(WREN)).toBeUndefined();
  });

  it("keeps both tables away from the apps' database roles", async () => {
    const rls = await pg.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class where relname like 'email_marketing_%' and relkind = 'r'`,
    );
    expect(rls.rows).toHaveLength(2);
    expect(rls.rows.every((r) => r.relrowsecurity)).toBe(true);
    const grants = await pg.query(
      `select 1 from information_schema.role_table_grants where table_name like 'email_marketing_%' and grantee in ('anon', 'authenticated')`,
    );
    expect(grants.rows).toHaveLength(0);
  });

  it("refuses a yes with no basis, and a basis on anything else", async () => {
    const insert = (action: string, basis: string | null) =>
      pg.query(
        `insert into email_marketing_consent_events (email, action, basis, wording_version, surface) values ('x@example.test', $1, $2, 'box-1', 'website_form')`,
        [action, basis],
      );
    await expect(insert("grant", null)).rejects.toThrow(/basis_check/);
    await expect(insert("withdraw", "consent")).rejects.toThrow(/basis_check/);
    await expect(insert("maybe", null)).rejects.toThrow(/action_check/);
    await expect(
      pg.query(
        `insert into email_marketing_subscriptions (email, status, surface, wording_version) values ('Mixed@Example.test', 'declined', 'website_form', 'box-1')`,
      ),
    ).rejects.toThrow(/email_check/);
    await expect(
      pg.query(
        `insert into email_marketing_subscriptions (email, status, surface, wording_version) values ('y@example.test', 'subscribed', 'website_form', 'box-1')`,
      ),
    ).rejects.toThrow(/basis_check/);
  });
});

describe("surfaces", () => {
  it("only the paid sign-ups are opt-out", () => {
    const optOut = Object.entries(EMAIL_SURFACES)
      .filter(([, s]) => s.approach === "opt_out")
      .map(([name]) => name)
      .sort();
    expect(optOut).toEqual([
      "blc_checkout",
      "coach_sign_up",
      "founding_checkout",
    ]);
    expect(basisFor("founding_checkout")).toBe("soft_opt_in");
    expect(basisFor("app_sign_up")).toBe("consent");
    expect(basisFor("voucher_redeem")).toBe("consent");
  });

  it("the app answers only for its own four surfaces", () => {
    expect([...APP_SURFACES].sort()).toEqual(
      Object.entries(EMAIL_SURFACES)
        .filter(([, s]) => s.from === "app")
        .map(([name]) => name)
        .sort(),
    );
  });
});

describe("GET and PUT /me/email-updates", () => {
  it("needs a signed-in account", async () => {
    expect((await call("GET", "/me/email-updates", null)).status).toBe(401);
    expect(
      (
        await call("PUT", "/me/email-updates", null, {
          wants: true,
          surface: "app_settings",
        })
      ).status,
    ).toBe(401);
    expect(await db.select().from(events)).toHaveLength(0);
  });

  it("says not asked until the account has answered", async () => {
    expect((await read(ada)).body.data).toEqual({
      status: "not_asked",
      basis: null,
      answeredAt: null,
    });
  });

  it("a yes saves the answer, its proof, and adds the person to the list", async () => {
    const res = await answer(ada, true, {
      surface: "app_sign_up",
      wording: wordingFor("app_sign_up"),
      campaign: " new-year ",
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: "on", basis: "consent" });
    expect((await read(ada)).body.data.status).toBe("on");

    expect(await rowOf(ada.email)).toMatchObject({
      userId: ada.id,
      status: "subscribed",
      basis: "consent",
      surface: "app_sign_up",
      campaign: "new-year",
      wordingVersion: "box-1",
      syncNeededAt: null,
    });
    expect(await history(ada.email)).toMatchObject([
      {
        userId: ada.id,
        action: "grant",
        basis: "consent",
        wordingVersion: "box-1",
        surface: "app_sign_up",
        campaign: "new-year",
      },
    ]);
    expect(holder.resend).toEqual([[ada.email, true]]);
  });

  it("turning it off is a withdrawal, and unsubscribes in Resend", async () => {
    await answer(ada, true);
    const res = await answer(ada, false);
    expect(res.body.data).toMatchObject({ status: "off", basis: null });
    expect(await rowOf(ada.email)).toMatchObject({
      status: "unsubscribed",
      basis: null,
      syncNeededAt: null,
    });
    expect((await history(ada.email)).map((e) => e.action)).toEqual([
      "grant",
      "withdraw",
    ]);
    expect(holder.resend).toEqual([
      [ada.email, true],
      [ada.email, false],
    ]);
    expect(await emailRefusal(core, ada.email)).toBe("withdrawn");
  });

  it("a no from someone never subscribed is a decline, and they stay off", async () => {
    const res = await answer(ada, false, { surface: "app_prompt_existing" });
    expect(res.body.data.status).toBe("off");
    expect(await rowOf(ada.email)).toMatchObject({
      status: "declined",
      basis: null,
      surface: "app_prompt_existing",
    });
    await answer(ada, false);
    expect((await history(ada.email)).map((e) => e.action)).toEqual([
      "decline",
      "decline",
    ]);
    expect(await rowOf(ada.email)).toMatchObject({
      status: "declined",
      surface: "app_prompt_existing",
    });
    // Unsubscribed in Resend too, in case the old waitlist knew the address.
    expect(holder.resend).toEqual([[ada.email, false]]);
    expect(await emailRefusal(core, ada.email)).toBe("declined");
  });

  it("a second yes adds proof and keeps where the person first joined", async () => {
    await answer(ada, true, { surface: "app_sign_up", campaign: "ig" });
    await answer(ada, true, { surface: "app_settings" });
    expect(await history(ada.email)).toHaveLength(2);
    expect(await rowOf(ada.email)).toMatchObject({
      surface: "app_sign_up",
      campaign: "ig",
    });
    expect(holder.resend).toHaveLength(1);
  });

  it("takes the account and email from the token, never the body", async () => {
    await answer(ada, true);
    const res = await call("PUT", "/me/email-updates", ben, {
      wants: false,
      surface: "app_settings",
      email: ada.email,
      userId: ada.id,
    });
    // Either refused outright or applied to Ben alone; never to Ada.
    expect([200, 422]).toContain(res.status);
    expect((await rowOf(ada.email))?.status).toBe("subscribed");
    expect((await read(ada)).body.data.status).toBe("on");
    expect((await history(ada.email)).every((e) => e.userId === ada.id)).toBe(
      true,
    );
  });

  it("one person never sees or changes another's answer", async () => {
    await answer(ada, true);
    expect((await read(ben)).body.data.status).toBe("not_asked");
    await answer(ben, false);
    expect((await read(ada)).body.data.status).toBe("on");
    expect((await rowOf(ben.email))?.userId).toBe(ben.id);
    expect((await rowOf(ada.email))?.userId).toBe(ada.id);
  });

  it("refuses a yes given to wording the server no longer records", async () => {
    const res = await answer(ada, true, { wording: "box-0" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("consent_wording_changed");
    expect(await rowOf(ada.email)).toBeUndefined();
    // A yes that doesn't say which wording was shown proves nothing.
    const unnamed = await answer(ada, true, { wording: null });
    expect(unnamed.status).toBe(409);
    expect(unnamed.body.code).toBe("consent_wording_changed");
    expect(await rowOf(ada.email)).toBeUndefined();
    // A no is always taken.
    await answer(ada, true);
    expect((await answer(ada, false, { wording: "box-0" })).status).toBe(200);
    expect((await rowOf(ada.email))?.status).toBe("unsubscribed");
  });

  it("refuses surfaces the app doesn't own, and an account with no email", async () => {
    expect((await answer(ada, true, { surface: "website_form" })).status).toBe(
      422,
    );
    expect(
      (await answer(ada, true, { surface: "resend_webhook" })).status,
    ).toBe(422);
    const noEmail = await answer({ id: ada.id, email: "" }, true);
    expect(noEmail.status).toBe(422);
    expect(noEmail.body.code).toBe("no_email");
    expect((await read({ id: ada.id, email: "" })).body.data.status).toBe(
      "not_asked",
    );
    expect(await db.select().from(events)).toHaveLength(0);
  });

  it("limits how often one account can answer", async () => {
    for (let i = 0; i < ANSWERS_PER_MINUTE; i += 1) {
      expect((await answer(ada, false)).status).toBe(200);
    }
    const res = await answer(ada, true);
    expect(res.status).toBe(429);
    expect(res.body.code).toBe("rate_limited");
    expect((await answer(ben, true)).status).toBe(200);
  });

  it("never touches the advertising-measurement consent", async () => {
    await db
      .update(schema.profiles)
      .set({ marketingConsent: false })
      .where(eq(schema.profiles.id, ada.id));
    await answer(ada, true);
    await answer(ben, true);
    await answer(ben, false);
    const rows = await db.select().from(schema.profiles);
    expect(rows.find((p) => p.id === ada.id)?.marketingConsent).toBe(false);
    expect(rows.find((p) => p.id === ben.id)?.marketingConsent).toBeNull();
    // And the ad consent says nothing about email: Ben said true to ads…
    await db
      .update(schema.profiles)
      .set({ marketingConsent: true })
      .where(eq(schema.profiles.id, ben.id));
    expect(await emailRefusal(core, ben.email)).toBe("withdrawn");
  });
});

describe("a website sign-up with no account", () => {
  it("is held by email alone, with its source and campaign", async () => {
    await record(WREN, true, "website_form", { campaign: "li" });
    expect(await rowOf(WREN)).toMatchObject({
      userId: null,
      status: "subscribed",
      basis: "consent",
      surface: "website_form",
      campaign: "li",
    });
    expect(await emailRefusal(core, WREN)).toBeNull();
  });

  it("is linked when that address gets an account with a confirmed email", async () => {
    await record(ada.email, true, "website_form", { campaign: "ig" });
    expect((await read(ada)).body.data).toMatchObject({
      status: "on",
      basis: "consent",
    });
    expect((await rowOf(ada.email))?.userId).toBe(ada.id);
    // Linking is not an answer: the history has only the website's yes.
    expect(await history(ada.email)).toHaveLength(1);
    // The account can now turn it off.
    await answer(ada, false);
    expect((await rowOf(ada.email))?.status).toBe("unsubscribed");
  });

  it("is not shown to, or changed by, an account that hasn't confirmed the address", async () => {
    await record(ada.email, true, "website_form");
    confirmed.delete(ada.id);
    expect((await read(ada)).body.data.status).toBe("not_asked");
    const res = await answer(ada, false);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("email_not_confirmed");
    expect(await rowOf(ada.email)).toMatchObject({
      userId: null,
      status: "subscribed",
    });
    expect(await history(ada.email)).toHaveLength(1);
    expect(holder.resend).toHaveLength(0);
  });

  it("an unconfirmed account can't make a form's yes count as its own", async () => {
    // It says no (which needs no proof and links the row), anyone turns the
    // row on through the public form, and then it says yes.
    confirmed.delete(ada.id);
    expect((await answer(ada, false)).status).toBe(200);
    await record(ada.email, true, "website_form");
    const res = await answer(ada, true);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("email_not_confirmed");
    expect(await rowOf(ada.email)).toMatchObject({
      status: "subscribed",
      surface: "website_form",
    });
    // Confirmed, the same yes is its own, and takes over while the form's
    // is still waiting to reach Resend.
    confirmed.add(ada.id);
    const waiting = (await rowOf(ada.email))!;
    expect(waiting.syncNeededAt).not.toBeNull();
    expect((await answer(ada, true)).status).toBe(200);
    expect(await rowOf(ada.email)).toMatchObject({
      status: "subscribed",
      surface: "app_settings",
      syncVersion: waiting.syncVersion + 1,
    });
  });

  it("is not linked while Supabase can't be asked", async () => {
    await record(ada.email, true, "website_form");
    identityDown = true;
    expect((await read(ada)).body.data.status).toBe("not_asked");
    expect((await rowOf(ada.email))?.userId).toBeNull();
    identityDown = false;
    expect((await read(ada)).body.data.status).toBe("on");
  });

  it("an account that changed its address keeps the row it answered on", async () => {
    await answer(ada, true);
    const moved = { id: ada.id, email: "ada.new@example.test" };
    expect((await read(moved)).body.data.status).toBe("on");
    await answer(moved, false);
    expect((await rowOf(ada.email))?.status).toBe("unsubscribed");
    expect(await rowOf(moved.email)).toBeUndefined();
  });

  it("another account's row for the same address is never taken", async () => {
    // Ben's row is, wrongly, under the address Ada's token carries.
    await core.transaction((tx) =>
      recordEmailAnswer(tx, {
        email: "shared@example.test",
        userId: ben.id,
        linkAccount: true,
        wants: true,
        surface: "app_settings",
      }),
    );
    const asAda = { id: ada.id, email: "shared@example.test" };
    expect((await read(asAda)).body.data.status).toBe("not_asked");
    expect((await answer(asAda, false)).status).toBe(409);
    expect(await rowOf("shared@example.test")).toMatchObject({
      userId: ben.id,
      status: "subscribed",
    });
  });
});

describe("paid sign-ups (soft opt-in)", () => {
  it("leaving the box unticked subscribes on the soft opt-in basis", async () => {
    await record(WREN, true, "founding_checkout");
    expect(await rowOf(WREN)).toMatchObject({
      status: "subscribed",
      basis: "soft_opt_in",
      wordingVersion: "soft-opt-in-1",
    });
    expect((await history(WREN))[0]).toMatchObject({
      action: "grant",
      basis: "soft_opt_in",
    });
  });

  it("ticking Don't email me these is recorded and nobody is subscribed", async () => {
    await record(WREN, false, "coach_sign_up");
    expect(await rowOf(WREN)).toMatchObject({
      status: "declined",
      basis: null,
    });
    expect(await emailRefusal(core, WREN)).toBe("declined");
  });

  it("an explicit yes later replaces the soft opt-in, and a later soft opt-in doesn't replace a yes", async () => {
    await record(WREN, true, "blc_checkout");
    await record(WREN, true, "website_form", { campaign: "ig" });
    expect(await rowOf(WREN)).toMatchObject({
      basis: "consent",
      surface: "website_form",
      campaign: "ig",
    });
    await record(WREN, true, "founding_checkout");
    expect(await rowOf(WREN)).toMatchObject({
      basis: "consent",
      surface: "website_form",
    });
  });

  it("opting out at checkout withdraws an earlier yes", async () => {
    await record(WREN, true, "website_form");
    await record(WREN, false, "founding_checkout");
    expect((await rowOf(WREN))?.status).toBe("unsubscribed");
    expect((await history(WREN)).map((e) => e.action)).toEqual([
      "grant",
      "withdraw",
    ]);
    // And a yes after that subscribes again, as a new subscription.
    await record(WREN, true, "resubscribe_link");
    expect(await rowOf(WREN)).toMatchObject({
      status: "subscribed",
      surface: "resubscribe_link",
    });
  });
});

describe("paid sign-ups and vouchers, answered by the signed-in buyer", () => {
  it("an unticked Don't email me these subscribes a buyer with no answer", async () => {
    const res = await answer(ada, true, {
      surface: "coach_sign_up",
      campaign: "new-year",
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: "on", basis: "soft_opt_in" });
    expect(await rowOf(ada.email)).toMatchObject({
      userId: ada.id,
      status: "subscribed",
      basis: "soft_opt_in",
      surface: "coach_sign_up",
      campaign: "new-year",
      wordingVersion: "soft-opt-in-1",
    });
    expect(holder.resend).toEqual([[ada.email, true]]);
  });

  it("ticking it is recorded, and withdraws a yes given earlier", async () => {
    expect(
      (await answer(ada, false, { surface: "blc_checkout" })).body.data.status,
    ).toBe("off");
    expect((await rowOf(ada.email))?.status).toBe("declined");

    await answer(ben, true);
    expect(
      (await answer(ben, false, { surface: "founding_checkout" })).body.data
        .status,
    ).toBe("off");
    expect((await rowOf(ben.email))?.status).toBe("unsubscribed");
    expect(holder.resend.at(-1)).toEqual([ben.email, false]);
  });

  it("never overturns a no, an unsubscribe, or a yes already given", async () => {
    // Said no in the app.
    await answer(ada, false);
    const afterNo = await answer(ada, true, { surface: "founding_checkout" });
    expect(afterNo.status).toBe(200);
    expect(afterNo.body.data.status).toBe("off");
    expect((await rowOf(ada.email))?.status).toBe("declined");

    // Unsubscribed.
    await answer(ben, true);
    await answer(ben, false);
    expect(
      (await answer(ben, true, { surface: "coach_sign_up" })).body.data.status,
    ).toBe("off");
    expect((await rowOf(ben.email))?.status).toBe("unsubscribed");

    // No history row for an answer that changed nothing.
    expect((await history(ada.email)).map((e) => e.action)).toEqual([
      "decline",
    ]);
    expect((await history(ben.email)).map((e) => e.action)).toEqual([
      "grant",
      "withdraw",
    ]);
  });

  it("a no landing at the same moment is not overturned", async () => {
    // The soft opt-in decides under the row's lock: once any answer is on
    // record it takes nothing, whatever it read before.
    await record(ada.email, false, "app_settings", { userId: ada.id });
    const row = await core.transaction((tx) =>
      recordEmailAnswer(tx, {
        email: ada.email,
        userId: ada.id,
        wants: true,
        surface: "coach_sign_up",
        onlyIfUnanswered: true,
      }),
    );
    expect(row.status).toBe("declined");
    expect((await history(ada.email)).map((e) => e.action)).toEqual([
      "decline",
    ]);
  });

  it("the voucher box can turn email back on at Resend; a paid sign-up can't", () => {
    expect(provesOwnership("voucher_redeem")).toBe(true);
    expect(provesOwnership("coach_sign_up")).toBe(false);
    expect(provesOwnership("founding_checkout")).toBe(false);
    expect(provesOwnership("blc_checkout")).toBe(false);
  });

  it("leaves an explicit yes resting on consent", async () => {
    await answer(ada, true, { surface: "app_sign_up" });
    const res = await answer(ada, true, { surface: "blc_checkout" });
    expect(res.body.data).toMatchObject({ status: "on", basis: "consent" });
    expect(await rowOf(ada.email)).toMatchObject({
      basis: "consent",
      surface: "app_sign_up",
    });
    expect(await history(ada.email)).toHaveLength(1);
  });

  it("needs the wording shown and a confirmed address, like any yes", async () => {
    const stale = await answer(ada, true, {
      surface: "coach_sign_up",
      wording: "soft-opt-in-0",
    });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("consent_wording_changed");

    confirmed.delete(ada.id);
    const unproved = await answer(ada, true, { surface: "coach_sign_up" });
    expect(unproved.status).toBe(409);
    expect(unproved.body.code).toBe("email_not_confirmed");
    expect(await rowOf(ada.email)).toBeUndefined();
  });

  it("never takes over an address another account answered for", async () => {
    await answer(ada, true);
    const res = await answer({ id: ben.id, email: ada.email }, true, {
      surface: "founding_checkout",
    });
    expect(res.status).toBe(409);
    expect(await rowOf(ada.email)).toMatchObject({
      userId: ada.id,
      basis: "consent",
    });
  });

  it("a ticked voucher box is an ordinary yes", async () => {
    const res = await answer(ada, true, { surface: "voucher_redeem" });
    expect(res.body.data).toMatchObject({ status: "on", basis: "consent" });
    expect(await rowOf(ada.email)).toMatchObject({
      surface: "voucher_redeem",
      wordingVersion: "box-1",
    });
  });
});

describe("keeping Resend in step", () => {
  it("saves the answer even when Resend is down, and retries later", async () => {
    holder.resendFails = new Error("fetch failed for ada@example.test");
    const res = await answer(ada, true);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("on");
    const waiting = await rowOf(ada.email);
    expect(waiting?.syncNeededAt).not.toBeNull();
    expect(waiting?.syncAttempts).toBe(1);
    // The address never reaches the log.
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      ada.email,
    );

    expect(await syncEmailList(core)).toEqual({ synced: 0, failed: 1 });
    expect((await rowOf(ada.email))?.syncAttempts).toBe(2);

    holder.resendFails = null;
    expect(await syncEmailList(core)).toEqual({ synced: 1, failed: 0 });
    expect(await rowOf(ada.email)).toMatchObject({
      syncNeededAt: null,
      syncAttempts: 0,
    });
    expect(holder.resend).toEqual([[ada.email, true]]);
    expect(await syncEmailList(core)).toEqual({ synced: 0, failed: 0 });
  });

  it("pushes the current state, so a withdrawal made while down wins", async () => {
    holder.resendFails = new Error("down");
    await answer(ada, true);
    await answer(ada, false);
    holder.resendFails = null;
    await syncEmailList(core);
    expect(holder.resend).toEqual([[ada.email, false]]);
  });

  it("keeps a change queued if the state moved while it was being pushed", async () => {
    await record(WREN, true, "website_form");
    holder.duringPush = async () => {
      holder.duringPush = null;
      await record(WREN, false, "unsubscribe_link");
    };
    expect(await pushToResend(core, WREN)).toBe("synced");
    // Resend was told "subscribed", which is now stale: still queued.
    expect((await rowOf(WREN))?.syncNeededAt).not.toBeNull();
    await syncEmailList(core);
    expect(holder.resend.at(-1)).toEqual([WREN, false]);
    expect((await rowOf(WREN))?.syncNeededAt).toBeNull();
  });

  it("waits, without counting a failure, while Resend isn't configured", async () => {
    holder.resendFails = new ResendNotConfiguredError();
    await record(WREN, true, "website_form");
    await record("b@example.test", true, "website_form");
    expect(await pushToResend(core, WREN)).toBe("not_configured");
    expect(await syncEmailList(core)).toEqual({ synced: 0, failed: 0 });
    expect(await rowOf(WREN)).toMatchObject({ syncAttempts: 0 });
    expect((await rowOf(WREN))?.syncNeededAt).not.toBeNull();
  });

  it("has nothing to do for an address that is in step or unknown", async () => {
    expect(await pushToResend(core, "nobody@example.test")).toBe(
      "nothing_to_do",
    );
    await answer(ada, true);
    expect(await pushToResend(core, ada.email)).toBe("nothing_to_do");
  });

  it("stops at its limit and at its deadline, least-tried first", async () => {
    for (const name of ["a", "b", "c"]) {
      await record(`${name}@example.test`, true, "website_form");
    }
    await db
      .update(subs)
      .set({ syncAttempts: 5 })
      .where(eq(subs.email, "a@example.test"));
    expect(await syncEmailList(core, { limit: 2 })).toEqual({
      synced: 2,
      failed: 0,
    });
    expect(holder.resend.map(([email]) => email).sort()).toEqual([
      "b@example.test",
      "c@example.test",
    ]);
    expect(
      await syncEmailList(core, { deadline: 1_000, clock: () => 1_000 }),
    ).toEqual({ synced: 0, failed: 0 });
    expect((await rowOf("a@example.test"))?.syncNeededAt).not.toBeNull();
  });

  it("runs from the coach scheduler, before the session reminders", async () => {
    const names = COACH_SCHEDULER_JOBS.map((j) => j.name);
    expect(names).toContain("email_list_sync");
    expect(names.indexOf("email_list_sync")).toBeLessThan(
      names.indexOf("session_reminders"),
    );
    await record(WREN, true, "website_form");
    expect(
      await emailListSyncJob.run({
        now: new Date(),
        dispatcher: {} as never,
        deadline: Date.now() + 5_000,
      }),
    ).toEqual({ synced: 1, failed: 0, withdrawn: 0 });
    await record(WREN, false, "unsubscribe_link");
    expect(
      await emailListSyncJob.run({ now: new Date(), dispatcher: {} as never }),
    ).toEqual({ synced: 1, failed: 0, withdrawn: 0 });
  });
});

describe("sendMarketingEmail", () => {
  beforeEach(() => {
    vi.stubEnv("WEB_ORIGIN", "https://persistence.example.test");
    vi.stubEnv("CORE_API_ORIGIN", "https://api.example.test");
  });
  const email = (to: string, more: object = {}) => ({
    to,
    subject: "New in Persistence",
    text: "Hello",
    bodyHtml: "<p>Hello</p>",
    ...more,
  });
  const refused = async (to: string, more: object = {}) => {
    const err = await sendMarketingEmail(core, email(to, more)).catch((e) => e);
    expect(err).toBeInstanceOf(MarketingEmailRefusedError);
    expect(err.message).not.toContain(to);
    return (err as MarketingEmailRefusedError).reason;
  };

  it("sends to a current yes, from the marketing sender, with the footer and one-click unsubscribe", async () => {
    await record(WREN, true, "website_form");
    const token = (await rowOf(WREN))!.unsubscribeToken;
    await sendMarketingEmail(
      core,
      email(" Wren@Example.test ", { idempotencyKey: "k1" }),
    );
    expect(holder.sent).toHaveLength(1);
    const sent = holder.sent[0] as Record<string, string>;
    const page = `https://persistence.example.test/unsubscribe?token=${token}`;
    expect(sent).toMatchObject({
      to: WREN,
      subject: "New in Persistence",
      from: MARKETING_FROM,
      replyTo: "admin@evans-software-solutions.com",
      headers: {
        "List-Unsubscribe": `<https://api.example.test/email-updates/unsubscribe?token=${token}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
      idempotencyKey: "k1",
    });
    // Canvas frame 7, in both parts of the email.
    expect(sent.text).toBe(
      `Hello\n\nYou asked for product updates, tips and offers. Unsubscribe: ${page}\n\n` +
        "Evans Software Solutions Limited · Company number 16938357 · Registered in England and Wales\n" +
        "Registered office: 320 Loughborough Road, West Bridgford, Nottingham, England, NG2 7FB\n" +
        "Terms: https://persistence.example.test/terms\nPrivacy: https://persistence.example.test/privacy",
    );
    expect(sent.html).toContain("<p>Hello</p>");
    expect(sent.html).toContain(
      `You asked for product updates, tips and offers. <a href="${page}"`,
    );
    expect(sent.html).toContain(">Unsubscribe</a>");
    // The address is in neither link.
    expect(`${sent.html}${sent.text}`).not.toContain(WREN);
  });

  it("writes the footer in the recipient's language", async () => {
    await record(WREN, true, "website_form");
    await sendMarketingEmail(core, email(WREN, { language: "de" }));
    const sent = holder.sent[0] as Record<string, string>;
    expect(sent.text).toContain(
      "Du hast Produktneuigkeiten, Tipps und Angebote abonniert. Abmelden: https://",
    );
    expect(sent.html).toContain(">Abmelden</a>");
  });

  it("sends to a soft opt-in, and passes a signal through", async () => {
    await record(WREN, true, "founding_checkout");
    const signal = AbortSignal.timeout(1_000);
    await sendMarketingEmail(core, email(WREN, { signal }));
    expect(holder.sent).toHaveLength(1);
    expect(holder.sent[0]!.signal).toBe(signal);
  });

  it("refuses anyone never asked, who said no, or who withdrew", async () => {
    expect(await refused("stranger@example.test")).toBe("never_asked");
    // An account that exists but was never asked.
    expect(await refused(ben.email)).toBe("never_asked");
    await answer(ben, false);
    expect(await refused(ben.email)).toBe("declined");
    await answer(ada, true);
    await answer(ada, false);
    expect(await refused(ada.email)).toBe("withdrawn");
    expect(holder.sent).toHaveLength(0);
  });

  it("refuses a deleted account even if its yes was never withdrawn", async () => {
    await answer(ada, true);
    await db
      .update(schema.profiles)
      .set({ deletedAt: new Date() })
      .where(eq(schema.profiles.id, ada.id));
    expect(await refused(ada.email)).toBe("account_deleted");
    expect(holder.sent).toHaveLength(0);
  });

  it.each([
    ["the website's address isn't known", "WEB_ORIGIN", ""],
    ["the API's address isn't known", "CORE_API_ORIGIN", ""],
    ["the API's address isn't https", "CORE_API_ORIGIN", "http://api.test"],
  ])(
    "refuses a bad address, and won't send when %s",
    async (_name, variable, value) => {
      await record(WREN, true, "website_form");
      expect(await refused("not an email")).toBe("invalid_email");
      vi.stubEnv(variable, value);
      expect(await refused(WREN)).toBe("no_unsubscribe_link");
      expect(holder.sent).toHaveLength(0);
    },
  );
});

describe("deleting an account", () => {
  it("withdraws its yes and unsubscribes it in Resend", async () => {
    vi.stubEnv("SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc");
    await answer(ada, true);
    const res = await call("DELETE", "/account", ada);
    expect(res.status).toBe(200);
    expect(await rowOf(ada.email)).toMatchObject({
      status: "unsubscribed",
      surface: "account_deleted",
      syncNeededAt: null,
    });
    expect((await history(ada.email)).at(-1)).toMatchObject({
      action: "withdraw",
      surface: "account_deleted",
      userId: ada.id,
    });
    expect(holder.resend.at(-1)).toEqual([ada.email, false]);
    vi.unstubAllEnvs();
  });

  it("does nothing for an account that wasn't subscribed", async () => {
    expect(
      await core.transaction((tx) => withdrawForDeletedAccount(tx, ben.id)),
    ).toEqual([]);
    await answer(ben, false);
    expect(
      await core.transaction((tx) => withdrawForDeletedAccount(tx, ben.id)),
    ).toEqual([]);
    expect(await history(ben.email)).toHaveLength(1);
  });

  it("remembers the unsubscribe after the account is purged", async () => {
    await answer(ada, true);
    await core.transaction((tx) => withdrawForDeletedAccount(tx, ada.id));
    await db.delete(schema.profiles).where(eq(schema.profiles.id, ada.id));
    expect(await rowOf(ada.email)).toMatchObject({
      userId: null,
      status: "unsubscribed",
    });
    expect(await emailRefusal(core, ada.email)).toBe("withdrawn");
    expect(await history(ada.email)).toHaveLength(2);
  });
});

describe("GET /admin/marketing/email-list", () => {
  it("is for admins only", async () => {
    expect(
      (await call("GET", "/admin/marketing/email-list", null)).status,
    ).toBe(401);
    expect((await call("GET", "/admin/marketing/email-list", ada)).status).toBe(
      403,
    );
  });

  it("counts who can be emailed by surface and campaign, and who stopped", async () => {
    await record("a@example.test", true, "website_form", { campaign: "ig" });
    await record("b@example.test", true, "website_form", { campaign: "ig" });
    await record("c@example.test", true, "website_form");
    await record("d@example.test", true, "founding_checkout");
    await answer(ada, true, { surface: "app_sign_up" });
    await answer(ada, false);
    await answer(ben, false);
    holder.resend = [];
    await syncEmailList(core, { limit: 3 });

    const res = await call(
      "GET",
      "/admin/marketing/email-list",
      ada,
      undefined,
      true,
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      canEmail: 4,
      unsubscribed: 1,
      declined: 1,
      waitingForResend: 1,
      bySurface: [
        { surface: "website_form", campaign: "ig", count: 2 },
        { surface: "founding_checkout", campaign: null, count: 1 },
        { surface: "website_form", campaign: null, count: 1 },
      ],
    });
    expect(JSON.stringify(res.body)).not.toContain("@");
    expect(await emailListNumbers(core)).toEqual(res.body.data);
  });

  it("is all zeros on an empty list", async () => {
    expect(await emailListNumbers(core)).toEqual({
      canEmail: 0,
      unsubscribed: 0,
      declined: 0,
      waitingForResend: 0,
      bySurface: [],
    });
  });
});

describe("cleanEmail", () => {
  it("trims and lower-cases, and rejects what isn't an address", () => {
    expect(cleanEmail("  Ada@Example.TEST ")).toBe("ada@example.test");
    expect(cleanEmail("ada@example")).toBeNull();
    expect(cleanEmail("ada example@x.test")).toBeNull();
    expect(cleanEmail("")).toBeNull();
    expect(cleanEmail(`${"a".repeat(320)}@example.test`)).toBeNull();
  });
});

/** Makes every query on the list fail until the returned function is called. */
async function breakTheList() {
  await pg.exec(
    `alter table email_marketing_subscriptions rename to email_marketing_subscriptions_away`,
  );
  return () =>
    pg.exec(
      `alter table email_marketing_subscriptions_away rename to email_marketing_subscriptions`,
    );
}
const logged = () => JSON.stringify(vi.mocked(console.error).mock.calls);

describe("one push per address at a time", () => {
  it("a second push waits, so a stale state is never the last word in Resend", async () => {
    await record(WREN, true, "website_form");
    let second: PushOutcome | undefined;
    holder.duringPush = async () => {
      holder.duringPush = null;
      // They withdraw while the "subscribed" push is still on its way…
      await record(WREN, false, "unsubscribe_link");
      // …and that request's own push must not overtake it.
      second = await pushToResend(core, WREN);
    };
    expect(await pushToResend(core, WREN)).toBe("synced");
    expect(second).toBe("busy");
    expect(holder.resend).toEqual([[WREN, true]]);
    expect(await rowOf(WREN)).toMatchObject({
      status: "unsubscribed",
      syncLeaseUntil: null,
    });
    expect((await rowOf(WREN))?.syncNeededAt).not.toBeNull();

    expect(await syncEmailList(core)).toEqual({ synced: 1, failed: 0 });
    expect(holder.resend.at(-1)).toEqual([WREN, false]);
    expect((await rowOf(WREN))?.syncNeededAt).toBeNull();
  });

  it("two answers in the same instant still leave the second one queued", async () => {
    const at = new Date("2027-01-01T00:00:00.000Z");
    await core.transaction((tx) =>
      recordEmailAnswer(
        tx,
        { email: WREN, wants: true, surface: "website_form" },
        at,
      ),
    );
    holder.duringPush = async () => {
      holder.duringPush = null;
      await core.transaction((tx) =>
        recordEmailAnswer(
          tx,
          { email: WREN, wants: false, surface: "unsubscribe_link" },
          at,
        ),
      );
    };
    await pushToResend(core, WREN);
    expect((await rowOf(WREN))?.syncNeededAt).not.toBeNull();
  });

  it("a push that died is retried once its lease has run out", async () => {
    await record(WREN, true, "website_form");
    const started = Date.now();
    await db
      .update(subs)
      .set({ syncLeaseUntil: new Date(started + PUSH_LEASE_MS) })
      .where(eq(subs.email, WREN));
    expect(await pushToResend(core, WREN)).toBe("busy");
    expect(await syncEmailList(core)).toEqual({ synced: 0, failed: 0 });
    expect(holder.resend).toHaveLength(0);

    const later = () => started + PUSH_LEASE_MS + 1;
    expect(await syncEmailList(core, { clock: later })).toEqual({
      synced: 1,
      failed: 0,
    });
    expect(await rowOf(WREN)).toMatchObject({
      syncNeededAt: null,
      syncLeaseUntil: null,
    });
  });

  it("gives the lease back when Resend fails or isn't configured", async () => {
    await record(WREN, true, "website_form");
    holder.resendFails = new Error("down");
    expect(await pushToResend(core, WREN)).toBe("failed");
    expect((await rowOf(WREN))?.syncLeaseUntil).toBeNull();
    holder.resendFails = new ResendNotConfiguredError();
    expect(await pushToResend(core, WREN)).toBe("not_configured");
    expect((await rowOf(WREN))?.syncLeaseUntil).toBeNull();
  });

  it("a request that was cut off keeps its lease, because it may still land", async () => {
    await record(WREN, true, "website_form");
    const started = Date.now();
    holder.resendFails = new DOMException("timed out", "TimeoutError");
    expect(await pushToResend(core, WREN, undefined, () => started)).toBe(
      "failed",
    );
    holder.resendFails = null;
    expect((await rowOf(WREN))?.syncAttempts).toBe(1);
    expect((await rowOf(WREN))?.syncLeaseUntil).not.toBeNull();
    // They unsubscribe: nothing newer is sent until the old request is dead.
    await record(WREN, false, "unsubscribe_link");
    expect(await pushToResend(core, WREN, undefined, () => started)).toBe(
      "busy",
    );
    expect(holder.resend).toHaveLength(0);
    expect(
      await pushToResend(
        core,
        WREN,
        undefined,
        () => started + PUSH_LEASE_MS + 1,
      ),
    ).toBe("synced");
    expect(holder.resend).toEqual([[WREN, false]]);
  });

  it("a cut-off request keeps its lease even when the database then fails too", async () => {
    await record(WREN, true, "website_form");
    let mend: () => Promise<unknown> = async () => {};
    holder.duringPush = async () => {
      holder.duringPush = null;
      mend = await breakTheList();
      throw new DOMException("timed out", "TimeoutError");
    };
    const racing = pushToResend(core, WREN);
    // The list comes back just after the failure update has failed.
    expect(await racing).toBe("failed");
    await mend();
    expect((await rowOf(WREN))?.syncLeaseUntil).not.toBeNull();
  });

  it("an account that moved to a new address can't start a subscription on the old one", async () => {
    // A no at the first address, never confirmed.
    confirmed.delete(ada.id);
    expect((await answer(ada, false)).status).toBe(200);
    // The account's address changes, and the new one is confirmed.
    const moved = { id: ada.id, email: "ada.new@example.test" };
    confirmed.add(ada.id);
    holder.resend = [];
    const yes = await answer(moved, true);
    expect(yes.status).toBe(409);
    expect(yes.body.code).toBe("email_not_confirmed");
    expect((await rowOf(ada.email))?.status).toBe("declined");
    expect(await rowOf(moved.email)).toBeUndefined();
    expect(holder.resend).toHaveLength(0);
    // It can still say no, and still turn off a yes it already gave.
    expect((await answer(moved, false)).status).toBe(200);
  });

  it("a repeat yes from a moved account records nothing on the old address", async () => {
    await answer(ada, true);
    const moved = { id: ada.id, email: "ada.new@example.test" };
    holder.resend = [];
    const yes = await answer(moved, true);
    expect(yes.status).toBe(200);
    expect(yes.body.data).toMatchObject({ status: "on" });
    expect(await history(ada.email)).toHaveLength(1);
    expect(await rowOf(moved.email)).toBeUndefined();
    expect(holder.resend).toHaveLength(0);
  });

  it("a push that outlived its lease doesn't free the next push's lease", async () => {
    await record(WREN, true, "website_form");
    const started = Date.now();
    const next = new Date(started + 2 * PUSH_LEASE_MS);
    holder.duringPush = async () => {
      holder.duringPush = null;
      // Our lease ran out and another push took its own.
      await db
        .update(subs)
        .set({ syncLeaseUntil: next })
        .where(eq(subs.email, WREN));
    };
    await pushToResend(core, WREN, undefined, () => started);
    expect((await rowOf(WREN))?.syncLeaseUntil).toEqual(next);
  });

  it("never throws: a database failure is a failed push, kept queued, with no address logged", async () => {
    await record(WREN, true, "website_form");
    // Before the lease: nothing can be read.
    let mend = await breakTheList();
    expect(await pushToResend(core, WREN)).toBe("failed");
    await mend();
    expect(holder.resend).toHaveLength(0);

    // After Resend took the change: the mark can't be cleared.
    holder.duringPush = async () => {
      holder.duringPush = null;
      mend = await breakTheList();
    };
    expect(await pushToResend(core, WREN)).toBe("failed");
    await mend();
    expect((await rowOf(WREN))?.syncNeededAt).not.toBeNull();
    expect(logged()).not.toContain(WREN);

    // The saved answer still answers 200 when its push can't even start.
    holder.duringPush = null;
    await answer(ada, true);
    expect((await rowOf(ada.email))?.status).toBe("subscribed");
  });
});

describe("deleted accounts, however the address got on the list", () => {
  const softDelete = (id: string) =>
    db
      .update(schema.profiles)
      .set({ deletedAt: new Date(), purgeAfter: new Date() })
      .where(eq(schema.profiles.id, id));

  it("a website sign-up no app ever linked is withdrawn when its account is deleted", async () => {
    vi.stubEnv("SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc");
    await record(ada.email, true, "website_form");
    expect((await rowOf(ada.email))?.userId).toBeNull();
    expect((await call("DELETE", "/account", ada)).status).toBe(200);
    expect(await rowOf(ada.email)).toMatchObject({
      status: "unsubscribed",
      surface: "account_deleted",
    });
    expect(holder.resend.at(-1)).toEqual([ada.email, false]);
    vi.unstubAllEnvs();
  });

  it("the send check refuses an unlinked address whose account is deleted, whatever its letter case", async () => {
    await record(ada.email, true, "website_form");
    await db
      .update(schema.profiles)
      .set({ email: " Ada@Example.TEST ", deletedAt: new Date() })
      .where(eq(schema.profiles.id, ada.id));
    expect(await emailRefusal(core, ada.email)).toBe("account_deleted");
    // Another person's live account changes nothing for Wren.
    await record(WREN, true, "website_form");
    expect(await emailRefusal(core, WREN)).toBeNull();
  });

  it("an account that puts someone else's address on its profile and deletes itself changes nothing of theirs", async () => {
    await answer(ada, true);
    // `profiles.email` is the account's to edit: it proves nothing.
    await db
      .update(schema.profiles)
      .set({ email: "ADA@example.test" })
      .where(eq(schema.profiles.id, ben.id));
    await softDelete(ben.id);
    expect(
      await core.transaction((tx) => withdrawForDeletedAccount(tx, ben.id)),
    ).toEqual([]);
    expect(await rowOf(ada.email)).toMatchObject({
      status: "subscribed",
      userId: ada.id,
    });
    expect(await history(ada.email)).toHaveLength(1);
    expect(await emailRefusal(core, ada.email)).toBeNull();
  });

  it("the scheduler's sweep carries on past a row that fails, and leaves a restored account alone", async () => {
    await answer(ada, true);
    await answer(ben, true);
    await softDelete(ada.id);
    await softDelete(ben.id);
    const real = core.transaction.bind(core);
    let calls = 0;
    const flaky = Object.create(core) as typeof core;
    flaky.transaction = ((work: never) => {
      calls += 1;
      if (calls === 1)
        throw new Error(`Failed query … params: ${ada.email},${ben.email}`);
      return real(work);
    }) as typeof core.transaction;
    expect(await withdrawDeletedAccounts(flaky)).toEqual({
      withdrawn: 1,
      failed: 1,
    });
    expect(logged()).not.toContain(ada.email);
    expect(logged()).not.toContain(ben.email);
    const left = [await rowOf(ada.email), await rowOf(ben.email)].filter(
      (r) => r?.status === "subscribed",
    );
    expect(left).toHaveLength(1);

    // The one left is restored between the sweep's list and its transaction.
    const restoring = Object.create(core) as typeof core;
    restoring.transaction = (async (work: never) => {
      await db
        .update(schema.profiles)
        .set({ deletedAt: null, purgeAfter: null })
        .where(eq(schema.profiles.id, left[0]!.userId!));
      return real(work);
    }) as typeof core.transaction;
    expect(await withdrawDeletedAccounts(restoring)).toEqual({
      withdrawn: 0,
      failed: 0,
    });
    expect((await rowOf(left[0]!.email))?.status).toBe("subscribed");
  });

  it("the scheduler withdraws a deleted account the deletion missed", async () => {
    await answer(ada, true);
    await answer(ben, true);
    holder.resend = [];
    // Deleted without the withdrawal (it failed, or a yes slipped in beside it).
    await softDelete(ada.id);
    expect(
      await emailListSyncJob.run({ now: new Date(), dispatcher: {} as never }),
    ).toEqual({ synced: 1, failed: 0, withdrawn: 1 });
    expect(await rowOf(ada.email)).toMatchObject({
      status: "unsubscribed",
      surface: "account_deleted",
      syncNeededAt: null,
    });
    expect(holder.resend).toEqual([[ada.email, false]]);
    expect((await rowOf(ben.email))?.status).toBe("subscribed");
    // Nothing left to do the second time.
    expect(
      await emailListSyncJob.run({ now: new Date(), dispatcher: {} as never }),
    ).toEqual({ synced: 0, failed: 0, withdrawn: 0 });
  });

  it("deleting the account still succeeds when the withdrawal can't be made, and the purge makes it", async () => {
    vi.stubEnv("SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc");
    await answer(ada, true);
    const mend = await breakTheList();
    const res = await call("DELETE", "/account", ada);
    await mend();
    vi.unstubAllEnvs();
    expect(res.status).toBe(200);
    expect(logged()).not.toContain(ada.email);
    // Still subscribed in the record, and already refused.
    expect((await rowOf(ada.email))?.status).toBe("subscribed");
    expect(await emailRefusal(core, ada.email)).toBe("account_deleted");

    // The purge withdraws before the profile goes.
    await core.transaction((tx) => withdrawForDeletedAccount(tx, ada.id));
    await db.delete(schema.profiles).where(eq(schema.profiles.id, ada.id));
    expect(await rowOf(ada.email)).toMatchObject({
      userId: null,
      status: "unsubscribed",
    });
    expect(await emailRefusal(core, ada.email)).toBe("withdrawn");
    expect(await syncEmailList(core)).toEqual({ synced: 1, failed: 0 });
    expect(holder.resend.at(-1)).toEqual([ada.email, false]);
  });

  it("the purge leaves a restored account's subscription alone", async () => {
    await answer(ben, true);
    expect(await new AccountRepository().purgeUserData(ben.id)).toBe(false);
    expect((await rowOf(ben.email))?.status).toBe("subscribed");
    expect(await history(ben.email)).toHaveLength(1);
  });

  it("an account scheduled for deletion can't say yes, and can still say no", async () => {
    await answer(ada, true);
    await softDelete(ada.id);
    await core.transaction((tx) => withdrawForDeletedAccount(tx, ada.id));
    holder.resend = [];
    const yes = await answer(ada, true);
    expect(yes.status).toBe(409);
    expect(yes.body.code).toBe("account_deleted");
    expect((await rowOf(ada.email))?.status).toBe("unsubscribed");
    expect(holder.resend).toHaveLength(0);
    expect((await answer(ada, false)).status).toBe(200);
  });
});

describe("an account that hasn't confirmed its address", () => {
  it("can't subscribe that address, and can say no", async () => {
    confirmed.delete(ada.id);
    const yes = await answer(ada, true);
    expect(yes.status).toBe(409);
    expect(yes.body.code).toBe("email_not_confirmed");
    expect(await rowOf(ada.email)).toBeUndefined();
    expect(await db.select().from(events)).toHaveLength(0);
    expect(holder.resend).toHaveLength(0);

    expect((await answer(ada, false)).status).toBe(200);
    expect(await rowOf(ada.email)).toMatchObject({
      status: "declined",
      userId: ada.id,
    });
    // Having said no gives it a row of its own, and proves nothing.
    const again = await answer(ada, true);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("email_not_confirmed");
    expect((await rowOf(ada.email))?.status).toBe("declined");
    expect(holder.resend.some(([, subscribed]) => subscribed)).toBe(false);
    expect(await emailRefusal(core, ada.email)).toBe("declined");

    confirmed.add(ada.id);
    expect((await answer(ada, true)).status).toBe(200);
    // Once subscribed, a repeat yes asks Supabase nothing.
    identityDown = true;
    expect((await answer(ada, true)).status).toBe(200);
  });

  it("is refused while Supabase can't be asked", async () => {
    identityDown = true;
    expect((await answer(ada, true)).status).toBe(409);
    expect(await rowOf(ada.email)).toBeUndefined();
  });
});

describe("database errors never carry the address out", () => {
  const leaky = Object.assign(
    new Error(`Failed query: select … params: ${ada.email}`),
    { cause: { code: "57014" } },
  );

  it("keeps only the kind of failure", async () => {
    const scrubbed = await withoutAddressInErrors(async () => {
      throw leaky;
    }).catch((e) => e);
    expect(scrubbed).toBeInstanceOf(EmailUpdatesStoreError);
    expect(scrubbed.message).toBe("Email updates: database error (57014)");
    expect(scrubbed.cause).toBeUndefined();
    expect(
      (
        await withoutAddressInErrors(async () => {
          throw new TypeError(`bad ${ada.email}`);
        }).catch((e) => e)
      ).message,
    ).toBe("Email updates: database error (TypeError)");
    expect(
      (
        await withoutAddressInErrors(async () => {
          throw Object.assign(new Error("x"), { cause: { code: "nope" } });
        }).catch((e) => e)
      ).message,
    ).toBe("Email updates: database error (Error)");
    expect(
      (
        await withoutAddressInErrors(async () => {
          // eslint-disable-next-line @typescript-eslint/only-throw-error
          throw ada.email;
        }).catch((e) => e)
      ).message,
    ).toBe("Email updates: database error (unknown)");
    expect(await withoutAddressInErrors(async () => 7)).toBe(7);
  });

  it("lets our own errors through", async () => {
    const mine = new MarketingEmailRefusedError("declined");
    await expect(
      withoutAddressInErrors(
        async () => {
          throw mine;
        },
        (e) => e instanceof MarketingEmailRefusedError,
      ),
    ).rejects.toBe(mine);
  });

  it.each(["GET", "PUT"] as const)(
    "%s /me/email-updates fails without the address in the error",
    async (method) => {
      const real = holder.db;
      const failing = () => {
        throw leaky;
      };
      holder.db = { select: failing, update: failing, transaction: failing };
      let seen: unknown;
      const failingApp = new Elysia()
        .onError(({ error }) => {
          seen = error;
          return new Response("failed", { status: 500 });
        })
        .use(
          emailUpdatesRoutesWith(async () => ({
            id: ada.id,
            email: ada.email,
            emailConfirmedAt: "2026-12-01T00:00:00Z",
          })),
        );
      const res = await failingApp.handle(
        new Request("http://localhost/me/email-updates", {
          method,
          headers: {
            authorization: `Bearer ${ada.id}|${ada.email}`,
            "content-type": "application/json",
          },
          ...(method === "PUT"
            ? {
                body: JSON.stringify({
                  wants: true,
                  surface: "app_settings",
                  wording: wordingFor("app_settings"),
                }),
              }
            : {}),
        }),
      );
      holder.db = real;
      expect(res.status).toBe(500);
      expect(seen).toBeInstanceOf(EmailUpdatesStoreError);
      expect(String((seen as Error).stack)).not.toContain(ada.email);
      expect(logged()).not.toContain(ada.email);
    },
  );

  it("the retry job and the send check do the same", async () => {
    const mend = await breakTheList();
    const job = await emailListSyncJob
      .run({ now: new Date(), dispatcher: {} as never })
      .catch((e) => e);
    const send = await sendMarketingEmail(core, {
      to: WREN,
      subject: "s",
      text: "t",
      bodyHtml: "<p>t</p>",
    }).catch((e) => e);
    await mend();
    expect(job).toBeInstanceOf(EmailUpdatesStoreError);
    expect(send).toBeInstanceOf(EmailUpdatesStoreError);
    expect(`${job.message} ${send.message}`).not.toContain(WREN);
    expect(holder.sent).toHaveLength(0);
  });
});
