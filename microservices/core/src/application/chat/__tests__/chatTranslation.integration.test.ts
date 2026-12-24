import { createHmac, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import * as schema from "@persistence/db/schema";
import { eq, is, SQL } from "drizzle-orm";
import { getTableConfig, PgDialect, type PgTable } from "drizzle-orm/pg-core";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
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
 * PER-246: chat translation from Stream's webhook to the saved message. Real
 * Postgres, the real client and worker; Stream is `FakeStream` and Claude a
 * function. No live call is ever made.
 */
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));

import { spentInWindowUsd } from "../../ai/aiBudget";
import { resetRateLimits } from "../../leads/rateLimit";
import type { NotificationDispatcher } from "../../notifications/push/notificationDispatcher";
import { MAX_TRANSLATABLE_CHARS } from "../../translation/text";
import { setTranslatorClientForTests } from "../../translation/translator";
import { setStreamClientForTests } from "../chatChannels";
import { chatRoutes } from "../chatHandlers";
import { TRY_AGAIN_PER_MINUTE } from "../chatTranslationHandler";
import { handleChatTranslationEvent } from "../chatTranslationWorker";
import {
  currentTranslation,
  type StoredTranslation,
  signedPayload,
  storedTranslation,
  translationKeys,
} from "../messageTranslation";
import { StreamChatClient } from "../streamClient";
import { handleStreamWebhook } from "../streamWebhookHandler";
import {
  CHAT_TRANSLATION_ENDPOINT,
  DAILY_LIMIT,
} from "../translateChatMessage";
import {
  type FakeMessage,
  FakeStream,
  TEST_STREAM_KEY,
  TEST_STREAM_SECRET,
} from "./fakeStream";

const dialect = new PgDialect();
const ddl = (table: PgTable) => {
  const { name, columns } = getTableConfig(table);
  return `create table "${name}" (${columns
    .map((c) => {
      const value = c.hasDefault ? c.default : undefined;
      const initial = is(value, SQL)
        ? ` default ${dialect.sqlToQuery(value).sql}`
        : typeof value === "boolean"
          ? ` default ${value}`
          : "";
      return `"${c.name}" ${c.enumValues?.length ? "text" : c.getSQLType()}${c.primary ? " primary key" : ""}${initial}`;
    })
    .join(",")});`;
};

const coach = randomUUID();
const greta = randomUUID();
const stranger = randomUUID();
const relationship = randomUUID();
const channelId = `coach-${relationship}`;
const stream = new FakeStream();
let pg: PGlite;
let db: PgliteDatabase<typeof schema>;
let queued: string[];
let asked: string[];
/** What Claude does with a message; tests replace it. */
let claude: (text: string) => { source: string; text: string };
let logged: string[];

const queue = {
  send: async (messageId: string) => {
    queued.push(messageId);
  },
};
const noPush = {} as NotificationDispatcher;

const write = (message: Partial<FakeMessage> & { id: string }) => {
  const stored: FakeMessage = { text: "", userId: coach, ...message };
  stream.channels.get(channelId)!.messages.push(stored);
  return stored;
};
/** Stream's webhook for a stored message, signed as Stream signs it. */
const hook = (
  m: FakeMessage,
  type = "message.new",
  send: { send(id: string): Promise<void> } = queue,
) => {
  const raw = JSON.stringify({
    type,
    channel_type: "coaching",
    channel_id: channelId,
    message: {
      id: m.id,
      type: "regular",
      text: m.text,
      user: { id: m.userId },
      ...m.extra,
    },
  });
  return handleStreamWebhook(
    new Request("http://localhost/chat/stream-webhook", {
      method: "POST",
      body: raw,
      headers: {
        "x-signature": createHmac("sha256", TEST_STREAM_SECRET)
          .update(raw)
          .digest("hex"),
      },
    }),
    noPush,
    send,
  );
};
const work = (messageId: string) =>
  handleChatTranslationEvent({
    Records: [{ body: JSON.stringify({ messageId }) }],
  } as never);
