import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import * as schema from "@persistence/db/schema";
import { TRANSLATION_CONSENT_VERSION } from "@persistence/i18n";
import { asc, eq } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import Elysia from "elysia";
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
 * PER-246, canvas H1–H11: a client agreeing to have what they and one coach
 * write to each other translated. Real Postgres with the shipped migrations and
 * triggers, the real routes and workers. Sign-in, the queues, Claude and Stream
 * are stand-ins: no live call.
 */
const holder = vi.hoisted(() => ({
  db: null as unknown,
  sent: [] as Record<string, string>[],
  queueDown: false,
}));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));
vi.mock("../translationQueues", () => ({
  sendToQueue: async (_name: string, _env: string, item: object) => {
    if (holder.queueDown) throw new Error("sqs is down");
    holder.sent.push(item as Record<string, string>);
  },
}));

import { setStreamClientForTests } from "../../chat/chatChannels";
import german from "../../../../../../packages/i18n/catalogues/de/account.json";
import english from "../../../../../../packages/i18n/catalogues/en/account.json";
import { chatRoutes } from "../../chat/chatHandlers";
import { handleChatTranslationEvent } from "../../chat/chatTranslationWorker";
import { StreamChatClient } from "../../chat/streamClient";
import {
  type FakeMessage,
  FakeStream,
  TEST_STREAM_KEY,
  TEST_STREAM_SECRET,
} from "../../chat/__tests__/fakeStream";
import { chatTranslationRemovalsJob } from "../../coaching/scheduler/jobs/chatTranslationRemovals";
import { resetRateLimits } from "../../leads/rateLimit";
import { endCoachClientRelationship } from "../../relationships/endCoachClientRelationship";
import type { ContentRef } from "../contentTranslationQueue";
import { setContentTranslationQueueForTests } from "../contentTranslationQueue";
import { translatedInto, translationsFor } from "../contentTranslations";
import { translateContent } from "../translateContent";
import {
  CHOICES_PER_MINUTE,
  EARLIER_MESSAGES,
  translationConsentRoutes,
} from "../translationConsentHandler";
import { setTranslatorClientForTests } from "../translator";
import {
  agree,
  CLIENT_TEXT,
  COACH_TEXT,
  CONSENTS,
  drizzleOn,
  emptyDatabase,
  fakeClaude,
  sqlFile,
  truncateAll,
} from "./translationTestKit";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

/** Cora coaches Emma and Mia, Otto coaches Emma too. Coaches write English. */
const cora = randomUUID();
const otto = randomUUID();
const emma = randomUUID();
const mia = randomUUID();
const PAIRS = {
  coraEmma: { relationshipId: randomUUID(), trainerId: cora, clientId: emma },
  coraMia: { relationshipId: randomUUID(), trainerId: cora, clientId: mia },
  ottoEmma: { relationshipId: randomUUID(), trainerId: otto, clientId: emma },
};
type Who = keyof typeof PAIRS;
const ALL = Object.keys(PAIRS) as Who[];
const channelOf = (who: Who) => `coach-${PAIRS[who].relationshipId}`;

/** What the two write to each other, one of each kind, for one pair. */
type Texts = Record<"note" | "brief" | "answers" | "workoutNote", string>;
let texts: Record<Who, Texts>;
let workout: string;

const stream = new FakeStream();
let pg: PGlite;
let db: PgliteDatabase<typeof schema>;
let asked: string[];
let onAsk: () => Promise<unknown> | void;

