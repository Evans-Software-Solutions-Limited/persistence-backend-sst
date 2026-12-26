import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { eq, is, SQL } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as schema from "@persistence/db/schema";

/**
 * PER-153 — Stream push devices through the server, against the REAL
 * migrations on PGlite through the real HTTP handlers. Only the edges are
 * stubbed: the JWT (bearer token = user id) and Stream itself, an in-memory
 * fake behind the real `StreamChatClient` (./fakeStream.ts) that keeps a
 * token on every user it was added for, so only the server's own bookkeeping
 * can move it.
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => holder.db,
  createDb: () => holder.db,
}));
vi.mock("@persistence/db", async (original) => ({
  ...(await original<object>()),
  getDb: () => holder.db,
}));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));

import Elysia from "elysia";
import { coreErrorHandler } from "../../../shared/errorHandler";
import { resetRateLimits } from "../../leads/rateLimit";
import { CHAT_DEVICE_RELEASE_LIMIT_PER_IP, chatRoutes } from "../chatHandlers";
import { channelIdFor, setStreamClientForTests } from "../chatChannels";
import {
  parseDeviceInput,
  parseToken,
  pushProviderNameForStage,
  safeErrorSummary,
} from "../chatDevices";
import { StreamApiError, StreamChatClient } from "../streamClient";
import { resetPushTemplatesForTests } from "../chatPushTemplates";
import {
  ACCOUNT_DELETION_STEPS,
  buildStatement,
} from "../../account/accountDeletionPlan";
import { FakeStream, TEST_STREAM_KEY, TEST_STREAM_SECRET } from "./fakeStream";

const MIGRATIONS = "../../../../../../supabase/migrations/";
const ROLLBACKS = "../../../../../../supabase/rollbacks/";
const read = (dir: string, file: string) =>
  readFile(new URL(`${dir}${file}`, import.meta.url), "utf8");
const CHANNELS_MIGRATION = "20261125162525_chat_channels.sql";
const REPLIED_MIGRATION = "20261205143000_chat_channels_coach_replied_at.sql";
const MIGRATION = "20261129224153_chat_push_devices.sql";

const dialect = new PgDialect();

function ddl(table: PgTable): string {
  const cfg = getTableConfig(table);
  const columns = cfg.columns.map((c) => {
    let type = c.getSQLType();
    if (c.enumValues?.length) type = "text";
    let def = "";
    if (c.default !== undefined) {
      def =
        " default " +
        (is(c.default, SQL)
          ? dialect.sqlToQuery(c.default).sql
          : typeof c.default === "string"
            ? `'${c.default.replaceAll("'", "''")}'`
            : Array.isArray(c.default) && type.endsWith("[]")
              ? "'{}'"
              : typeof c.default === "object"
                ? `'${JSON.stringify(c.default)}'`
                : String(c.default as number | boolean | bigint));
    }
    return `"${c.name}" ${type}${c.notNull ? " not null" : ""}${c.primary ? " primary key" : ""}${def}`;
  });
  return `create table "${cfg.name}" (${columns.join(",")});`;
}

async function baseDatabase(): Promise<PGlite> {
  const pg = await PGlite.create();
  await pg.exec(
    "create role anon; create role authenticated; create schema auth; create function auth.uid() returns uuid language sql as 'select null::uuid';",
  );
  await pg.exec(ddl(schema.profiles));
  await pg.exec(ddl(schema.ptClientRelationships));
  await pg.exec(await read(MIGRATIONS, CHANNELS_MIGRATION));
  // PER-222: chat_channels.coach_replied_at (every channel read selects it).
  await pg.exec(await read(MIGRATIONS, REPLIED_MIGRATION));
  return pg;
}

const ATHLETE_A = randomUUID(); // coached by C
const ATHLETE_B = randomUUID(); // coached by C, signs in on A's phone
const COACH_C = randomUUID();
const STRANGER = randomUUID(); // no coaching at all

const PHONE = "apns-token-of-the-shared-phone";
const OTHER_PHONE = "apns-token-of-b-own-phone";

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;
const stream = new FakeStream();

const app = new Elysia().use(coreErrorHandler).use(chatRoutes);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function http(
  path: string,
  actor: string | null,
  body?: unknown,
  ip = "203.0.113.7",
): Promise<{ status: number; json: Json }> {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method: "POST",
      headers: {
        ...(actor ? { authorization: `Bearer ${actor}` } : {}),
        "x-persistence-source-ip": ip,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

const register = (actor: string, token = PHONE) =>
  http("/chat/devices", actor, { token, provider: "apn" });
const remove = (actor: string, token = PHONE) =>
  http("/chat/devices/remove", actor, { token });
const release = (token: unknown = PHONE, ip?: string) =>
  http("/chat/devices/release", null, { token }, ip);

/** Who Stream pushes this token to. */
const streamHolders = (token = PHONE) =>
  [...stream.devices.entries()]
    .filter(([, tokens]) => tokens.has(token))
    .map(([userId]) => userId)
    .sort();