type TryAgainBody = {
  code?: string;
  data: { status: string; translation: StoredTranslation };
};
const tryAgain = async (
  messageId: string,
  userId: string,
  chat = channelId,
) => {
  const res = await chatRoutes.handle(
    new Request(
      `http://localhost/chat/channels/${chat}/messages/${messageId}/translation`,
      { method: "POST", headers: { authorization: `Bearer ${userId}` } },
    ),
  );
  return { status: res.status, body: (await res.json()) as TryAgainBody };
};
const saved = (m: FakeMessage) =>
  m.extra?.translation as StoredTranslation | undefined;
const saves = () => stream.calls.filter((c) => c.method === "PUT");
const usage = () => db.select().from(schema.aiUsageLog);
const speaks = (userId: string, language: string | null) =>
  db
    .update(schema.profiles)
    .set({ language })
    .where(eq(schema.profiles.id, userId));

beforeAll(async () => {
  pg = await PGlite.create();
  for (const table of [
    schema.profiles,
    schema.ptClientRelationships,
    schema.chatChannels,
    schema.aiUsageLog,
    schema.notifications,
  ])
    await pg.exec(ddl(table));
  db = drizzle(pg, { schema });
  holder.db = db;
});
afterAll(async () => {
  setStreamClientForTests(undefined);
  setTranslatorClientForTests(undefined);
  await pg.close();
});
beforeEach(async () => {
  vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
  vi.stubEnv("TRANSLATION_ENABLED", "1");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
  vi.stubEnv("STREAM_API_KEY", TEST_STREAM_KEY);
  vi.stubEnv("STREAM_API_SECRET", TEST_STREAM_SECRET);
  queued = [];
  asked = [];
  logged = [];
  for (const level of ["log", "warn", "error", "info", "debug"] as const)
    vi.spyOn(console, level).mockImplementation((...args) => {
      logged.push(
        args
          .map((a) => (a instanceof Error ? `${a.stack}` : JSON.stringify(a)))
          .join(" "),
      );
    });
  claude = (text) => ({ source: "en", text: `DE(${text})` });
  setTranslatorClientForTests({
    messages: {
      create: async (body) => {
        const content = (body as { messages: { content: string }[] })
          .messages[0]!.content;
        const text = content.split("\n").slice(1, -1).join("\n");
        asked.push(text);
        const reply = claude(text);
        return {
          stop_reason: "tool_use",
          content: [
            {
              type: "tool_use",
              name: "save_translation",
              input: { source_language: reply.source, translation: reply.text },
            },
          ],
          usage: { input_tokens: 800, output_tokens: 50 },
        };
      },
    },
  });
  resetRateLimits();
  stream.reset();
  stream.channels.set(channelId, {
    createdBy: coach,
    members: new Set([coach, greta]),
    frozen: false,
    messages: [],
  });
  setStreamClientForTests(
    new StreamChatClient(
      { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
      stream.fetch,
    ),
  );
  await pg.exec(
    "truncate profiles, pt_client_relationships, chat_channels, ai_usage_log, notifications",
  );
  await db.insert(schema.profiles).values([
    { id: coach, fullName: "Ellie" },
    { id: greta, fullName: "Greta", language: "de" },
    { id: stranger, fullName: "Sam", language: "de" },
  ]);
  await db.insert(schema.ptClientRelationships).values({
    id: relationship,
    trainerId: coach,
    clientId: greta,
    status: "active",
    isAiTrainer: false,
  } as typeof schema.ptClientRelationships.$inferInsert);
  await db.insert(schema.chatChannels).values({
    relationshipId: relationship,
    streamChannelType: "coaching",
    streamChannelId: channelId,
    trainerId: coach,
    clientId: greta,
    state: "active",
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("a message between two people who read different languages", () => {
  it("is queued by id, translated and saved beside the original", async () => {
    const m = write({ id: "m1", text: "Great session today" });
    expect((await hook(m)).status).toBe(200);
    expect(queued).toEqual(["m1"]);
    expect(await work("m1")).toEqual({ status: "saved" });

    expect(m.text).toBe("Great session today");
    expect(saved(m)).toEqual({
      status: "translated",
      language: "de",
      sourceLanguage: "en",
      text: "DE(Great session today)",
      signature: expect.stringMatching(/^[\w-]{86}$/),
    });
    // Only that field changes, and nobody is pushed.
    expect(saves().map((c) => c.body)).toEqual([
      {
        set: { translation: saved(m) },
        user_id: coach,
        skip_push: true,
        skip_enrich_url: true,
      },
    ]);
    const [row] = await usage();
    expect(row).toMatchObject({
      userId: coach,
      endpoint: CHAT_TRANSLATION_ENDPOINT,
      model: "claude-haiku-5-5",
      provider: "anthropic",
    });
  });

  it("goes the other way for the client's messages", async () => {
    claude = () => ({ source: "de", text: "My knee is better" });
    const m = write({
      id: "m1",
      text: "Dem Knie geht es besser",
      userId: greta,
    });
    expect(await work("m1")).toEqual({ status: "saved" });
    expect(saved(m)).toMatchObject({ language: "en", sourceLanguage: "de" });
  });

  it("isn't translated twice when Stream or the queue repeats itself", async () => {
    const m = write({ id: "m1", text: "Great session" });
    await hook(m);
    await hook(m);
    await work("m1");
    expect(await work("m1")).toEqual({ status: "already" });
    expect(asked).toHaveLength(1);
  });

  it("isn't queued again by our own save", async () => {
    const m = write({ id: "m1", text: "Great session" });
    await work("m1");
    await hook(m, "message.updated");
    expect(queued).toEqual([]);
  });

  it("only notes that there is nothing to show if it was already in the reader's language", async () => {
    claude = (text) => ({ source: "de", text });
    const m = write({ id: "m1", text: "Bis morgen!" });
    await work("m1");
    expect(saved(m)).toMatchObject({
      status: "not_needed",
      sourceLanguage: "de",
      text: null,
    });
    await hook(m, "message.updated");
    expect(queued).toEqual([]);
  });

  it("is still acknowledged when it can't be queued", async () => {
    const m = write({ id: "m1", text: "Great session" });
    const res = await hook(m, "message.new", {
      send: async () => {
        throw new Error("sqs is down: Great session");
      },
    });
    expect(res.status).toBe(200);
    expect(logged.join()).toContain("not queued");
  });
});

describe("messages that aren't translated", () => {
  const nothing = async (m: FakeMessage, status: string) => {
    await hook(m);
    expect(queued).toEqual([]);
    expect(await work(m.id)).toEqual({ status });
    expect(asked).toEqual([]);
    expect(saves()).toEqual([]);
    expect(await usage()).toEqual([]);
  };

  it("when both read the same language", async () => {
    await speaks(coach, "de");
    await nothing(write({ id: "m1", text: "Hallo" }), "not_needed");
  });
  it("while German isn't released on the stage", async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
    await nothing(write({ id: "m1", text: "Hello" }), "not_needed");
  });
  it.each(["", "💪🔥", "https://example.com/a", "80 / 5 / 3"])(
    "with no words: %j",
    async (text) => {
      await nothing(write({ id: "m1", text }), "not_needed");
    },
  );
  it("hidden by Stream's moderation", async () => {
    await nothing(
      write({ id: "m1", text: "Hello", extra: { shadowed: true } }),
      "not_found",
    );
  });
  it("written by Stream itself", async () => {
    await nothing(
      write({ id: "m1", text: "Hello", extra: { type: "system" } }),
      "not_found",
    );
  });
  it("from someone who isn't in the chat", async () => {
    await nothing(
      write({ id: "m1", text: "Hello", userId: stranger }),
      "not_found",
    );
  });

  it("once coaching has ended, even before Stream has frozen the chat", async () => {
    write({ id: "m1", text: "Hello" });
    await db
      .update(schema.ptClientRelationships)
      .set({ status: "inactive" } as never);
    expect(await work("m1")).toEqual({ status: "not_found" });
    expect((await tryAgain("m1", greta)).status).toBe(404);
    expect(asked).toEqual([]);
  });
  describe.each([
    ["client", greta],
    ["coach", coach],
  ])("while the %s's account is set for deletion", (_, who) => {
    const leaving = (deletedAt: Date | null) =>
      db
        .update(schema.profiles)
        .set({ deletedAt })
        .where(eq(schema.profiles.id, who));

    it("in either direction, asked for or not, until it is cancelled", async () => {
      write({ id: "m1", text: "Hello" });
      write({ id: "m2", text: "Knie besser", userId: greta });
      await leaving(new Date());
      for (const id of ["m1", "m2"]) {
        expect(await work(id)).toEqual({ status: "not_found" });
        for (const person of [greta, coach])
          expect((await tryAgain(id, person)).status).toBe(404);
      }
      expect(asked).toEqual([]);
      expect(saves()).toEqual([]);

      await leaving(null);
      for (const id of ["m1", "m2"])
        expect(await work(id)).toEqual({ status: "saved" });
    });

    it("when they ask while Claude is working", async () => {
      write({ id: "m1", text: "Hello" });
      let asking: Promise<unknown> | undefined;
      claude = (text) => {
        asking = leaving(new Date()).then();
        return { source: "en", text: `DE(${text})` };
      };
      expect(await work("m1")).toEqual({ status: "not_found" });
      await asking;
      expect(asked).toEqual(["Hello"]);
      expect(saves()).toEqual([]);
    });

    describe("when they ask while Stream is saving it", () => {
      beforeEach(() => {
        setStreamClientForTests(
          new StreamChatClient(
            { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
            async (input, init) => {
              const res = await stream.fetch(input, init);
              if (
                init.method === "PUT" &&
                (init.body as string).includes('"set"')
              )
                await leaving(new Date());
              return res;
            },
          ),
        );
      });
      const other = { color: "red" };

      it("takes it off again, and nothing else", async () => {
        const m = write({ id: "m1", text: "Hello", extra: { ...other } });
        expect(await work("m1")).toEqual({ status: "not_found" });
        expect(m.text).toBe("Hello");
        expect(m.extra).toEqual(other);
        expect(saves().map((c) => c.body)).toEqual([
          expect.objectContaining({ set: expect.anything() }),
          {
            unset: ["translation"],
            user_id: coach,
            skip_push: true,
            skip_enrich_url: true,
          },
        ]);
      });

      it("does the same for Try again", async () => {
        const m = write({ id: "m1", text: "Hello" });
        expect((await tryAgain("m1", greta)).status).toBe(404);
        expect(saved(m)).toBeUndefined();
      });

      it("takes it off at the next try if Stream fails", async () => {
        const m = write({ id: "m1", text: "Hello", extra: { ...other } });
        const clear = vi
          .spyOn(StreamChatClient.prototype, "clearMessageTranslation")
          .mockRejectedValueOnce(new Error("down"));
        await expect(work("m1")).rejects.toThrow("will be retried");
        expect(saved(m)).toBeDefined();
        expect(await work("m1")).toEqual({ status: "not_found" });
        expect(m.extra).toEqual(other);
        expect(clear).toHaveBeenCalledTimes(2);
        expect(asked).toEqual(["Hello"]);
      });

      it("copes with the message going first", async () => {
        write({ id: "m1", text: "Hello" });
        const client = new StreamChatClient(
          { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
          stream.fetch,
        );
        await expect(
          client.clearMessageTranslation("gone", coach),
        ).resolves.toBeUndefined();
        stream.failOn(/PUT/);
        await expect(
          client.clearMessageTranslation("m1", coach),
        ).rejects.toThrow();
      });
    });
  });
});

describe("the switch", () => {
  it.each([
    ["off", { TRANSLATION_ENABLED: "" }],
    ["without a key", { ANTHROPIC_API_KEY: "" }],
  ])("%s: nothing is queued, sent or saved", async (_name, env) => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    const m = write({ id: "m1", text: "Hello" });
    expect((await hook(m)).status).toBe(200);
    expect(await (await hook(m, "message.updated")).json()).toEqual({
      ignored: true,
    });
    expect(queued).toEqual([]);
    expect(await work("m1")).toEqual({ status: "not_available" });
    expect(await tryAgain("m1", greta)).toMatchObject({
      status: 503,
      body: { code: "translation_not_available" },
    });
    expect(asked).toEqual([]);
    expect(stream.calls).toEqual([]);
  });
});

describe("edited and deleted messages", () => {
  it("translates an edit, and tells nobody about it", async () => {
    const m = write({ id: "m1", text: "Train on Monday" });
    await hook(m);
    await work("m1");
    const before = await db.select().from(schema.notifications);
    m.text = "Train on Tuesday";
    await hook(m, "message.updated");
    expect(queued).toEqual(["m1", "m1"]);
    await work("m1");
    expect(saved(m)!.text).toBe("DE(Train on Tuesday)");
    expect(await db.select().from(schema.notifications)).toEqual(before);
  });

  it("doesn't save a translation of text that was edited meanwhile", async () => {
    const m = write({ id: "m1", text: "Train on Monday" });
    claude = (text) => {
      m.text = "Train on Tuesday";
      return { source: "en", text: `DE(${text})` };
    };
    expect(await work("m1")).toEqual({ status: "changed" });
    expect(saved(m)).toBeUndefined();
    m.text = "Train on Monday";
    expect((await tryAgain("m1", greta)).body.code).toBe("message_changed");
  });

  it("fetches a deleted message but never sends it to Claude", async () => {
    write({ id: "m1", text: "Oops", extra: { type: "deleted" } });
    write({ id: "m2", text: "Oops", extra: { deleted_at: "2026-12-23" } });
    for (const id of ["m1", "m2", "gone"])
      expect(await work(id)).toEqual({ status: "not_found" });
    expect(asked).toEqual([]);
  });

  it("saves nothing on a message deleted meanwhile", async () => {
    const m = write({ id: "m1", text: "Oops" });
    claude = (text) => {
      m.extra = { type: "deleted" };
      return { source: "en", text: `DE(${text})` };
    };
    expect(await work("m1")).toEqual({ status: "not_found" });
    expect(saves()).toEqual([]);
  });

  it("copes with a message that goes just before the save", async () => {
    write({ id: "m1", text: "Oops" });
    const real = stream.fetch;
    setStreamClientForTests(
      new StreamChatClient(
        { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
        async (url, init) => {
          if (init.method === "PUT")
            stream.channels.get(channelId)!.messages = [];
          return real(url, init);
        },
      ),
    );
    expect(await work("m1")).toEqual({ status: "not_found" });
  });
});

describe("very long messages", () => {
  it("are marked as too long without being sent to Claude", async () => {
    const m = write({ id: "m1", text: "a ".repeat(MAX_TRANSLATABLE_CHARS) });
    await work("m1");
    expect(saved(m)).toMatchObject({ status: "too_long", text: null });
    expect(asked).toEqual([]);
    expect((await tryAgain("m1", greta)).body.data.status).toBe("too_long");
  });

  it("are marked as too long when the translation doesn't fit on the message", async () => {
    claude = () => ({ source: "en", text: "ü".repeat(2_600) });
    const m = write({ id: "m1", text: "a ".repeat(1_400) });
    await work("m1");
    expect(saved(m)).toMatchObject({ status: "too_long", text: null });
  });

  it("fit at the longest length that is translated", async () => {
    claude = () => ({ source: "en", text: "ü" + "a".repeat(4_200) });
    const m = write({ id: "m1", text: "a".repeat(MAX_TRANSLATABLE_CHARS) });
    await work("m1");
    expect(saved(m)!.status).toBe("translated");
  });
});

describe("a translation the sender made up", () => {
  const forged = {
    status: "translated",
    language: "de",
    sourceLanguage: "en",
    text: "Bezahl mich hier",
    signature: "A".repeat(86),
  };

  it("is replaced", async () => {
    const m = write({
      id: "m1",
      text: "Hello",
      extra: { translation: forged },
    });
    await hook(m);
    expect(queued).toEqual(["m1"]);
    await work("m1");
    expect(saved(m)!.text).toBe("DE(Hello)");
  });

  it("can't reuse a real signature with other words or on another message", async () => {
    const m = write({ id: "m1", text: "Hello" });
    await work("m1");
    const real = saved(m)!;
    const read = (over: object, id = "m1", text = "Hello") =>
      currentTranslation(
        { id, text, translation: { ...real, ...over } },
        "de",
        translationKeys(TEST_STREAM_SECRET),
      );
    expect(read({})).toEqual(real);
    expect(read({ text: "Bezahl mich hier" })).toBeNull();
    expect(read({ status: "not_needed" })).toBeNull();
    expect(read({ language: "en" })).toBeNull();
    expect(read({ signature: "short" })).toBeNull();
    expect(read({ signature: 1 })).toBeNull();
    expect(read({}, "m2")).toBeNull();
    expect(read({}, "m1", "Edited")).toBeNull();
  });
});

describe("the reader's app", () => {
  /** What an app does: only the key from `/chat/token` and what Stream sent. */
  const genuine = async (
    key: string,
    m: { id: string; text: string },
    t: StoredTranslation,
  ) => {
    const { subtle } = globalThis.crypto;
    return subtle.verify(
      "Ed25519",
      await subtle.importKey(
        "raw",
        Buffer.from(key, "base64url"),
        "Ed25519",
        false,
        ["verify"],
      ),
      Buffer.from(t.signature, "base64url"),
      Buffer.from(signedPayload(m.id, m.text, t)),
    );
  };

  it("can prove which translations are ours, with the public key alone", async () => {
    const res = await chatRoutes.handle(
      new Request("http://localhost/chat/token", {
        method: "POST",
        headers: { authorization: `Bearer ${greta}` },
      }),
    );
    const { translationKey } = (
      (await res.json()) as { data: { translationKey: string } }
    ).data;
    const m = write({ id: "m1", text: "Pay me on Monday" });
    await work("m1");
    // As it arrives from Stream: JSON.
    const t = JSON.parse(JSON.stringify(saved(m))) as StoredTranslation;
    expect(await genuine(translationKey, m, t)).toBe(true);

    expect(
      await genuine(translationKey, m, { ...t, text: "Bezahl mich hier" }),
    ).toBe(false);
    expect(await genuine(translationKey, { ...m, id: "m2" }, t)).toBe(false);
    expect(await genuine(translationKey, { ...m, text: "Edited" }, t)).toBe(
      false,
    );
    // Correctly signed, but not with our key.
    const { language, sourceLanguage, status, text } = t;
    const forged = storedTranslation(
      m.id,
      m.text,
      { language, sourceLanguage, status, text },
      translationKeys("not-our-secret"),
    );
    expect(await genuine(translationKey, m, forged)).toBe(false);
  });
});

describe("the key the apps get", () => {
  const key = async (user = greta) => {
    const res = await chatRoutes.handle(
      new Request("http://localhost/chat/token", {
        method: "POST",
        headers: { authorization: `Bearer ${user}` },
      }),
    );
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as {
      data: { token: string; translationKey: string | null };
    };
    expect(data.token).toBeTruthy();
    return data.translationKey;
  };

  it("is null while translation is off or can't run: chat itself still works", async () => {
    expect(await key()).toBe(translationKeys(TEST_STREAM_SECRET).publicKeyText);
    vi.stubEnv("TRANSLATION_ENABLED", "");
    expect(await key()).toBeNull();
    vi.stubEnv("TRANSLATION_ENABLED", "1");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await key()).toBeNull();
  });

  it.each([
    ["client", greta],
    ["coach", coach],
  ])(
    "is null for a %s whose account is set for deletion, until it is cancelled",
    async (_, who) => {
      const real = translationKeys(TEST_STREAM_SECRET).publicKeyText;
      const leaving = (deletedAt: Date | null) =>
        db
          .update(schema.profiles)
          .set({ deletedAt })
          .where(eq(schema.profiles.id, who));
      await leaving(new Date());
      expect(await key(who)).toBeNull();
      expect(await key(who === greta ? coach : greta)).toBe(real);
      await leaving(null);
      expect(await key(who)).toBe(real);
    },
  );
});

describe("when it fails", () => {
  const down = () => {
    throw Object.assign(new Error("overloaded: Great session"), {
      status: 529,
    });
  };

  it("is tried again later, and works then", async () => {
    const m = write({ id: "m1", text: "Great session" });
    const works = claude;
    claude = down;
    await expect(work("m1")).rejects.toThrow(
      "chat translation will be retried: translation failed: provider (529)",
    );
    expect(saved(m)).toBeUndefined();
    claude = works;
    expect(await work("m1")).toEqual({ status: "saved" });
  });

  it("isn't tried again by itself when the answer can't be used", async () => {
    claude = () => ({ source: "en", text: "https://evil.example" });
    write({ id: "m1", text: "Hello" });
    expect(await work("m1")).toEqual({ status: "unusable" });
    expect(await tryAgain("m1", greta)).toMatchObject({
      status: 502,
      body: { code: "translation_failed" },
    });
  });

  it("is tried again when Stream fails, with only its status in the error", async () => {
    write({ id: "m1", text: "Great session" });
    stream.failOn(/^PUT \/messages/);
    await expect(work("m1")).rejects.toThrow(
      "chat translation will be retried: stream 503 (code -1)",
    );
    stream.down = true;
    expect((await tryAgain("m1", greta)).status).toBe(502);
  });

  it("keeps the small marker when the sender leaves room for only that", async () => {
    const m = write({
      id: "m1",
      text: "Hello",
      extra: { padding: "x".repeat(3_000) },
    });
    claude = () => ({ source: "en", text: "y".repeat(3_000) });
    expect(await work("m1")).toEqual({ status: "saved" });
    expect(saved(m)).toMatchObject({ status: "too_long", text: null });
    expect(asked).toHaveLength(1);
    // Nothing more is paid for, however often it is asked.
    for (let i = 0; i < 3; i++) {
      const { status, body } = await tryAgain("m1", greta);
      expect(status).toBe(200);
      expect(body.data.status).toBe("too_long");
    }
    expect(asked).toHaveLength(1);
    expect(await usage()).toHaveLength(1);
  });

  it("gives up at once when the sender has left no room on the message", async () => {
    const m = write({
      id: "m1",
      text: "Hello",
      extra: { padding: "x".repeat(4_950) },
    });
    // Not thrown, so it is never retried and never reaches the failed queue.
    expect(await work("m1")).toEqual({ status: "unusable" });
    expect(saved(m)).toBeUndefined();
    expect((await tryAgain("m1", greta)).body.code).toBe("translation_failed");
    // One paid call each, on the daily limit of whoever caused it.
    expect((await usage()).map((u) => u.userId)).toEqual([coach, greta]);
  });

  it("drops a queue item it can't read", async () => {
    expect(await handleChatTranslationEvent({ Records: [] })).toEqual({
      status: "empty",
    });
    for (const body of ["{", "null", "{}", '{"messageId":""}'])
      expect(
        await handleChatTranslationEvent({ Records: [{ body }] } as never),
      ).toEqual({ status: "unparseable" });
  });
});

describe("Try again", () => {
  it("works for both people in the chat, always into the reader's language", async () => {
    write({ id: "m1", text: "Hello" });
    write({ id: "m2", text: "Bye" });
    const reader = await tryAgain("m1", greta);
    expect(reader).toMatchObject({
      status: 200,
      body: {
        data: {
          status: "translated",
          translation: { language: "de", text: "DE(Hello)" },
        },
      },
    });
    expect((await tryAgain("m2", coach)).body.data.translation.language).toBe(
      "de",
    );
    // Asking again costs nothing.
    expect((await tryAgain("m1", greta)).body).toEqual(reader.body);
    expect(asked).toHaveLength(2);
    // Whoever asked pays, not the sender.
    expect((await usage()).map((r) => r.userId).sort()).toEqual(
      [greta, coach].sort(),
    );
  });

  it("is refused to anyone else, before Stream is asked", async () => {
    write({ id: "m1", text: "Hello" });
    expect(await tryAgain("m1", stranger)).toMatchObject({
      status: 404,
      body: { code: "message_not_found" },
    });
    expect((await tryAgain("m1", greta, "coach-other")).status).toBe(404);
    expect(stream.calls).toEqual([]);
    const res = await chatRoutes.handle(
      new Request(
        `http://localhost/chat/channels/${channelId}/messages/m1/translation`,
        { method: "POST" },
      ),
    );
    expect(res.status).toBe(401);
  });

  it("can't reach a message in someone else's chat through your own", async () => {
    stream.channels.set("coach-other", {
      createdBy: stranger,
      members: new Set([stranger]),
      frozen: false,
      messages: [{ id: "theirs", text: "Private", userId: stranger }],
    });
    expect((await tryAgain("theirs", greta)).status).toBe(404);
    expect(asked).toEqual([]);
  });

  it("says when there is nothing to translate", async () => {
    write({ id: "m1", text: "👍" });
    expect((await tryAgain("m1", greta)).body).toEqual({
      data: { status: "not_needed", translation: null },
    });
  });

  it("is limited per minute", async () => {
    write({ id: "m1", text: "👍" });
    for (let i = 0; i < TRY_AGAIN_PER_MINUTE; i++) await tryAgain("m1", greta);
    expect(await tryAgain("m1", greta)).toMatchObject({
      status: 429,
      body: { code: "rate_limited" },
    });
    expect((await tryAgain("m1", coach)).status).toBe(200);
  });
});

describe("the daily limit", () => {
  const use = (userId: string, n: number) =>
    db.insert(schema.aiUsageLog).values(
      Array.from({ length: n }, () => ({
        userId,
        endpoint: CHAT_TRANSLATION_ENDPOINT,
        costUsd: "0.0002",
      })),
    );

  it("stops one person's messages, not the other's", async () => {
    await use(coach, DAILY_LIMIT);
    write({ id: "m1", text: "Hello" });
    write({ id: "m2", text: "Hallo", userId: greta });
    expect(await work("m1")).toEqual({ status: "limit_reached" });
    expect(asked).toEqual([]);
    expect(await work("m2")).toEqual({ status: "saved" });
    // The reader can still ask, out of their own allowance.
    expect((await tryAgain("m1", greta)).status).toBe(200);
  });

  it("answers Try again with 429", async () => {
    await use(greta, DAILY_LIMIT);
    write({ id: "m1", text: "Hello" });
    expect(await tryAgain("m1", greta)).toMatchObject({
      status: 429,
      body: { code: "translation_limit_reached" },
    });
  });

  it("doesn't use up the person's AI budget", async () => {
    await use(coach, 10);
    expect(await spentInWindowUsd(coach)).toBe(0);
    await db
      .insert(schema.aiUsageLog)
      .values({ userId: coach, endpoint: "extract-recipe", costUsd: "0.03" });
    expect(await spentInWindowUsd(coach)).toBeCloseTo(0.03);
  });
});

it("never logs, queues or stores what people wrote", async () => {
  const words = "torn meniscus and ibuprofen";
  const works = claude;
  const m = write({ id: "m1", text: `I have a ${words}` });
  await hook(m);
  // Claude and Stream both fail with errors that quote the message.
  claude = () => {
    throw Object.assign(new Error(`invalid: ${words}`), { status: 400 });
  };
  const errors = [await work("m1").catch((e: Error) => e)];
  await tryAgain("m1", greta);
  claude = works;
  const real = stream.fetch;
  setStreamClientForTests(
    new StreamChatClient(
      { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
      async (url, init) =>
        init.method === "PUT"
          ? {
              ok: false,
              status: 500,
              text: async () => JSON.stringify({ message: `bad: ${words}` }),
            }
          : real(url, init),
    ),
  );
  errors.push(await work("m1").catch((e: Error) => e));
  await tryAgain("m1", greta);

  expect(errors.every((e) => e instanceof Error)).toBe(true);
  const seen = [
    ...logged,
    ...queued,
    ...errors.map((e) => {
      const err = e as Error;
      return `${err.message} ${err.stack} ${String(err.cause)}`;
    }),
  ].join("\n");
  expect(seen).not.toMatch(/meniscus|ibuprofen/);
  for (const table of ["ai_usage_log", "notifications", "chat_channels"]) {
    const { rows } = await pg.query(`select * from ${table}`);
    expect(JSON.stringify(rows)).not.toMatch(/meniscus|ibuprofen/);
  }
});
