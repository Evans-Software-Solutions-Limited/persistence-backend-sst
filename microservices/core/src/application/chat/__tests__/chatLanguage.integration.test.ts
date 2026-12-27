import { randomUUID } from "node:crypto";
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
 * PER-246: Stream's own pushes in the reader's language. What Stream is told
 * about a person, when, and the template that uses it. Real Postgres and the
 * real client; Stream itself is `FakeStream`.
 */
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));

import { profilesUpdateHandler } from "../../profiles/update/profilesUpdateHandler";
import { provisionChatChannel, setStreamClientForTests } from "../chatChannels";
import { chatRoutes } from "../chatHandlers";
import {
  messageNewTemplate,
  PUSH_BODY,
  PUSH_TITLE,
} from "../chatPushTemplates";
import { StreamChatClient } from "../streamClient";
import { FakeStream, TEST_STREAM_KEY, TEST_STREAM_SECRET } from "./fakeStream";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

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
const relationship = randomUUID();
const stream = new FakeStream();
let pg: PGlite;
let db: PgliteDatabase<typeof schema>;

/** The `users` of every write to Stream, as sent. */
const sent = () =>
  stream.calls
    .filter((c) => c.method === "POST" && c.path === "/users")
    .map((c) => c.body.users as Record<string, unknown>);
const choose = (userId: string, language: string) =>
  profilesUpdateHandler.handle(
    new Request("http://localhost/profile", {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${userId}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ language }),
    }),
  );
const saved = async (userId: string) =>
  (
    await db
      .select({ language: schema.profiles.language })
      .from(schema.profiles)
      .where(eq(schema.profiles.id, userId))
  )[0].language;
const GRETA = { id: greta, name: "Greta", image: "https://cdn.example/g.png" };