const rows = () => db.select().from(schema.chatPushDevices);

beforeAll(async () => {
  pg = await baseDatabase();
  await pg.exec(await read(MIGRATIONS, MIGRATION));
  db = drizzle(pg, { schema });
  holder.db = db;
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  stream.reset();
  resetRateLimits();
  resetPushTemplatesForTests();
  setStreamClientForTests(
    new StreamChatClient(
      { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
      stream.fetch,
    ),
  );
  await pg.exec(
    "truncate chat_push_devices, chat_channels, pt_client_relationships, profiles cascade",
  );
  await db.insert(schema.profiles).values([
    { id: ATHLETE_A, fullName: "Lena", role: "user" },
    { id: ATHLETE_B, fullName: "Chris", role: "user" },
    { id: COACH_C, fullName: "Ellie", role: "personal_trainer" },
    { id: STRANGER, fullName: "Sam", role: "user" },
  ]);
  const rels = await db
    .insert(schema.ptClientRelationships)
    .values([
      { trainerId: COACH_C, clientId: ATHLETE_A, status: "active" },
      { trainerId: COACH_C, clientId: ATHLETE_B, status: "active" },
    ])
    .returning();
  await db.insert(schema.chatChannels).values(
    rels.map((r) => ({
      relationshipId: r.id,
      streamChannelId: channelIdFor(r.id),
      trainerId: r.trainerId,
      clientId: r.clientId,
      state: "active" as const,
    })),
  );
  // Connecting (`POST /chat/token`) upserts the Stream user first.
  for (const id of [ATHLETE_A, ATHLETE_B, COACH_C, STRANGER]) {
    stream.users.set(id, { id });
  }
});

afterEach(() => {
  setStreamClientForTests(undefined);
  vi.restoreAllMocks();
});

describe("POST /chat/devices: register through the server", () => {
  it("adds the device in Stream for the caller and records who holds it", async () => {
    const res = await register(ATHLETE_A);
    expect(res).toEqual({ status: 200, json: { data: { registered: true } } });
    expect(streamHolders()).toEqual([ATHLETE_A]);
    expect(stream.devices.get(ATHLETE_A)?.get(PHONE)).toBe("apn");
    expect(await rows()).toMatchObject([
      { token: PHONE, userId: ATHLETE_A, provider: "apn" },
    ]);
    // Registering again is idempotent.
    expect((await register(ATHLETE_A)).status).toBe(200);
    expect(await rows()).toHaveLength(1);
  });

  it("passes the phone's push configuration name to Stream", async () => {
    const res = await http("/chat/devices", ATHLETE_A, {
      token: PHONE,
      provider: "apn",
      pushProviderName: "ios-development",
    });
    expect(res.status).toBe(200);
    const add = stream.calls.find(
      (c) => c.method === "POST" && c.path === "/devices",
    );
    expect(add?.body).toMatchObject({ push_provider_name: "ios-development" });
    // Without a name (older phones), none is sent.
    await register(ATHLETE_B);
    const adds = stream.calls.filter(
      (c) => c.method === "POST" && c.path === "/devices",
    );
    expect(adds.at(-1)?.body).not.toHaveProperty("push_provider_name");
  });

  it("registers without a name when this stage's Stream app lacks that config", async () => {
    // A build that defaulted to production, talking to a non-production stage.
    const res = await http("/chat/devices", ATHLETE_A, {
      token: PHONE,
      provider: "apn",
      pushProviderName: "ios-production",
    });
    expect(res.status).toBe(200);
    expect(streamHolders()).toEqual([ATHLETE_A]);
    const add = stream.calls.find(
      (c) => c.method === "POST" && c.path === "/devices",
    );
    expect(add?.body).not.toHaveProperty("push_provider_name");
  });

  it.each(["production", "staging", undefined])(
    "asks Stream for the same whatever the stage says (%s)",
    async (stage) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("SST_STAGE", stage);
      // The Prod app has none of the Dev app's names.
      if (stage === "production") stream.failOn(/^POST \/push_templates$/, 4);
      const res = await http("/chat/devices", ATHLETE_A, {
        token: PHONE,
        provider: "apn",
        pushProviderName: "ios-production",
      });
      expect(res.status).toBe(200);
      const bodies = (path: string) =>
        stream.calls.filter((c) => c.path === path).map((c) => c.body);
      expect(bodies("/devices")).toEqual([
        { id: PHONE, push_provider: "apn", user_id: ATHLETE_A },
      ]);
      expect(
        bodies("/push_templates").map((b) => b.push_provider_name),
      ).toEqual([
        "ios-staging",
        "ios-development",
        "android-staging",
        "android-development",
        undefined,
        undefined,
      ]);
      expect(warn).toHaveBeenCalledTimes(stage === "production" ? 4 : 0);
      vi.unstubAllEnvs();
    },
  );

  it("refuses a push configuration name for the other platform (422)", async () => {
    const res = await http("/chat/devices", ATHLETE_A, {
      token: PHONE,
      provider: "apn",
      pushProviderName: "android-production",
    });
    expect(res.status).toBe(422);
    expect(streamHolders()).toEqual([]);
  });

  it("another user signing in on the same phone takes the token off the first", async () => {
    await register(ATHLETE_A);
    await register(ATHLETE_B);
    expect(streamHolders()).toEqual([ATHLETE_B]);
    expect(await rows()).toMatchObject([{ token: PHONE, userId: ATHLETE_B }]);
    // The removal happened before the add.
    const deviceCalls = stream.calls
      .filter((c) => c.path === "/devices")
      .map((c) => c.method);
    expect(deviceCalls).toEqual(["POST", "DELETE", "POST"]);
  });

  it("a Stream failure while moving the token adds nothing (the phone retries)", async () => {
    await register(ATHLETE_A);
    stream.failOn(/^DELETE \/devices$/, 1);
    const res = await register(ATHLETE_B);
    expect(res.status).toBe(502);
    expect(res.json.code).toBe("chat_unavailable");
    expect(streamHolders()).toEqual([ATHLETE_A]);
    expect(await rows()).toMatchObject([{ userId: ATHLETE_A }]);
    expect((await register(ATHLETE_B)).status).toBe(200);
    expect(streamHolders()).toEqual([ATHLETE_B]);
  });

  it("the holder row is written before Stream: a failed write adds no Stream device", async () => {
    vi.spyOn(db, "insert").mockImplementationOnce(() => {
      throw new Error("pool exhausted");
    });
    const res = await register(ATHLETE_A);
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(streamHolders()).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it("a failed Stream add still leaves a row release can act on", async () => {
    // Stream applied the add but the answer was lost (a timeout): the phone
    // gets an error, yet Stream pushes this token to A.
    stream.devices.set(ATHLETE_A, new Map([[PHONE, "apn"]]));
    stream.failOn(/^POST \/devices$/, 1);
    expect((await register(ATHLETE_A)).status).toBe(502);
    expect(await rows()).toMatchObject([{ token: PHONE, userId: ATHLETE_A }]);
    // A signs out: release finds the holder and takes it off them.
    expect((await release()).status).toBe(200);
    expect(streamHolders()).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it("a coach never registers a device", async () => {
    const res = await register(COACH_C);
    expect(res.status).toBe(403);
    expect(res.json.code).toBe("chat_push_coach");
    expect(streamHolders()).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it("someone with no coaching conversation can't register", async () => {
    const res = await register(STRANGER);
    expect(res.status).toBe(403);
    expect(res.json.code).toBe("chat_not_available");
    expect(await rows()).toEqual([]);
  });

  it("needs a signed-in user and a valid body", async () => {
    expect((await http("/chat/devices", null, { token: PHONE })).status).toBe(
      401,
    );
    for (const body of [
      {},
      { token: PHONE },
      { token: PHONE, provider: "expo" },
      { token: "", provider: "apn" },
      { token: "x".repeat(513), provider: "apn" },
      { token: 42, provider: "apn" },
    ]) {
      const res = await http("/chat/devices", ATHLETE_A, body);
      expect(res.status).toBe(422);
      expect(res.json.code).toBe("invalid_device");
    }
    expect(await rows()).toEqual([]);
  });

  it("answers 503 when chat isn't configured", async () => {
    setStreamClientForTests(null);
    expect((await register(ATHLETE_A)).status).toBe(503);
    expect((await remove(ATHLETE_A)).status).toBe(503);
    expect((await release()).status).toBe(503);
  });
});

describe("POST /chat/devices: message push templates (previews)", () => {
  it("sets our message.new template on this stage's configurations, once per container", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await register(ATHLETE_A)).status).toBe(200);
    // A non-production stage: the Dev Stream app's four configurations,
    // plus each type's default one (phones that register with no name).
    expect([...stream.pushTemplates.keys()].sort()).toEqual([
      "apn/ios-development/message.new",
      "apn/ios-staging/message.new",
      "apn/undefined/message.new",
      "firebase/android-development/message.new",
      "firebase/android-staging/message.new",
      "firebase/undefined/message.new",
    ]);
    const android = JSON.parse(
      stream.pushTemplates.get("firebase/android-staging/message.new")!,
    );
    expect(android.notification.body).toContain("message.text");
    expect(android.data.channel_id).toBe("{{ channel.id }}");
    const calls = stream.calls.length;
    await register(ATHLETE_B);
    expect(
      stream.calls
        .slice(calls)
        .some((c) => c.path === "/push_templates" || c.path === "/app"),
    ).toBe(false);
  });

  it("a Stream failure never fails the registration, and is retried next time", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stream.failOn(/^POST \/push_templates$/, 1);
    expect(await register(ATHLETE_A)).toEqual({
      status: 200,
      json: { data: { registered: true } },
    });
    expect(streamHolders()).toEqual([ATHLETE_A]);
    expect(stream.pushTemplates.size).toBe(5);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("[chat] push template for ios-staging not set"),
    );
    await register(ATHLETE_B);
    expect(stream.pushTemplates.size).toBe(6);

    // The app's push settings unreadable: still registered, tried again.
    resetPushTemplatesForTests();
    stream.pushTemplates.clear();
    stream.failOn(/^GET \/app$/, 1);
    expect((await register(ATHLETE_A)).status).toBe(200);
    expect(stream.pushTemplates.size).toBe(0);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("[chat] push templates not set"),
    );
    await register(ATHLETE_A);
    expect(stream.pushTemplates.size).toBe(6);
  });

  it("on push v2 sets nothing and says the templates need the dashboard", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stream.pushVersion = "v2";
    expect((await register(ATHLETE_A)).status).toBe(200);
    expect(stream.pushTemplates.size).toBe(0);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Stream push is v2"),
    );
  });
});

