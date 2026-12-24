import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import * as schema from "@persistence/db/schema";
import { drizzle } from "drizzle-orm/pglite";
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

/**
 * PER-246: "Report translation" on a chat message, on the real migration.
 * Stream is `FakeStream`; no live call is ever made.
 */
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));

import { resetRateLimits } from "../../leads/rateLimit";
import { setStreamClientForTests } from "../chatChannels";
import { chatRoutes } from "../chatHandlers";
import { REPORTS_PER_MINUTE } from "../chatTranslationHandler";
import { storedTranslation, translationKeys } from "../messageTranslation";
import { StreamChatClient } from "../streamClient";
import { FakeStream, TEST_STREAM_KEY, TEST_STREAM_SECRET } from "./fakeStream";

const sql = (dir: string) =>
  readFile(
    new URL(
      `../../../../../../supabase/${dir}/20261224100000_chat_translation_reports.sql`,
      import.meta.url,
    ),
    "utf8",
  );

const coach = randomUUID();
const greta = randomUUID();
const otherCoach = randomUUID();
const relationship = randomUUID();
const otherRelationship = randomUUID();
const channelId = `coach-${relationship}`;
const otherChannelId = `coach-${otherRelationship}`;
const TEXT = "How is the knee?";
const GERMAN = "Wie geht es dem Knie?";
const stream = new FakeStream();
let pg: PGlite;
let logged: string[];

const translated = (id: string, text = TEXT, secret = TEST_STREAM_SECRET) =>
  storedTranslation(
    id,
    text,
    {
      status: "translated",
      language: "de",
      sourceLanguage: "en",
      text: GERMAN,
    },
    translationKeys(secret),
  );
const write = (id: string, translation?: object, chat = channelId) =>
  stream.channels.get(chat)!.messages.push({
    id,
    text: TEXT,
    userId: coach,
    ...(translation ? { extra: { translation } } : {}),
  });
const report = async (messageId: string, userId?: string, chat = channelId) => {
  const res = await chatRoutes.handle(
    new Request(
      `http://localhost/chat/channels/${chat}/messages/${messageId}/translation/report`,
      {
        method: "POST",
        headers: userId ? { authorization: `Bearer ${userId}` } : {},
      },
    ),
  );
  const body = await res.text();
  return {
    status: res.status,
    code: body ? (JSON.parse(body) as { code?: string }).code : null,
  };
};
const rows = async () =>
  (
    await pg.query<Record<string, unknown>>(
      "select * from chat_translation_reports",
    )
  ).rows;