const app = new Elysia().use(translationConsentRoutes).use(chatRoutes);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
async function call(path: string, user: string | null, body?: object) {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        ...(user ? { authorization: `Bearer ${user}` } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
  return { status: res.status, body: (await res.json()) as Json };
}
const choose = (
  who: Who,
  choice: "agree" | "not_now" | "turn_off",
  {
    user = PAIRS[who].clientId,
    version = TRANSLATION_CONSENT_VERSION,
    source = "chat",
  } = {},
) =>
  call(
    `/clients/me/relationships/${PAIRS[who].relationshipId}/translation-consent`,
    user,
    { choice, version, source },
  );
const consents = async (user: string) =>
  (await call("/translation-consents", user)).body.data as Json[];
const stateFor = async (who: Who, user = PAIRS[who].clientId) =>
  (await consents(user)).find(
    (c) => c.relationshipId === PAIRS[who].relationshipId,
  )?.state;
const history = () =>
  db
    .select()
    .from(schema.translationConsents)
    .orderBy(asc(schema.translationConsents.id));
const actions = async () => (await history()).map((h) => h.action);
const insert = (table: PgTable, values: object | object[]) =>
  db.insert(table).values(values as never);

const chatWork = (item: object) =>
  handleChatTranslationEvent({
    Records: [{ body: JSON.stringify(item) }],
  } as never);
/** Run what is on the chat queue. */
async function drain() {
  while (holder.sent.length > 0) await chatWork(holder.sent.shift()!);
}
const write = (who: Who, id: string, from: "trainerId" | "clientId") => {
  const m: FakeMessage = {
    id,
    text: from === "clientId" ? `Knie tut weh ${id}` : `Rest it ${id}`,
    userId: PAIRS[who][from],
  };
  stream.channels.get(channelOf(who))!.messages.push(m);
  return m;
};
const translated = (m: FakeMessage) => !!m.extra?.translation;
const listed = () => db.select().from(schema.chatTranslations);

/** Translate everything the pair wrote, as if each had just read it. */
async function translateAll(who: Who) {
  const { trainerId, clientId } = PAIRS[who];
  const t = texts[who];
  const forClient: ContentRef[] = [
    { entity: "nutrition_plan_assignment", id: t.note },
    { entity: "notification", id: t.brief },
  ];
  const forCoach: ContentRef[] = [
    { entity: "coach_form_response", id: t.answers },
    { entity: "coach_event", id: t.workoutNote },
  ];
  await translateContent({ readerId: clientId, items: forClient });
  await translateContent({ readerId: trainerId, items: forCoach });
}
const stored = async (who: Who) => {
  const mine = new Set(Object.values(texts[who]));
  return (await db.select().from(schema.contentTranslations))
    .filter((r) => mine.has(r.entityId))
    .map((r) => r.entityType)
    .toSorted();
};
const FOUR = [
  "coach_event",
  "coach_form_response",
  "notification",
  "nutrition_plan_assignment",
];

const speaks = (userId: string, language: string) =>
  db
    .update(schema.profiles)
    .set({ language })
    .where(eq(schema.profiles.id, userId));
const later = (minutes: number) =>
  pg.exec(
    `update chat_translations set saved_at = saved_at - interval '${minutes} minutes'`,
  );
const sweep = () =>
  chatTranslationRemovalsJob.run({ now: new Date() } as never);

beforeAll(async () => {
  pg = await emptyDatabase();
  for (const name of [COACH_TEXT, CLIENT_TEXT])
    await pg.exec(sqlFile("migrations", name));
  // Forward twice, back twice, and forward again.
  await pg.exec(sqlFile("migrations", CONSENTS));
  await pg.exec(sqlFile("migrations", CONSENTS));
  await pg.exec(sqlFile("rollbacks", CONSENTS));
  await pg.exec(sqlFile("rollbacks", CONSENTS));
  const { rows } = await pg.query(
    "select 1 from pg_tables where tablename in ('translation_consents', 'chat_translations') union all select 1 from pg_proc where proname in ('keep_translation_consents', 'forget_agreed_translations', 'end_translation_consent')",
  );
  expect(rows).toEqual([]);
  await pg.exec(sqlFile("migrations", CONSENTS));
  db = drizzleOn(pg);
  holder.db = db;
});
afterAll(async () => {
  setStreamClientForTests(undefined);
  setTranslatorClientForTests(undefined);
  setContentTranslationQueueForTests(undefined);
  await pg.close();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
beforeEach(async () => {
  vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
  vi.stubEnv("TRANSLATION_ENABLED", "1");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
  vi.stubEnv("STREAM_API_KEY", TEST_STREAM_KEY);
  vi.stubEnv("STREAM_API_SECRET", TEST_STREAM_SECRET);
  for (const level of ["log", "warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
  holder.sent = [];
  holder.queueDown = false;
  asked = [];
  onAsk = () => {};
  resetRateLimits();
  setContentTranslationQueueForTests({ send: async () => {} });
  const claude = fakeClaude((text) => ({
    source: /Knie/.test(text) ? "de" : "en",
    text: `T(${text})`,
  }));
  setTranslatorClientForTests({
    messages: {
      create: async (...args) => {
        const content = (args[0] as { messages: { content: string }[] })
          .messages[0]!.content;
        asked.push(content.split("\n").slice(1, -1).join("\n"));
        await onAsk();
        return claude.messages.create(...args);
      },
    },
  });
  stream.reset();
  setStreamClientForTests(
    new StreamChatClient(
      { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
      stream.fetch,
    ),
  );
  await truncateAll(pg);
  await insert(schema.profiles, [
    { id: cora, fullName: "Cora Hill", language: "en" },
    { id: otto, fullName: "Otto West", language: "en" },
    { id: emma, fullName: "Emma", language: "de" },
    { id: mia, fullName: "Mia", language: "de" },
  ]);
  workout = randomUUID();
  await insert(schema.workouts, {
    id: workout,
    name: "Leg day",
    createdBy: cora,
    visibility: "private",
  });
  texts = {} as typeof texts;
  for (const who of ALL) {
    const { relationshipId, trainerId, clientId } = PAIRS[who];
    await insert(schema.ptClientRelationships, {
      id: relationshipId,
      trainerId,
      clientId,
      status: "active",
      isAiTrainer: false,
      activatedAt: new Date("2026-01-01"),
    });
    await insert(schema.coachDataSharingAreas, {
      relationshipId,
      trainerId,
      clientId,
      workouts: true,
      food: true,
      body: true,
      habits: true,
      photos: true,
      sleep: false,
    });
    await insert(schema.chatChannels, {
      relationshipId,
      streamChannelType: "coaching",
      streamChannelId: channelOf(who),
      trainerId,
      clientId,
      state: "active",
    });
    stream.channelTypes.set("coaching", { grants: {} });
    stream.channels.set(channelOf(who), {
      createdBy: trainerId,
      members: new Set([trainerId, clientId]),
      frozen: false,
      messages: [],
    });
    const t: Texts = {
      note: randomUUID(),
      brief: randomUUID(),
      answers: randomUUID(),
      workoutNote: randomUUID(),
    };
    texts[who] = t;
    const planId = randomUUID();
    await insert(schema.nutritionPlans, {
      id: planId,
      ownerId: trainerId,
      name: "Build",
    });
    await insert(schema.nutritionPlanAssignments, {
      id: t.note,
      planId,
      trainerId,
      clientId,
      note: `Mind the knee ${who}`,
    });
    await insert(schema.notifications, {
      id: t.brief,
      userId: clientId,
      type: "coach_brief",
      title: "Brief",
      message: `Easy week ${who}`,
      data: { trainerId },
    });
    const formId = randomUUID();
    const versionId = randomUUID();
    const requestId = randomUUID();
    await insert(schema.coachForms, { id: formId, trainerId, title: "Week" });
    await insert(schema.coachFormVersions, {
      id: versionId,
      formId,
      version: 1,
      questions: [
        { id: "q", type: "long_text", prompt: "How was it?", required: true },
      ],
    });
    await insert(schema.coachFormRequests, {
      id: requestId,
      trainerId,
      clientId,
      relationshipId,
      formId,
      formVersionId: versionId,
      trigger: "weekly",
      periodKey: "2026-W50",
      sentAt: new Date("2026-12-10"),
      status: "completed",
    });
    await insert(schema.coachFormResponses, {
      id: t.answers,
      requestId,
      clientId,
      answers: { q: `Knie tut weh ${who}` },
    });
    const sessionId = randomUUID();
    await insert(schema.workoutSessions, {
      id: sessionId,
      userId: clientId,
      name: "Beintag",
      status: "completed",
      userNotes: `Knie gezwickt ${who}`,
    });
    await insert(schema.coachEvents, {
      id: t.workoutNote,
      trainerId,
      clientId,
      relationshipId,
      kind: "workout_completed",
      entityType: "workout_session",
      entityId: sessionId,
      payload: { sessionId, note: `Knie gezwickt ${who}` },
      dedupeKey: sessionId,
    });
  }
});

describe("without the client's agreement", () => {
  const nothingFor = async (who: Who) => {
    asked = [];
    const mine = write(who, `c-${who}`, "clientId");
    const theirs = write(who, `t-${who}`, "trainerId");
    await translateAll(who);
    for (const m of [mine, theirs]) {
      expect(await chatWork({ messageId: m.id })).toEqual({
        status: "not_found",
      });
      const again = await call(
        `/chat/channels/${channelOf(who)}/messages/${m.id}/translation`,
        PAIRS[who].clientId,
        {},
      );
      expect(again.status).toBe(404);
      expect(translated(m)).toBe(false);
    }
    expect(asked).toEqual([]);
    expect(await stored(who)).toEqual([]);
    expect(await listed()).toEqual([]);
  };

  it("nothing either of them wrote is sent, in chat, notes or forms", async () => {
    await nothingFor("coraEmma");
  });

  it.each(["not_now", "turn_off"] as const)(
    "nor after they chose %s",
    async (choice) => {
      if (choice === "turn_off") await agree(db, PAIRS.coraEmma);
      expect((await choose("coraEmma", choice)).status).toBe(200);
      holder.sent = [];
      await nothingFor("coraEmma");
    },
  );

  it("theirs for another coach, or another client's, never counts", async () => {
    await choose("coraEmma", "agree");
    holder.sent = [];
    await nothingFor("ottoEmma");
    await nothingFor("coraMia");
    await translateAll("coraEmma");
    expect(await stored("coraEmma")).toEqual(FOUR);
  });

  it("an agreement to data sharing doesn't count either", async () => {
    await insert(schema.dataSharingConsents, {
      ...PAIRS.coraEmma,
      action: "grant",
      consentVersion: "v2-2026-12",
      source: "client_update",
    });
    await nothingFor("coraEmma");
  });

  it("what the coach reuses is still translated", async () => {
    await translateContent({
      readerId: emma,
      items: [{ entity: "workout", id: workout }],
    });
    expect(asked).toEqual(["Leg day"]);
    const t = await translationsFor(emma, [
      { entity: "workout", id: workout, trainerId: cora, texts: ["Leg day"] },
    ]);
    expect(t.one(workout, "Leg day")?.text).toBe("T(Leg day)");
  });

  it("a reader isn't shown a translation, and nothing is queued", async () => {
    await agree(db, PAIRS.coraEmma);
    await translateAll("coraEmma");
    const { note } = texts.coraEmma;
    const read = async () => {
      const queued: unknown[] = [];
      setContentTranslationQueueForTests({
        send: async (job) => void queued.push(job),
      });
      const t = await translationsFor(emma, [
        {
          entity: "nutrition_plan_assignment",
          id: note,
          trainerId: cora,
          texts: ["Mind the knee coraEmma"],
        },
      ]);
      return { shown: t.one(note, "Mind the knee coraEmma")?.text, queued };
    };
    expect(await read()).toEqual({
      shown: "T(Mind the knee coraEmma)",
      queued: [],
    });
    // An older wording, with the translation still there.
    await pg.exec(
      "alter table translation_consents disable trigger user; update translation_consents set consent_version = 'older'; alter table translation_consents enable trigger user;",
    );
    expect(await read()).toEqual({ shown: undefined, queued: [] });
  });
});

describe("agreeing", () => {
  it("is kept with its version, source and time, for that coach only", async () => {
    const res = await choose("coraEmma", "agree", { source: "form" });
    expect(res.status).toBe(200);
    expect(await history()).toEqual([
      {
        id: expect.any(Number),
        ...PAIRS.coraEmma,
        action: "grant",
        consentVersion: TRANSLATION_CONSENT_VERSION,
        source: "form",
        createdAt: expect.any(Date),
      },
    ]);
    expect(res.body.data).toEqual(await consents(emma));
    expect(res.body.data).toEqual([
      {
        relationshipId: PAIRS.coraEmma.relationshipId,
        role: "client",
        other: { id: cora, name: "Cora Hill", language: "en" },
        differs: true,
        state: "on",
        since: (await history())[0]!.createdAt.toISOString(),
      },
      expect.objectContaining({
        relationshipId: PAIRS.ottoEmma.relationshipId,
        state: "ask",
        since: null,
      }),
    ]);
  });

  it("translates the messages already in the chat, and no other chat's", async () => {
    const before = [
      write("coraEmma", "m1", "clientId"),
      write("coraEmma", "m2", "trainerId"),
    ];
    const emoji = write("coraEmma", "m3", "clientId");
    emoji.text = "💪";
    const elsewhere = write("ottoEmma", "m4", "clientId");
    await choose("coraEmma", "agree");
    expect(holder.sent).toEqual([{ messageId: "m1" }, { messageId: "m2" }]);
    await drain();
    expect(before.map(translated)).toEqual([true, true]);
    expect(translated(elsewhere)).toBe(false);
  });

  it("translates as many of them as the consent sheet says, and no more", async () => {
    const all = Array.from({ length: EARLIER_MESSAGES + 1 }, (_, i) => {
      write("coraEmma", `old-${i}`, "clientId");
      return { messageId: `old-${i}` };
    });
    await choose("coraEmma", "agree");
    expect(holder.sent).toEqual(all.slice(1));
    for (const text of [english, german])
      expect(text.translationConsent.sheet.what.match(/\d+/g)).toEqual([
        String(EARLIER_MESSAGES),
      ]);
  });

  it("is saved even when Stream can't be read", async () => {
    stream.down = true;
    expect((await choose("coraEmma", "agree")).status).toBe(200);
    expect(await stateFor("coraEmma")).toBe("on");
  });

  it("is only added once", async () => {
    await choose("coraEmma", "agree");
    await choose("coraEmma", "agree");
    expect(await actions()).toEqual(["grant"]);
  });

  it("is undone by Not now, when the phone never heard it was saved", async () => {
    await choose("coraEmma", "agree");
    for (let i = 0; i < 2; i++) await choose("coraEmma", "not_now");
    expect(await actions()).toEqual(["grant", "withdraw"]);
    expect(await stateFor("coraEmma")).toBe("off");
    await translateAll("coraEmma");
    expect(asked).toEqual([]);
  });

  it("is refused for other wording than ours now", async () => {
    const res = await choose("coraEmma", "agree", { version: "older" });
    expect(res).toMatchObject({
      status: 409,
      body: { code: "consent_wording_changed" },
    });
    expect(await history()).toEqual([]);
  });

  it.each(["agree", "not_now", "turn_off"] as const)(
    "a coach can't choose %s for their client",
    async (choice) => {
      await agree(db, PAIRS.coraMia);
      const res = await choose("coraMia", choice, { user: cora });
      expect(res).toMatchObject({ status: 403, body: { code: "client_only" } });
      expect(await actions()).toEqual(["grant"]);
    },
  );

  it("nor can anyone else, who learns nothing", async () => {
    expect((await choose("coraMia", "agree", { user: emma })).status).toBe(404);
    expect((await choose("coraMia", "agree", { user: otto })).status).toBe(404);
    const path = `/clients/me/relationships/${randomUUID()}/translation-consent`;
    const body = { choice: "agree", version: "v", source: "chat" };
    expect((await call(path, emma, body)).status).toBe(404);
    expect((await call(path, null, body)).status).toBe(401);
    expect((await call("/translation-consents", null)).status).toBe(401);
    expect(await history()).toEqual([]);
  });

  it("limits how often it can change", async () => {
    for (let i = 0; i < CHOICES_PER_MINUTE; i++)
      await choose("coraEmma", "not_now");
    expect((await choose("coraEmma", "agree")).status).toBe(429);
  });

  it("can't be changed afterwards, only added to", async () => {
    await agree(db, PAIRS.coraEmma);
    await expect(
      pg.exec("update translation_consents set action = 'withdraw'"),
    ).rejects.toThrow("append-only");
  });
});

describe("who is asked", () => {
  it("the client until they answer, and never again after Not now", async () => {
    expect(await stateFor("coraEmma")).toBe("ask");
    await choose("coraEmma", "not_now");
    expect(await stateFor("coraEmma")).toBe("off");
    expect(await stateFor("ottoEmma")).toBe("ask");
  });

  it("the coach is told on or off, and not that the client was asked", async () => {
    expect(await stateFor("coraEmma", cora)).toBe("off");
    await choose("coraEmma", "not_now");
    expect(await stateFor("coraEmma", cora)).toBe("off");
    await choose("coraEmma", "agree");
    expect(await consents(cora)).toEqual([
      expect.objectContaining({
        role: "coach",
        other: { id: emma, name: "Emma", language: "de" },
        state: "on",
        since: null,
      }),
      expect.objectContaining({ state: "off", since: null }),
    ]);
  });

  it("again when the wording has changed", async () => {
    for (const action of ["grant", "decline"] as const) {
      await agree(db, PAIRS.coraEmma, { action, consentVersion: "older" });
      expect(await stateFor("coraEmma")).toBe("ask");
      await translateAll("coraEmma");
      expect(asked).toEqual([]);
    }
    await choose("coraEmma", "agree");
    expect(await stateFor("coraEmma")).toBe("on");
  });

  it("nobody while both use one language, but it can still be turned off", async () => {
    await agree(db, PAIRS.coraEmma);
    await speaks(emma, "en");
    expect(await consents(emma)).toEqual([
      expect.objectContaining({ differs: false, state: "on" }),
    ]);
    await choose("coraEmma", "turn_off");
    expect(await consents(emma)).toEqual([]);
  });

  it("nobody while translation is switched off, and nobody can agree", async () => {
    await agree(db, PAIRS.coraEmma);
    vi.stubEnv("TRANSLATION_ENABLED", "");
    expect(await consents(emma)).toEqual([]);
    expect(await consents(cora)).toEqual([]);
    expect(await choose("ottoEmma", "agree")).toMatchObject({
      status: 503,
      body: { code: "translation_not_available" },
    });
    // A no still counts, also one that was waiting on the phone.
    for (const [who, no] of [
      ["ottoEmma", "not_now"],
      ["coraEmma", "turn_off"],
    ] as const)
      expect(await choose(who, no)).toEqual({
        status: 200,
        body: { data: [] },
      });
    expect(await actions()).toEqual(["grant", "decline", "withdraw"]);
  });

  it.each(["not_now", "turn_off"] as const)(
    "nobody again after %s from an app with older wording",
    async (no) => {
      const res = await choose("coraEmma", no, { version: "older" });
      expect(res.status).toBe(200);
      expect(await stateFor("coraEmma")).toBe("off");
    },
  );

  it("nobody while German isn't released on the stage", async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
    expect(await consents(emma)).toEqual([]);
  });

  it("nobody about an account set for deletion", async () => {
    await db
      .update(schema.profiles)
      .set({ deletedAt: new Date() })
      .where(eq(schema.profiles.id, otto));
    expect((await consents(emma)).map((c) => c.other.id)).toEqual([cora]);
  });
});

describe("turning it off", () => {
  beforeEach(async () => {
    for (const who of ALL) {
      await agree(db, PAIRS[who]);
      await translateAll(who);
    }
  });

  it("deletes them too when they agreed to older wording", async () => {
    await pg.exec(
      "alter table translation_consents disable trigger user; update translation_consents set consent_version = 'older'; alter table translation_consents enable trigger user;",
    );
    await choose("coraEmma", "turn_off", { version: "older" });
    expect(await stored("coraEmma")).toEqual([]);
    expect(await stored("ottoEmma")).toEqual(FOUR);
    expect(await stateFor("coraEmma")).toBe("off");
  });

  it("deletes what was translated for that coach, and nothing else", async () => {
    await translateContent({
      readerId: emma,
      items: [{ entity: "workout", id: workout }],
    });
    for (const who of ALL) expect(await stored(who)).toEqual(FOUR);
    expect((await choose("coraEmma", "turn_off")).status).toBe(200);
    expect(await stored("coraEmma")).toEqual([]);
    expect(await stored("ottoEmma")).toEqual(FOUR);
    expect(await stored("coraMia")).toEqual(FOUR);
    const kinds = await db.select().from(schema.contentTranslations);
    expect(kinds.some((k) => k.entityType === "workout")).toBe(true);
  });

  it("tells an app that keeps a list to read it again, both ways", async () => {
    const on = await translatedInto(emma);
    expect(on.translatedInto).toMatch(/^de:\d+-\d+$/);
    await choose("coraEmma", "turn_off");
    const off = await translatedInto(emma);
    expect(off.translatedInto).toMatch(/^de:\d+$/);
    await choose("ottoEmma", "turn_off");
    expect(await translatedInto(emma)).toEqual({ translatedInto: "de" });
    await choose("coraEmma", "agree");
    expect(await translatedInto(emma)).not.toEqual(on);
  });

  it("while Claude is working on a note or an answer: it isn't saved, and the rest isn't sent", async () => {
    await pg.exec("delete from content_translations");
    asked = [];
    onAsk = async () => {
      onAsk = () => {};
      await choose("coraEmma", "turn_off");
    };
    await translateAll("coraEmma");
    expect(asked).toHaveLength(1);
    expect(await stored("coraEmma")).toEqual([]);
  });

  it("between two batches of a long form: the next batch isn't sent", async () => {
    const answers = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [`q${i}`, `Knie Nummer ${i}`]),
    );
    const [r] = await db
      .select()
      .from(schema.coachFormResponses)
      .where(eq(schema.coachFormResponses.id, texts.coraEmma.answers));
    const [q] = await db
      .select()
      .from(schema.coachFormRequests)
      .where(eq(schema.coachFormRequests.id, r!.requestId));
    await db
      .update(schema.coachFormVersions)
      .set({
        questions: Object.keys(answers).map((id) => ({
          id,
          type: "short_text",
          prompt: id,
          required: false,
        })) as never,
      })
      .where(eq(schema.coachFormVersions.id, q!.formVersionId));
    await db
      .update(schema.coachFormResponses)
      .set({ answers })
      .where(eq(schema.coachFormResponses.id, r!.id));
    asked = [];
    onAsk = async () => {
      if (asked.length === 8) await choose("coraEmma", "turn_off");
    };
    await translateContent({
      readerId: cora,
      items: [{ entity: "coach_form_response", id: r!.id }],
    });
    expect(asked).toHaveLength(8);
    expect(await stored("coraEmma")).toEqual([]);
  });

  describe("in chat", () => {
    const other = { color: "red" };
    let mine: FakeMessage;
    let theirs: FakeMessage;
    let elsewhere: FakeMessage;
    beforeEach(async () => {
      mine = write("coraEmma", "m1", "clientId");
      mine.extra = { ...other };
      theirs = write("coraEmma", "m2", "trainerId");
      elsewhere = write("ottoEmma", "m3", "clientId");
      for (const m of [mine, theirs, elsewhere])
        await chatWork({ messageId: m.id });
      expect([mine, theirs, elsewhere].map(translated)).toEqual([
        true,
        true,
        true,
      ]);
      await later(5);
    });

    it("takes translations off both people's messages, and nothing else", async () => {
      await choose("coraEmma", "turn_off");
      expect(holder.sent).toEqual([
        { removeFor: PAIRS.coraEmma.relationshipId },
      ]);
      await drain();
      expect(mine).toMatchObject({ text: "Knie tut weh m1", extra: other });
      expect(translated(theirs)).toBe(false);
      expect(translated(elsewhere)).toBe(true);
      expect((await listed()).map((l) => l.messageId)).toEqual(["m3"]);
    });

    it("tries again when Stream fails, first from the queue, then every 15 minutes", async () => {
      await choose("coraEmma", "turn_off");
      const [item] = holder.sent;
      stream.failOn(/PUT/, 2);
      await expect(chatWork(item!)).rejects.toThrow("not removed yet: 2");
      expect([mine, theirs].map(translated)).toEqual([true, true]);
      // Still switched off for them meanwhile, whatever Stream holds.
      expect(await stateFor("coraEmma")).toBe("off");
      stream.failOn(/PUT.*m1/, 1);
      expect(await sweep()).toEqual({ removed: 1, failed: 1 });
      expect(await sweep()).toEqual({ removed: 1, failed: 0 });
      expect([mine, theirs].map(translated)).toEqual([false, false]);
      expect(await sweep()).toEqual({ removed: 0, failed: 0 });
      expect((await listed()).map((l) => l.messageId)).toEqual(["m3"]);
    });

    it("still happens when it can't be queued, and with translation switched off", async () => {
      holder.queueDown = true;
      expect((await choose("coraEmma", "turn_off")).status).toBe(200);
      vi.stubEnv("TRANSLATION_ENABLED", "");
      await sweep();
      expect([mine, theirs].map(translated)).toEqual([false, false]);
    });

    it("waits for a day when chat isn't set up", async () => {
      await choose("coraEmma", "turn_off");
      setStreamClientForTests(null);
      expect(await sweep()).toEqual({ removed: 0, failed: 0 });
      expect(await chatWork(holder.sent[0]!)).toEqual({
        status: "not_available",
      });
      expect(await listed()).toHaveLength(3);
    });

    it("agreeing again translates them again", async () => {
      await choose("coraEmma", "turn_off");
      await drain();
      await choose("coraEmma", "agree");
      await drain();
      expect([mine, theirs].map(translated)).toEqual([true, true]);
      await sweep();
      expect([mine, theirs].map(translated)).toEqual([true, true]);
    });

    it("agreeing again before they were removed translates them once more, and only once", async () => {
      await choose("coraEmma", "turn_off");
      holder.sent = [];
      asked = [];
      await choose("coraEmma", "agree");
      await drain();
      await later(5);
      await sweep();
      expect([mine, theirs].map(translated)).toEqual([true, true]);
      expect(asked).toHaveLength(2);
      // From now on they are known to be there.
      await chatWork({ messageId: "m1" });
      expect(asked).toHaveLength(2);
    });

    describe("off and on again while a removal runs", () => {
      beforeEach(async () => {
        await choose("coraEmma", "turn_off");
        holder.sent = [];
        asked = [];
      });
      const inStep = async () => {
        for (const m of [mine, theirs]) {
          const row = (await listed()).find((l) => l.messageId === m.id);
          expect(translated(m)).toBe(!!row && !row.removeAt);
        }
      };

      it("a message kept before the removal reaches it isn't cleared", async () => {
        const run = db.transaction.bind(db);
        // The removal has read its list, and is about to start on both.
        let agreed: Promise<void> | undefined;
        const agreeFirst: typeof db.transaction = async (...args) => {
          await (agreed ??= choose("coraEmma", "agree").then(drain));
          return run(...args);
        };
        vi.spyOn(db, "transaction")
          .mockImplementationOnce(agreeFirst)
          .mockImplementationOnce(agreeFirst);
        expect(await sweep()).toEqual({ removed: 0, failed: 0 });
        expect([mine, theirs].map(translated)).toEqual([true, true]);
        await inStep();
      });

      it.each([
        ["and let go of", 5],
        ["and still listed", 0],
      ])(
        "a message cleared after the worker read it, %s, is translated again",
        async (_, savedMinutesAgo) => {
          await pg.exec("update chat_translations set saved_at = now()");
          await later(savedMinutesAgo);
          await choose("coraEmma", "agree");
          let raced = false;
          setStreamClientForTests(
            new StreamChatClient(
              { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
              async (url, init) => {
                const answer = await stream.fetch(url, init);
                if (init.method === "GET" && url.includes("/m1") && !raced) {
                  raced = true;
                  expect(translated(mine)).toBe(true);
                  expect(await sweep()).toEqual({ removed: 2, failed: 0 });
                  expect(translated(mine)).toBe(false);
                }
                return answer;
              },
            ),
          );
          await drain();
          expect(raced).toBe(true);
          expect(asked).toHaveLength(2);
          expect([mine, theirs].map(translated)).toEqual([true, true]);
          await inStep();
          await later(5);
          await sweep();
          expect([mine, theirs].map(translated)).toEqual([true, true]);
        },
      );

      it("a clear that timed out here and lands later doesn't lose it", async () => {
        stream.failOn(/PUT/, 2);
        expect(await sweep()).toEqual({ removed: 0, failed: 2 });
        await choose("coraEmma", "agree");
        // Stream gets to it only now, after the worker has read the message.
        onAsk = () => {
          if (asked.length > 1) return;
          for (const m of [mine, theirs]) delete m.extra!.translation;
        };
        await drain();
        expect([mine, theirs].map(translated)).toEqual([true, true]);
        await inStep();
      });

      it("off again while it is translated once more: nothing is saved", async () => {
        await choose("coraEmma", "agree");
        holder.sent = [];
        const calls = stream.calls.length;
        onAsk = () => choose("coraEmma", "turn_off");
        expect(await chatWork({ messageId: "m1" })).toEqual({
          status: "not_found",
        });
        expect(stream.calls.slice(calls).map((c) => c.method)).toEqual([
          "GET",
          "GET",
        ]);
        await drain();
        expect([mine, theirs].map(translated)).toEqual([false, false]);
      });

      it.each([
        ["deleted", { deleted_at: "2026-12-24T10:00:00Z" }, "not_found"],
        ["edited", {}, "changed"],
      ])(
        "a message %s meanwhile: nothing is saved",
        async (_, extra, status) => {
          await choose("coraEmma", "agree");
          holder.sent = [];
          let reads = 0;
          setStreamClientForTests(
            new StreamChatClient(
              { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
              async (url, init) => {
                if (init.method === "GET" && ++reads === 2) {
                  mine.extra = { ...mine.extra, ...extra };
                  if (status === "changed") mine.text = "Knie ist besser";
                }
                return stream.fetch(url, init);
              },
            ),
          );
          expect(await chatWork({ messageId: "m1" })).toEqual({ status });
          expect(asked).toHaveLength(1);
          expect(stream.calls.at(-1)!.method).toBe("GET");
        },
      );
    });

    it("while Claude is working: nothing is saved", async () => {
      const m = write("coraEmma", "m9", "clientId");
      onAsk = () => choose("coraEmma", "turn_off");
      expect(await chatWork({ messageId: "m9" })).toEqual({
        status: "not_found",
      });
      expect(translated(m)).toBe(false);
      expect((await listed()).some((l) => l.messageId === "m9")).toBe(false);
    });

    it("while it is being read from Stream for Try again: nothing is sent", async () => {
      write("coraEmma", "m9", "clientId");
      asked = [];
      setStreamClientForTests(
        new StreamChatClient(
          { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
          async (url, init) => {
            if (init.method === "GET") await choose("coraEmma", "turn_off");
            return stream.fetch(url, init);
          },
        ),
      );
      const res = await call(
        `/chat/channels/${channelOf("coraEmma")}/messages/m9/translation`,
        cora,
        {},
      );
      expect(res.status).toBe(404);
      expect(asked).toEqual([]);
    });

    it("while Stream is saving it, after the removal already ran: it is taken off again", async () => {
      const m = write("coraEmma", "m9", "clientId");
      setStreamClientForTests(
        new StreamChatClient(
          { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
          async (url, init) => {
            if ((init.body as string | undefined)?.includes('"set"')) {
              await choose("coraEmma", "turn_off");
              await sweep();
              // The worst case: the list has already let go of it.
              await pg.exec("delete from chat_translations");
              // And Stream won't take the first removal.
              stream.failOn(/PUT.*m9/, 0);
              const res = await stream.fetch(url, init);
              stream.failOn(/PUT.*m9/, 1);
              return res;
            }
            return stream.fetch(url, init);
          },
        ),
      );
      await expect(chatWork({ messageId: "m9" })).rejects.toThrow(
        "will be retried",
      );
      expect(translated(m)).toBe(true);
      await sweep();
      expect(translated(m)).toBe(false);
      // Saved a moment ago, so it is looked at once more before it is let go.
      expect(await listed()).toHaveLength(1);
      await later(5);
      await sweep();
      expect(await listed()).toEqual([]);
    });

    it("ending coaching does the same, and starting again asks again", async () => {
      await endCoachClientRelationship({
        trainerId: cora,
        clientId: emma,
        initiatedBy: "trainer",
      });
      expect(await stored("coraEmma")).toEqual([]);
      const last = (await history()).at(-1);
      expect(last).toMatchObject({
        ...PAIRS.coraEmma,
        action: "end",
        source: "coaching_ended",
      });
      await sweep();
      expect([mine, theirs].map(translated)).toEqual([false, false]);
      expect(translated(elsewhere)).toBe(true);
      expect((await choose("coraEmma", "agree")).status).toBe(404);

      // The same coach again uses the same row.
      await db
        .update(schema.ptClientRelationships)
        .set({ status: "active" })
        .where(
          eq(schema.ptClientRelationships.id, PAIRS.coraEmma.relationshipId),
        );
      expect(await stateFor("coraEmma")).toBe("ask");
      asked = [];
      await chatWork({ messageId: "m1" });
      expect(asked).toEqual([]);
      expect(await stateFor("ottoEmma")).toBe("on");
    });
  });
});

it("ending coaching adds nothing for a client who was never asked", async () => {
  await endCoachClientRelationship({
    trainerId: cora,
    clientId: emma,
    initiatedBy: "client",
  });
  expect(await history()).toEqual([]);
});

it("the history goes with the account", async () => {
  for (const who of ALL) await agree(db, PAIRS[who]);
  await pg.exec(`delete from profiles where id = '${emma}'`);
  expect((await history()).map((h) => h.clientId)).toEqual([mia]);
});