describe("POST /chat/devices/remove: online sign-out or now a coach", () => {
  it("removes the caller's own device in Stream and here", async () => {
    await register(ATHLETE_A);
    const res = await remove(ATHLETE_A);
    expect(res).toEqual({ status: 200, json: { data: { removed: true } } });
    expect(streamHolders()).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it("user isolation: one user can't remove another user's device", async () => {
    await register(ATHLETE_A);
    const res = await remove(ATHLETE_B);
    expect(res.status).toBe(404);
    expect(res.json.code).toBe("device_not_found");
    expect(streamHolders()).toEqual([ATHLETE_A]);
    expect(await rows()).toMatchObject([{ userId: ATHLETE_A }]);
  });

  it("a token nobody holds here is removed from the caller only (harmless)", async () => {
    // A device added from the phone itself before PER-153 (staging builds).
    stream.devices.set(ATHLETE_A, new Map([[OTHER_PHONE, "apn"]]));
    stream.devices.set(ATHLETE_B, new Map([[OTHER_PHONE, "apn"]]));
    expect((await remove(ATHLETE_A, OTHER_PHONE)).status).toBe(200);
    expect(streamHolders(OTHER_PHONE)).toEqual([ATHLETE_B]);
    expect((await remove(STRANGER, "never-seen")).status).toBe(200);
  });

  it("needs a signed-in user and a token", async () => {
    expect((await http("/chat/devices/remove", null, {})).status).toBe(401);
    expect((await http("/chat/devices/remove", ATHLETE_A, {})).status).toBe(
      422,
    );
  });

  it("a Stream failure is a 502 and keeps the record", async () => {
    await register(ATHLETE_A);
    stream.failOn(/^DELETE \/devices$/, 1);
    expect((await remove(ATHLETE_A)).status).toBe(502);
    expect(await rows()).toHaveLength(1);
  });
});

describe("POST /chat/devices/release: offline sign-out, back online", () => {
  it("releases the token from whoever holds it, with nobody signed in", async () => {
    await register(ATHLETE_A);
    const res = await release();
    expect(res).toEqual({ status: 200, json: { data: { released: true } } });
    expect(streamHolders()).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it("then another user signing in registers cleanly", async () => {
    await register(ATHLETE_A);
    await release();
    await register(ATHLETE_B);
    expect(streamHolders()).toEqual([ATHLETE_B]);
  });

  it("after another user already moved it, release takes it off them too (nobody is signed in on that phone)", async () => {
    await register(ATHLETE_A);
    await register(ATHLETE_B);
    await release();
    expect(streamHolders()).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it("an unknown token is harmless and answers the same", async () => {
    await register(ATHLETE_A);
    const res = await release("not-a-registered-token");
    expect(res).toEqual({ status: 200, json: { data: { released: true } } });
    expect(streamHolders()).toEqual([ATHLETE_A]);
    expect(await rows()).toHaveLength(1);
    // Releasing twice is harmless too.
    await release();
    expect((await release()).status).toBe(200);
  });

  it("a holder Stream no longer has (an erased user) still clears the record", async () => {
    await register(ATHLETE_A);
    stream.devices.clear();
    expect((await release()).status).toBe(200);
    expect(await rows()).toEqual([]);
  });

  it("a Stream failure is a 502 and keeps the record for the next try", async () => {
    await register(ATHLETE_A);
    stream.failOn(/^DELETE \/devices$/, 1);
    expect((await release()).status).toBe(502);
    expect(await rows()).toHaveLength(1);
    expect((await release()).status).toBe(200);
    expect(await rows()).toEqual([]);
  });

  it("rejects a missing or oversized token", async () => {
    expect((await release(null)).status).toBe(422);
    expect((await release("x".repeat(513))).status).toBe(422);
    expect((await http("/chat/devices/release", null)).status).toBe(422);
  });

  it("is rate-limited per caller IP", async () => {
    for (let i = 0; i < CHAT_DEVICE_RELEASE_LIMIT_PER_IP; i++) {
      expect((await release(`t-${i}`, "198.51.100.1")).status).toBe(200);
    }
    const limited = await release(PHONE, "198.51.100.1");
    expect(limited.status).toBe(429);
    expect(limited.json.code).toBe("rate_limited");
    expect((await release(PHONE, "198.51.100.2")).status).toBe(200);
  });

  it("never logs a token", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await register(ATHLETE_A);
    stream.failOn(/devices/, 3);
    await release();
    await remove(ATHLETE_A);
    await register(ATHLETE_B);
    expect(errors).toHaveBeenCalled();
    for (const call of errors.mock.calls) {
      expect(JSON.stringify(call)).not.toContain(PHONE);
    }
  });
});

describe("account purge", () => {
  it("an erased account's rows (and raw tokens) go with its profile", async () => {
    await register(ATHLETE_A);
    await register(ATHLETE_B, OTHER_PHONE);
    // The purge's final step hard-deletes the profile row.
    const last = ACCOUNT_DELETION_STEPS.at(-1)!;
    expect(last).toEqual({ kind: "delete", table: "profiles", column: "id" });
    await db.execute(buildStatement(last, ATHLETE_A));
    expect(await rows()).toMatchObject([
      { token: OTHER_PHONE, userId: ATHLETE_B },
    ]);
  });
});

describe("chatDevices helpers", () => {
  it("parses tokens and device bodies strictly", () => {
    expect(parseToken("  abc ")).toBe("abc");
    expect(parseToken(null)).toBeNull();
    expect(parseDeviceInput(null)).toBeNull();
    expect(parseDeviceInput("x")).toBeNull();
    expect(parseDeviceInput({ token: "t", provider: "firebase" })).toEqual({
      token: "t",
      provider: "firebase",
    });
  });

  it("keeps only names this stage's Stream app has", () => {
    expect(pushProviderNameForStage("ios-production", "production")).toBe(
      "ios-production",
    );
    expect(pushProviderNameForStage("ios-staging", "production")).toBe(
      undefined,
    );
    expect(pushProviderNameForStage("android-staging", "staging")).toBe(
      "android-staging",
    );
    expect(pushProviderNameForStage("ios-development", undefined)).toBe(
      "ios-development",
    );
    expect(pushProviderNameForStage("ios-production", "staging")).toBe(
      undefined,
    );
    expect(pushProviderNameForStage(undefined, "production")).toBe(undefined);
  });

  it("accepts only the provider's own named push configurations", () => {
    expect(
      parseDeviceInput({
        token: "t",
        provider: "apn",
        pushProviderName: "ios-staging",
      }),
    ).toEqual({ token: "t", provider: "apn", pushProviderName: "ios-staging" });
    // Wrong platform, unknown name, or not a string: refused.
    for (const pushProviderName of ["android-staging", "ios-prod", 7, null]) {
      expect(
        parseDeviceInput({ token: "t", provider: "apn", pushProviderName }),
      ).toBeNull();
    }
  });

  it("summarises errors without request data", () => {
    expect(
      safeErrorSummary(
        new StreamApiError("Stream DELETE /devices → 500: x", 500),
      ),
    ).toBe("Stream DELETE /devices → 500: x");
    const pgErr = Object.assign(new Error(`Failed query: params: ${PHONE}`), {
      cause: { code: "23505" },
    });
    expect(safeErrorSummary(pgErr)).toBe("Error (23505)");
    expect(
      safeErrorSummary(Object.assign(new Error("x"), { code: "22P02" })),
    ).toBe("Error (22P02)");
    expect(safeErrorSummary(new TypeError("boom"))).toBe("TypeError");
    expect(safeErrorSummary("nope")).toBe("unknown error");
  });

  it("the Stream client keeps the token out of URLs' error messages", async () => {
    const client = new StreamChatClient(
      { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
      async () => ({
        ok: false,
        status: 500,
        text: async () => JSON.stringify({ message: "boom" }),
      }),
    );
    await expect(client.removeDevice(PHONE, ATHLETE_A)).rejects.toThrow(
      /^Stream DELETE \/devices → 500: boom$/,
    );
    const missing = new StreamChatClient(
      { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
      async () => ({
        ok: false,
        status: 400,
        text: async () =>
          JSON.stringify({ code: 4, message: "device does not exist" }),
      }),
    );
    await expect(
      missing.removeDevice(PHONE, ATHLETE_A),
    ).resolves.toBeUndefined();
  });
});

describe(`migration ${MIGRATION}`, () => {
  it("applies twice, rolls back and re-applies, with RLS on, no policies and its checks", async () => {
    const fresh = await baseDatabase();
    try {
      const sql = await read(MIGRATIONS, MIGRATION);
      await fresh.exec(sql);
      await fresh.exec(sql);
      await fresh.exec(await read(ROLLBACKS, MIGRATION));
      const gone = await fresh.query<{ n: number }>(
        "select count(*)::int as n from pg_tables where tablename = 'chat_push_devices'",
      );
      expect(gone.rows[0]!.n).toBe(0);
      await fresh.exec(sql);
      const tables = await fresh.query<{ rls: boolean }>(
        "select rowsecurity as rls from pg_tables where tablename = 'chat_push_devices'",
      );
      expect(tables.rows).toEqual([{ rls: true }]);
      const policies = await fresh.query<{ n: number }>(
        "select count(*)::int as n from pg_policies where tablename = 'chat_push_devices'",
      );
      expect(policies.rows[0]!.n).toBe(0);
      const user = randomUUID();
      const other = randomUUID();
      await fresh.exec(
        `insert into profiles (id, full_name, role) values ('${user}', 'A', 'user'), ('${other}', 'B', 'user')`,
      );
      // Only a real profile can hold a device.
      await expect(
        fresh.exec(
          `insert into chat_push_devices (token, provider, user_id) values ('t', 'apn', '${randomUUID()}')`,
        ),
      ).rejects.toThrow();
      await expect(
        fresh.exec(
          `insert into chat_push_devices (token, provider, user_id) values ('t', 'expo', '${user}')`,
        ),
      ).rejects.toThrow();
      await expect(
        fresh.exec(
          `insert into chat_push_devices (token, provider, user_id) values ('', 'apn', '${user}')`,
        ),
      ).rejects.toThrow();
      await fresh.exec(
        `insert into chat_push_devices (token, provider, user_id) values ('t', 'apn', '${user}')`,
      );
      await expect(
        fresh.exec(
          `insert into chat_push_devices (token, provider, user_id) values ('t', 'firebase', '${other}')`,
        ),
      ).rejects.toThrow(); // one holder per token
      // Deleting the profile (the account purge) deletes its rows.
      await fresh.exec(`delete from profiles where id = '${user}'`);
      const left = await fresh.query<{ n: number }>(
        "select count(*)::int as n from chat_push_devices",
      );
      expect(left.rows[0]!.n).toBe(0);
    } finally {
      await fresh.close();
    }
  });

  it("the Drizzle table matches the migration's columns", async () => {
    const cols = await pg.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'chat_push_devices' order by column_name",
    );
    expect(cols.rows.map((r) => r.column_name)).toEqual(
      getTableConfig(schema.chatPushDevices)
        .columns.map((c) => c.name)
        .sort(),
    );
    expect(
      await db
        .select()
        .from(schema.chatPushDevices)
        .where(eq(schema.chatPushDevices.token, "none")),
    ).toEqual([]);
  });
});