beforeAll(async () => {
  pg = await PGlite.create();
  await pg.exec(`
    create role anon; create role authenticated;
    create table profiles (id uuid primary key);
    create table pt_client_relationships (
      id uuid primary key,
      trainer_id uuid not null references profiles(id) on delete cascade,
      client_id uuid not null references profiles(id) on delete cascade
    );
    create table chat_channels (
      relationship_id uuid primary key
        references pt_client_relationships(id) on delete cascade,
      stream_channel_type text not null default 'coaching',
      stream_channel_id text not null,
      trainer_id uuid not null,
      client_id uuid not null,
      state text not null default 'active'
    );
  `);
  // Twice: it must be safe to run again.
  await pg.exec(await sql("migrations"));
  await pg.exec(await sql("migrations"));
  holder.db = drizzle(pg, { schema });
});
afterAll(async () => {
  setStreamClientForTests(undefined);
  await pg.close();
});
beforeEach(async () => {
  vi.stubEnv("TRANSLATION_ENABLED", "1");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
  logged = [];
  for (const level of ["log", "warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation((...args) => {
      logged.push(args.map(String).join(" "));
    });
  resetRateLimits();
  stream.reset();
  setStreamClientForTests(
    new StreamChatClient(
      { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
      stream.fetch,
    ),
  );
  await pg.exec("truncate profiles cascade");
  for (const id of [coach, greta, otherCoach])
    await pg.query("insert into profiles values ($1)", [id]);
  for (const [rel, trainer] of [
    [relationship, coach],
    [otherRelationship, otherCoach],
  ]) {
    await pg.query("insert into pt_client_relationships values ($1, $2, $3)", [
      rel,
      trainer,
      greta,
    ]);
    await pg.query(
      `insert into chat_channels
        (relationship_id, stream_channel_id, trainer_id, client_id)
        values ($1, $2, $3, $4)`,
      [rel, `coach-${rel}`, trainer, greta],
    );
    stream.channels.set(`coach-${rel}`, {
      createdBy: trainer!,
      members: new Set([trainer!, greta]),
      frozen: false,
      messages: [],
    });
  }
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Report translation", () => {
  it("keeps who, which message, the chat, the language and when: no text", async () => {
    write("m1", translated("m1"));
    expect(await report("m1", greta)).toEqual({ status: 204, code: null });
    const [row, ...rest] = await rows();
    expect(rest).toEqual([]);
    expect(row).toEqual({
      id: expect.any(String),
      reporter_id: greta,
      relationship_id: relationship,
      message_id: "m1",
      language: "de",
      created_at: expect.any(Date),
    });
    expect(logged.join()).not.toMatch(/knee|Knie/);
  });

  it("succeeds again without adding anything", async () => {
    write("m1", translated("m1"));
    for (let i = 0; i < 3; i++)
      expect((await report("m1", greta)).status).toBe(204);
    expect(await rows()).toHaveLength(1);
  });

  it("answers someone outside the chat as if it didn't exist", async () => {
    write("m1", translated("m1"));
    const outside = await report("m1", otherCoach);
    expect(outside).toEqual({ status: 404, code: "message_not_found" });
    expect(await report("m1", otherCoach, `coach-${randomUUID()}`)).toEqual(
      outside,
    );
    // Refused before Stream is asked anything.
    expect(stream.calls).toEqual([]);
    expect((await report("m1")).status).toBe(401);
    expect(await rows()).toEqual([]);
  });

  it("finds a message only in its own chat", async () => {
    write("m1", translated("m1"));
    expect((await report("m1", greta, otherChannelId)).status).toBe(404);
    expect(await rows()).toEqual([]);
  });

  it("refuses anything that has no translation of ours", async () => {
    write("plain");
    write("forged", translated("forged", TEXT, "not-our-secret"));
    write("edited", translated("edited", "Before the edit"));
    write("odd", { language: "xx" });
    write(
      "short",
      storedTranslation(
        "short",
        TEXT,
        {
          status: "too_long",
          language: "de",
          sourceLanguage: null,
          text: null,
        },
        translationKeys(TEST_STREAM_SECRET),
      ),
    );
    for (const id of ["plain", "forged", "edited", "odd", "short", "Hello"])
      expect((await report(id, greta)).status).toBe(404);
    expect(await rows()).toEqual([]);
  });

  it("still works in a chat that has ended, which can still be read", async () => {
    await pg.exec("update chat_channels set state = 'frozen'");
    write("m1", translated("m1"));
    expect((await report("m1", greta)).status).toBe(204);
  });

  it("limits how many one person can send", async () => {
    write("m1", translated("m1"));
    for (let i = 0; i < REPORTS_PER_MINUTE; i++) await report("m1", greta);
    expect(await report("m1", greta)).toEqual({
      status: 429,
      code: "rate_limited",
    });
    // Someone else isn't held up by it.
    expect((await report("m1", coach)).status).toBe(204);
  });

  it("isn't offered while translation is off or Stream has no keys", async () => {
    write("m1", translated("m1"));
    vi.stubEnv("TRANSLATION_ENABLED", "");
    expect((await report("m1", greta)).status).toBe(503);
    vi.stubEnv("TRANSLATION_ENABLED", "1");
    setStreamClientForTests(null);
    expect((await report("m1", greta)).status).toBe(503);
    expect(await rows()).toEqual([]);
  });

  it("says so when Stream is down, and logs only its status", async () => {
    write("m1", translated("m1"));
    stream.down = true;
    expect(await report("m1", greta)).toEqual({
      status: 502,
      code: "report_failed",
    });
    expect(logged.join()).toMatch(/report failed: stream 5\d\d/);
  });
});

describe("the reports table", () => {
  it.each([
    ["the reporter's account", "delete from profiles where id = $1", greta],
    ["the other person's account", "delete from profiles where id = $1", coach],
    [
      "the relationship",
      "delete from pt_client_relationships where id = $1",
      relationship,
    ],
  ])("is cleared with %s", async (_what, query, id) => {
    write("m1", translated("m1"));
    await report("m1", greta);
    expect(await rows()).toHaveLength(1);
    await pg.query(query, [id]);
    expect(await rows()).toEqual([]);
  });

  it("can't be read or written by the apps' own database roles", async () => {
    const { rows: table } = await pg.query<{ relrowsecurity: boolean }>(
      "select relrowsecurity from pg_class where relname = 'chat_translation_reports'",
    );
    expect(table[0]!.relrowsecurity).toBe(true);
    for (const role of ["anon", "authenticated"]) {
      await pg.exec(`set role ${role}`);
      try {
        await expect(rows()).rejects.toThrow(/permission denied/);
      } finally {
        await pg.exec("reset role");
      }
    }
  });

  it("can be rolled back, twice, and made again", async () => {
    await pg.exec(await sql("rollbacks"));
    await pg.exec(await sql("rollbacks"));
    await expect(rows()).rejects.toThrow(/does not exist/);
    await pg.exec(await sql("migrations"));
    expect(await rows()).toEqual([]);
  });
});