beforeAll(async () => {
  pg = await PGlite.create();
  for (const table of [
    schema.profiles,
    schema.ptClientRelationships,
    schema.chatChannels,
    schema.coachClientProfiles,
    schema.coachClientSetupItems,
  ])
    await pg.exec(ddl(table));
  await pg.exec("create unique index on chat_channels (relationship_id)");
  db = drizzle(pg, { schema });
  holder.db = db;
});
afterAll(async () => {
  setStreamClientForTests(undefined);
  await pg.close();
});
beforeEach(async () => {
  vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
  stream.reset();
  setStreamClientForTests(
    new StreamChatClient(
      { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
      stream.fetch,
    ),
  );
  await pg.exec("truncate profiles, pt_client_relationships, chat_channels");
  await db.insert(schema.profiles).values([
    { id: coach, fullName: "Ellie" },
    {
      id: greta,
      fullName: "Greta",
      avatarUrl: GRETA.image,
      language: "de",
    },
  ]);
  await db.insert(schema.ptClientRelationships).values({
    id: relationship,
    trainerId: coach,
    clientId: greta,
    status: "active",
    isAiTrainer: false,
  } as typeof schema.ptClientRelationships.$inferInsert);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("what Stream is told", () => {
  it("only that someone reads German, when their chat is created", async () => {
    await provisionChatChannel(relationship);
    expect(sent()).toEqual([
      {
        [coach]: { id: coach, name: "Ellie" },
        [greta]: { ...GRETA, reads_german: true },
      },
    ]);
  });

  it("the same again each time they open chat", async () => {
    await provisionChatChannel(relationship);
    stream.calls = [];
    const token = (userId: string) =>
      chatRoutes.handle(
        new Request("http://localhost/chat/token", {
          method: "POST",
          headers: { authorization: `Bearer ${userId}` },
        }),
      );
    expect((await token(greta)).status).toBe(200);
    expect((await token(coach)).status).toBe(200);
    expect(sent()).toEqual([
      { [greta]: { ...GRETA, reads_german: true } },
      { [coach]: { id: coach, name: "Ellie" } },
    ]);
  });

  it("a change of language, for chats that already exist", async () => {
    await provisionChatChannel(relationship);
    stream.calls = [];
    expect((await choose(greta, "en")).status).toBe(200);
    // The write replaces the user, so leaving the field out clears it.
    expect(sent()).toEqual([{ [greta]: GRETA }]);
    await choose(greta, "de");
    expect(sent()[1]).toEqual({ [greta]: { ...GRETA, reads_german: true } });
  });

  it("nothing about someone who has no chat", async () => {
    expect((await choose(greta, "en")).status).toBe(200);
    expect(stream.calls).toEqual([]);
  });

  it("nothing when chat isn't set up", async () => {
    setStreamClientForTests(null);
    expect((await choose(greta, "en")).status).toBe(200);
    expect(await saved(greta)).toBe("en");
  });

  it("nothing for a deleted account", async () => {
    await provisionChatChannel(relationship);
    stream.calls = [];
    await db
      .update(schema.profiles)
      .set({ deletedAt: new Date() })
      .where(eq(schema.profiles.id, greta));
    await choose(greta, "en");
    expect(stream.calls).toEqual([]);
  });

  it("the language still saves when Stream is down", async () => {
    await provisionChatChannel(relationship);
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    stream.down = true;
    expect((await choose(greta, "en")).status).toBe(200);
    expect(await saved(greta)).toBe("en");
    expect(warned).toHaveBeenCalledOnce();
  });

  it("nothing new at all while German is hidden", async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
    await provisionChatChannel(relationship);
    expect(sent()).toEqual([
      { [coach]: { id: coach, name: "Ellie" }, [greta]: GRETA },
    ]);
    stream.calls = [];
    expect((await choose(greta, "en")).status).toBe(200);
    expect(stream.calls).toEqual([]);
  });
});

/** The parts of Handlebars the template uses, on our own reading of them. */
function render(template: string, context: unknown): string {
  const at = (path: string) =>
    path
      .trim()
      .split(".")
      .reduce<unknown>(
        (value, key) =>
          (value as Record<string, unknown> | undefined)?.[
            key.replace(/[[\]]/g, "")
          ],
        context,
      );
  const innermost =
    /\{\{#if ([^}]+)\}\}((?:(?!\{\{#if|\{\{\/if)[^])*?)\{\{else\}\}((?:(?!\{\{#if|\{\{\/if)[^])*?)\{\{\/if\}\}/;
  let text = template;
  while (innermost.test(text))
    text = text.replace(innermost, (_all, path: string, yes, no) =>
      at(path) ? yes : no,
    );
  return text.replace(
    /\{\{\s*(?:truncate )?([\w.]+)[^}]*\}\}/g,
    (_all, path) => (at(path) as string | undefined) ?? "",
  );
}
const alertOf = (type: "apn" | "firebase") => {
  const template = JSON.parse(messageNewTemplate(type));
  return (type === "apn" ? template.aps.alert : template.notification) as {
    title: string;
    body: string;
  };
};

describe.each(["apn", "firebase"] as const)("the %s template", (type) => {
  const photo = { attachments: [{ image_url: "https://x/p.jpg" }] };
  const show = (receiver: object, message: object, sender: object = {}) => {
    const { title, body } = alertOf(type);
    const context = { receiver, message, sender };
    return [render(title, context), render(body, context)];
  };

  it("has German for a German reader and today's English for the rest", () => {
    const german = { id: greta, reads_german: true };
    const other = { id: coach };
    expect(show(german, photo)).toEqual([
      "Neue Nachricht",
      "Hat ein Foto geschickt",
    ]);
    expect(show(other, photo)).toEqual(["New message", "Sent a photo"]);
    expect(show(german, {})[1]).toBe("Hat dir eine Nachricht geschickt");
    expect(show(other, {})[1]).toBe("Sent you a message");
  });

  it("never translates the name or the message", () => {
    for (const receiver of [{ reads_german: true }, {}])
      expect(
        show(receiver, { text: "New message at 6?" }, { name: "Ellie" }),
      ).toEqual(["Ellie", "New message at 6?"]);
  });

  it("says nothing of a message about a workout, in either language (PER-262)", () => {
    const about = {
      text: "Cable curl hurts my elbow",
      attachments: [{ title: "Upper B", general_push: true }],
    };
    expect(show({ id: greta, reads_german: true }, about)[1]).toBe(
      "Hat dir eine Nachricht geschickt",
    );
    expect(show({ id: coach }, about)[1]).toBe("Sent you a message");
  });

  it("is exactly today's while German is hidden", () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
    expect(alertOf(type)).toEqual({ title: PUSH_TITLE, body: PUSH_BODY });
    expect(PUSH_TITLE).toBe(
      "{{#if sender.name}}{{ sender.name }}{{else}}New message{{/if}}",
    );
    expect(PUSH_BODY).toBe(
      "{{#if message.attachments.[0].general_push}}Sent you a message{{else}}{{#if message.text}}{{ truncate message.text 150 }}{{else}}{{#if message.attachments.[0].image_url}}Sent a photo{{else}}Sent you a message{{/if}}{{/if}}{{/if}}",
    );
    expect(messageNewTemplate(type)).not.toContain("german");
  });
});
