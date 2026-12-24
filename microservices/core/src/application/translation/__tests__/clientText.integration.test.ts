import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import * as schema from "@persistence/db/schema";
import { and, eq } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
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
 * PER-246: what a client writes, read by their coach in the coach's language.
 * Real Postgres with the shipped migrations and triggers, the real routes and
 * worker. Only sign-in, the queue and Claude are stand-ins: no live call.
 */
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));

import { AccountRepository } from "../../account/accountRepository";
import { coachNotificationsRoutes } from "../../coaching/events/coachNotificationsHandlers";
import { coachFormsRoutes } from "../../coaching/forms/formsHandlers";
import { resetRateLimits } from "../../leads/rateLimit";
import { endCoachClientRelationship } from "../../relationships/endCoachClientRelationship";
import {
  type SharingAreas,
  writeSharingAreas,
} from "../../relationships/sharingAreas";
import { loadOriginals } from "../contentOriginals";
import {
  type ContentTranslationJob,
  setContentTranslationQueueForTests,
} from "../contentTranslationQueue";
import { clientTextTranslationsFor } from "../contentTranslations";
import { handleContentTranslationEvent } from "../contentTranslationWorker";
import { typedAnswers } from "../formTexts";
import { CONTENT_TRANSLATION_ENDPOINT, DAILY_LIMIT } from "../translateContent";
import { translationReportRoutes } from "../translationReportHandler";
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

/** Cora coaches Emma, Otto coaches Ella. Coaches read English; clients write German. */
const cora = randomUUID();
const otto = randomUUID();
const emma = randomUUID();
const ella = randomUUID();
const rel = { emma: randomUUID(), ella: randomUUID() };
const CLIENTS = [
  { name: "emma", coach: cora, client: emma, relationship: rel.emma },
  { name: "ella", coach: otto, client: ella, relationship: rel.ella },
] as const;
const form = { [cora]: randomUUID(), [otto]: randomUUID() };
const version = { [cora]: randomUUID(), [otto]: randomUUID() };
const response = { emma: randomUUID(), ella: randomUUID() };
const request = { emma: randomUUID(), ella: randomUUID() };
const session = { emma: randomUUID(), ella: randomUUID() };
const event = { emma: randomUUID(), ella: randomUUID() };

const QUESTIONS = [
  { id: "short", type: "short_text", prompt: "Sleep?", required: true },
  { id: "long", type: "long_text", prompt: "How was it?", required: true },
  {
    id: "pain",
    type: "yes_no",
    prompt: "Any pain?",
    required: true,
    detailsIfYes: true,
  },
  { id: "consent", type: "yes_no", prompt: "I agree", required: true },
  {
    id: "one",
    type: "single_choice",
    prompt: "Mood",
    required: true,
    options: ["Gut", "Schlecht"],
  },
  {
    id: "many",
    type: "multiple_choice",
    prompt: "Days",
    required: true,
    options: ["Montag", "Freitag"],
  },
  { id: "kg", type: "number", prompt: "Weight", required: false },
  { id: "photo", type: "photo", prompt: "Photo", required: false },
];
const answersOf = (who: string) => ({
  short: `Schlecht geschlafen ${who}`,
  long: `Knie tut weh ${who}`,
  pain: { value: true, details: `Linkes Knie ${who}` },
  consent: true,
  one: "Gut",
  many: ["Montag"],
  kg: 61,
  photo: { mediaId: "Fotonummer" },
});
const noteOf = (who: string) => `Rücken gezwickt ${who}`;
const ALL: SharingAreas = {
  workouts: true,
  food: true,
  body: true,
  habits: true,
  photos: true,
  sleep: false,
};

let pg: PGlite;
let db: PgliteDatabase<typeof schema>;
let jobs: ContentTranslationJob[];
let asked: string[];
let logged: string[];
let claude: (text: string) => { source: string; text: string };

const app = new Elysia()
  .use(coachFormsRoutes)
  .use(coachNotificationsRoutes)
  .use(translationReportRoutes);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
async function call(path: string, user: string, method = "GET", body?: object) {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        authorization: `Bearer ${user}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
  const raw = await res.text();
  return { status: res.status, body: (raw ? JSON.parse(raw) : null) as Json };
}
const answersPath = (client: string) =>
  `/trainers/me/clients/${client}/form-responses`;
const FEED = "/trainers/me/notifications";
const work = (job: ContentTranslationJob) =>
  handleContentTranslationEvent({
    Records: [{ body: JSON.stringify(job) }],
  } as never);
async function drain() {
  while (jobs.length > 0) await work(jobs.shift()!);
}
/** What a coach sees once the queue has caught up. */
async function read(path: string, user: string) {
  await call(path, user);
  await drain();
  return call(path, user);
}
/** Everything both coaches read, translated. */
async function translateAll() {
  for (const { coach, client } of CLIENTS) {
    await read(answersPath(client), coach);
    await read(FEED, coach);
  }
}
const rows = () => db.select().from(schema.contentTranslations);
const kindsFor = async (who: "emma" | "ella") =>
  (await rows())
    .filter((r) => r.entityId === response[who] || r.entityId === event[who])
    .map((r) => r.entityType)
    .toSorted();
const BOTH = [
  "coach_event",
  ...Array<string>(3).fill("coach_form_response"),
] as const;
const insert = (table: PgTable, values: object | object[]) =>
  db.insert(table).values(values as never);
const share = (who: (typeof CLIENTS)[number], areas: Partial<SharingAreas>) =>
  writeSharingAreas(db as never, {
    relationshipId: who.relationship,
    trainerId: who.coach,
    clientId: who.client,
    areas: { ...ALL, ...areas },
    source: "client_update",
  });

beforeAll(async () => {
  pg = await emptyDatabase();
  await pg.exec(
    "create unique index on coach_data_sharing_areas (relationship_id)",
  );
  await pg.exec(sqlFile("migrations", COACH_TEXT));
  // Forward twice, back, and forward again.
  await pg.exec(sqlFile("migrations", CLIENT_TEXT));
  await pg.exec(sqlFile("migrations", CLIENT_TEXT));
  await pg.exec(sqlFile("rollbacks", CLIENT_TEXT));
  await pg.exec(sqlFile("rollbacks", CLIENT_TEXT));
  await pg.exec(sqlFile("migrations", CLIENT_TEXT));
  await pg.exec(sqlFile("migrations", CONSENTS));
  db = drizzleOn(pg);
  holder.db = db;
});
afterAll(async () => {
  setTranslatorClientForTests(undefined);
  setContentTranslationQueueForTests(undefined);
  await pg.close();
});

beforeEach(async () => {
  vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
  vi.stubEnv("TRANSLATION_ENABLED", "1");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
  jobs = [];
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
  resetRateLimits();
  setContentTranslationQueueForTests({
    send: async (job) => {
      jobs.push(structuredClone(job));
    },
  });
  claude = (text) => ({ source: "de", text: `EN(${text})` });
  setTranslatorClientForTests(
    fakeClaude((text) => {
      asked.push(text);
      return claude(text);
    }),
  );
  await truncateAll(pg);
  await insert(schema.subscriptionTiers, {
    tierName: "free",
    displayName: "Free",
    workoutLimit: 3,
  });
  await insert(schema.profiles, [
    { id: cora, fullName: "Cora", language: "en", role: "personal_trainer" },
    { id: otto, fullName: "Otto", language: "en", role: "personal_trainer" },
    { id: emma, fullName: "Emma", language: "de" },
    { id: ella, fullName: "Ella", language: "de" },
  ]);
  for (const who of CLIENTS) {
    const { name, coach, client, relationship } = who;
    await insert(schema.ptClientRelationships, {
      id: relationship,
      trainerId: coach,
      clientId: client,
      status: "active",
      isAiTrainer: false,
      activatedAt: new Date("2026-01-01"),
    });
    await agree(db, {
      relationshipId: relationship,
      trainerId: coach,
      clientId: client,
    });
    await share(who, {});
    await insert(schema.coachForms, {
      id: form[coach],
      trainerId: coach,
      title: "Weekly check",
      currentVersionId: version[coach],
    });
    await insert(schema.coachFormVersions, {
      id: version[coach],
      formId: form[coach],
      version: 1,
      questions: QUESTIONS,
    });
    await insert(schema.coachFormRequests, {
      id: request[name],
      trainerId: coach,
      clientId: client,
      relationshipId: relationship,
      formId: form[coach],
      formVersionId: version[coach],
      trigger: "weekly",
      periodKey: "2026-W50",
      sentAt: new Date("2026-12-10"),
      status: "completed",
    });
    await insert(schema.coachFormResponses, {
      id: response[name],
      requestId: request[name],
      clientId: client,
      answers: answersOf(name),
    });
    await insert(schema.workoutSessions, {
      id: session[name],
      userId: client,
      name: "Beintag",
      status: "completed",
      userNotes: noteOf(name),
    });
    await insert(schema.coachEvents, {
      id: event[name],
      trainerId: coach,
      clientId: client,
      relationshipId: relationship,
      kind: "workout_completed",
      entityType: "workout_session",
      entityId: session[name],
      payload: {
        sessionId: session[name],
        workoutName: "Beintag",
        note: noteOf(name),
      },
      dedupeKey: `workout_completed:${session[name]}`,
    });
  }
});

describe("what a coach reads", () => {
  it("shows the answers at once, and translations beside them next time", async () => {
    const first = (await call(answersPath(emma), cora)).body.data[0];
    expect(first.answers).toEqual(answersOf("emma"));
    expect(first.translations).toBeUndefined();
    // Ids only on the queue.
    expect(jobs).toEqual([
      {
        readerId: cora,
        items: [{ entity: "coach_form_response", id: response.emma }],
      },
    ]);
    await drain();

    const { translations, ...rest } = (await call(answersPath(emma), cora)).body
      .data[0];
    expect(rest).toEqual(first);
    expect(translations.answers).toEqual({
      short: {
        id: expect.any(String),
        text: "EN(Schlecht geschlafen emma)",
        sourceLanguage: "de",
      },
      long: expect.objectContaining({ text: "EN(Knie tut weh emma)" }),
      pain: expect.objectContaining({ text: "EN(Linkes Knie emma)" }),
    });
    // Nothing left to do, so nothing is queued or paid for again.
    expect(jobs).toEqual([]);
    expect(asked).toHaveLength(3);
  });

  it("only ever sends what the client typed: no ticks, choices, numbers or photos", async () => {
    await translateAll();
    expect(asked.toSorted()).toEqual(
      ["emma", "ella"]
        .flatMap((who) => [
          `Schlecht geschlafen ${who}`,
          `Knie tut weh ${who}`,
          `Linkes Knie ${who}`,
          noteOf(who),
        ])
        .toSorted(),
    );
  });

  it("doesn't send an answer that is only a name, a date or a number", async () => {
    await db
      .update(schema.profiles)
      .set({ fullName: "Emma Schmidt" })
      .where(eq(schema.profiles.id, emma));
    const says = (short: string, long: string, details: string) =>
      db
        .update(schema.coachFormResponses)
        .set({
          answers: { short, long, pain: { value: true, details } },
        } as never)
        .where(eq(schema.coachFormResponses.id, response.emma));
    await says("Emma Schmidt", "3. März 2026", "80 kg");
    const { data } = (await read(answersPath(emma), cora)).body;
    expect(data[0].answers.short).toBe("Emma Schmidt");
    expect(data[0]).not.toHaveProperty("translations");
    expect(jobs).toEqual([]);
    expect(asked).toEqual([]);

    // A job queued before the answers changed doesn't send them either.
    await work({
      readerId: cora,
      items: [{ entity: "coach_form_response", id: response.emma }],
    });
    expect(asked).toEqual([]);

    // With anything more to it, the whole answer goes.
    await says("Cora", "3. März wieder gesund", "Knie");
    await read(answersPath(emma), cora);
    expect(asked.toSorted()).toEqual(["3. März wieder gesund", "Knie"]);
  });

  it("goes by the writer's own name, not another client's on the same page", async () => {
    // Ella is Cora's client too, and both leave the note "Gut".
    await db
      .update(schema.ptClientRelationships)
      .set({ trainerId: cora })
      .where(eq(schema.ptClientRelationships.id, rel.ella));
    await db
      .update(schema.coachEvents)
      .set({ trainerId: cora })
      .where(eq(schema.coachEvents.id, event.ella));
    await db
      .update(schema.profiles)
      .set({ fullName: "Ella Gut" })
      .where(eq(schema.profiles.id, ella));
    await db.update(schema.workoutSessions).set({ userNotes: "Gut" });
    for (const who of ["emma", "ella"] as const) {
      await db
        .update(schema.coachEvents)
        .set({ payload: { sessionId: session[who], note: "Gut" } })
        .where(eq(schema.coachEvents.id, event[who]));
    }
    const { data } = (await read(FEED, cora)).body;
    const seen = Object.fromEntries(
      data.map((e: Json) => [e.id, e.translations?.note?.text]),
    );
    expect(seen).toEqual({ [event.emma]: "EN(Gut)", [event.ella]: undefined });
    expect(asked).toEqual(["Gut"]);
    expect(jobs).toEqual([]);
  });

  it("keeps the translations on the answer a review sends back", async () => {
    await read(answersPath(emma), cora);
    const { body } = await call(
      `${answersPath(emma)}/${response.emma}/review`,
      cora,
      "POST",
      { replyText: "Rest that knee" },
    );
    expect(body.data.replyText).toBe("Rest that knee");
    expect(body.data.translations.answers.long.text).toBe(
      "EN(Knie tut weh emma)",
    );
    expect(await rows()).toHaveLength(3);
  });

  it("covers the note on a finished workout in the notifications", async () => {
    const [item] = (await read(FEED, cora)).body.data;
    expect(item.payload.note).toBe(noteOf("emma"));
    expect(item.payload.workoutName).toBe("Beintag");
    expect(item.translations).toEqual({
      note: expect.objectContaining({ text: `EN(${noteOf("emma")})` }),
    });
    expect(asked).toEqual([noteOf("emma")]);
  });

  it("sends a feed that syncs changes the translation made since", async () => {
    await db
      .update(schema.coachEvents)
      .set({ updatedAt: new Date("2026-12-01") });
    const since = `${FEED}?since=2026-12-02T00:00:00.000Z`;
    expect((await call(since, cora)).body.data).toEqual([]);
    await read(FEED, cora);
    await pg.exec("update content_translations set created_at = '2026-12-03'");
    const synced = (await call(since, cora)).body.data;
    expect(synced.map((e: Json) => e.id)).toEqual([event.emma]);
  });

  it("does nothing when they share a language, or for the client", async () => {
    await db
      .update(schema.profiles)
      .set({ language: "en" })
      .where(eq(schema.profiles.id, emma));
    await call(answersPath(emma), cora);
    await call(FEED, cora);
    await call("/users/me/form-history", emma);
    expect(jobs.filter((j) => j.readerId === cora)).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it("counts towards the coach's daily limit, never the client's", async () => {
    await read(answersPath(emma), cora);
    const usage = await db.select().from(schema.aiUsageLog);
    expect(usage).toHaveLength(3);
    for (const u of usage)
      expect(u).toMatchObject({
        userId: cora,
        endpoint: CONTENT_TRANSLATION_ENDPOINT,
      });
    await insert(
      schema.aiUsageLog,
      Array.from({ length: DAILY_LIMIT }, () => ({
        userId: otto,
        endpoint: CONTENT_TRANSLATION_ENDPOINT,
      })),
    );
    const { body } = await read(answersPath(ella), otto);
    expect(body.data[0].answers).toEqual(answersOf("ella"));
    expect(body.data[0].translations).toBeUndefined();
  });

  it("shows the original when Claude fails or the lookup is down", async () => {
    claude = () => {
      throw new Error("down");
    };
    await call(answersPath(emma), cora);
    await expect(drain()).rejects.toThrow("will be retried");
    jobs = [];
    const failed = (await call(answersPath(emma), cora)).body.data[0];
    expect(failed.answers).toEqual(answersOf("emma"));
    expect(failed.translations).toBeUndefined();

    await pg.exec("alter table content_translations rename to gone");
    try {
      expect((await call(answersPath(emma), cora)).status).toBe(200);
      const feed = await call(FEED, cora);
      expect(feed.body.data[0].payload.note).toBe(noteOf("emma"));
    } finally {
      await pg.exec("alter table gone rename to content_translations");
    }
  });
});

describe("while translation is off", () => {
  it("answers exactly as before, even with translations stored", async () => {
    const plain = async () => ({
      answers: (await call(answersPath(emma), cora)).body,
      feed: (await call(FEED, cora)).body.data,
    });
    vi.stubEnv("TRANSLATION_ENABLED", "");
    const before = await plain();
    expect(jobs).toEqual([]);
    vi.stubEnv("TRANSLATION_ENABLED", "1");
    await translateAll();
    expect(await rows()).toHaveLength(8);
    vi.stubEnv("TRANSLATION_ENABLED", "");
    expect(await plain()).toEqual(before);
    expect(JSON.stringify(before)).not.toContain("translations");
    // A job that was already waiting does nothing.
    asked = [];
    await pg.exec("delete from content_translations");
    await work({
      readerId: cora,
      items: [{ entity: "coach_form_response", id: response.emma }],
    });
    expect(asked).toEqual([]);
    expect(jobs).toEqual([]);
  });
});

describe("who can cause or read a translation", () => {
  it("never crosses between two coaches and their clients", async () => {
    await translateAll();
    const cross = await call(answersPath(ella), cora);
    expect(cross.status).toBe(403);
    expect(JSON.stringify(cross.body)).not.toContain("ella");
    for (const { name, coach, client } of CLIENTS) {
      const other = name === "emma" ? "ella" : "emma";
      const seen = JSON.stringify([
        (await call(answersPath(client), coach)).body,
        (await call(FEED, coach)).body,
      ]);
      expect(seen).toContain(`EN(Knie tut weh ${name})`);
      expect(seen).toContain(`EN(${noteOf(name)})`);
      expect(seen).not.toContain(other);
    }
  });

  it("refuses a job that names the wrong reader", async () => {
    for (const readerId of [otto, emma, ella, randomUUID()])
      await work({
        readerId,
        items: [
          { entity: "coach_form_response", id: response.emma },
          { entity: "coach_event", id: event.emma },
        ],
      });
    expect(asked).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it("gives a second coach of the same client only their own", async () => {
    await insert(schema.ptClientRelationships, {
      trainerId: otto,
      clientId: emma,
      status: "active",
      isAiTrainer: false,
    });
    await translateAll();
    const { status, body } = await call(answersPath(emma), otto);
    expect(status).toBe(200);
    expect(body.data).toEqual([]);
    await work({
      readerId: otto,
      items: [{ entity: "coach_form_response", id: response.emma }],
    });
    expect(asked).toHaveLength(8);
  });

  it("doesn't translate what an earlier stretch of coaching asked", async () => {
    await db
      .update(schema.ptClientRelationships)
      .set({ activatedAt: new Date("2026-12-20") });
    expect((await call(answersPath(emma), cora)).body.data).toEqual([]);
    expect(
      await loadOriginals(db as never, "coach_form_response", response.emma),
    ).toBeNull();
  });
});

describe("when the client withdraws, or anything goes", () => {
  const waiting = (): ContentTranslationJob => ({
    readerId: cora,
    items: [
      { entity: "coach_form_response", id: response.emma },
      { entity: "coach_event", id: event.emma },
    ],
  });
  /** Emma's are gone and a job already waiting makes none; Ella's stay. */
  async function expectGone(left: readonly string[] = []) {
    expect(await kindsFor("emma")).toEqual(left);
    expect(await kindsFor("ella")).toEqual(BOTH);
    asked = [];
    await work(waiting());
    expect(await kindsFor("emma")).toEqual(left);
    expect(asked).toEqual([]);
  }

  beforeEach(async () => {
    await translateAll();
    expect(await kindsFor("emma")).toEqual(BOTH);
  });

  it("forgets both when coaching ends", async () => {
    await endCoachClientRelationship({
      trainerId: cora,
      clientId: emma,
      initiatedBy: "client",
    });
    await expectGone();
    // Exit forms are all a former coach may still read, and there are none.
    expect((await call(answersPath(emma), cora)).body.data).toEqual([]);
  });

  it("leaves a former coach the original of an exit form, and only that", async () => {
    await db
      .update(schema.coachFormRequests)
      .set({ trigger: "on_end" })
      .where(eq(schema.coachFormRequests.id, request.emma));
    await endCoachClientRelationship({
      trainerId: cora,
      clientId: emma,
      initiatedBy: "client",
    });
    const { body } = await call(answersPath(emma), cora);
    expect(body.data[0].answers).toEqual(answersOf("emma"));
    expect(body.data[0].translations).toBeUndefined();
    expect(jobs).toEqual([]);
    await expectGone();
  });

  it("forgets workout notes when Workouts is no longer shared", async () => {
    await share(CLIENTS[0], { workouts: false });
    expect((await call(FEED, cora)).body.data).toEqual([]);
    await expectGone(BOTH.slice(1));
    // Turned on again: made again.
    await share(CLIENTS[0], {});
    await read(FEED, cora);
    expect(await kindsFor("emma")).toEqual(BOTH);
  });

  it("does so for an older relationship's first choice too", async () => {
    await pg.exec("delete from coach_data_sharing_areas");
    expect(await kindsFor("emma")).toEqual(BOTH);
    await share(CLIENTS[0], { workouts: false });
    await expectGone(BOTH.slice(1));
  });

  it("keeps them when another area is switched off", async () => {
    await share(CLIENTS[0], { food: false, sleep: false });
    expect(await kindsFor("emma")).toEqual(BOTH);
  });

  it("forgets the note when the client changes it or deletes the workout", async () => {
    await db
      .update(schema.workoutSessions)
      .set({ sessionRating: 4 })
      .where(eq(schema.workoutSessions.id, session.emma));
    expect(await kindsFor("emma")).toEqual(BOTH);
    await db
      .update(schema.workoutSessions)
      .set({ userNotes: "Alles gut" })
      .where(eq(schema.workoutSessions.id, session.emma));
    await expectGone(BOTH.slice(1));
    // The leftover copy still shows as written, and is never queued.
    const [item] = (await call(FEED, cora)).body.data;
    expect(item.payload.note).toBe(noteOf("emma"));
    expect(item.translations).toBeUndefined();
    expect(jobs).toEqual([]);

    await db
      .delete(schema.workoutSessions)
      .where(eq(schema.workoutSessions.id, session.ella));
    expect(await kindsFor("ella")).toEqual(BOTH.slice(1));
  });

  it("never translates a note their coach logged for them", async () => {
    await pg.exec("delete from content_translations");
    await db
      .update(schema.workoutSessions)
      .set({ loggedByUserId: cora })
      .where(eq(schema.workoutSessions.id, session.emma));
    await call(FEED, cora);
    expect(jobs).toEqual([]);
  });

  it("goes with the answer or the notification, but not with a review", async () => {
    await call(`${answersPath(emma)}/${response.emma}/review`, cora, "POST", {
      replyText: "Ok",
    });
    await db
      .update(schema.coachEvents)
      .set({
        payload: { note: noteOf("emma"), emailedAt: "2026-12-11" },
        readAt: new Date(),
      })
      .where(eq(schema.coachEvents.id, event.emma));
    expect(await kindsFor("emma")).toEqual(BOTH);
    await db
      .update(schema.coachFormResponses)
      .set({ answers: { short: "Neu" } })
      .where(eq(schema.coachFormResponses.id, response.emma));
    expect(await kindsFor("emma")).toEqual(["coach_event"]);
    await db
      .delete(schema.coachEvents)
      .where(eq(schema.coachEvents.id, event.emma));
    expect(await kindsFor("emma")).toEqual([]);
    await db
      .delete(schema.coachFormRequests)
      .where(eq(schema.coachFormRequests.id, request.ella));
    expect(await kindsFor("ella")).toEqual(["coach_event"]);
  });

  it.each([
    ["client", emma],
    ["coach", cora],
  ])("goes as soon as the %s asks to delete their account", async (_, id) => {
    await new AccountRepository().softDelete(id);
    expect(await kindsFor("emma")).toEqual([]);
    expect(await kindsFor("ella")).toEqual(BOTH);
  });

  describe.each([
    ["client", emma],
    ["coach", cora],
  ])("while the %s's account is set for deletion", (_, who) => {
    const accounts = new AccountRepository();

    it("stores nothing for a job that was already waiting", async () => {
      await accounts.softDelete(who);
      await expectGone();
    });

    it("stores nothing if they ask while Claude is working", async () => {
      await pg.exec("delete from content_translations");
      const real = claude;
      const asking: Promise<unknown>[] = [];
      claude = (text) => {
        asking.push(accounts.softDelete(who));
        return real(text);
      };
      for (const item of waiting().items) {
        await work({ ...waiting(), items: [item] });
        await Promise.all(asking);
        expect(asked).not.toEqual([]);
        expect(await kindsFor("emma")).toEqual([]);
        await accounts.restore(who);
        asked = [];
      }
    });

    it("shows the signed-in coach none and queues none, until it is cancelled", async () => {
      await accounts.softDelete(who);
      // The routes themselves refuse, or leave the client out.
      const seen = [
        (await call(answersPath(emma), cora)).body,
        (await call(FEED, cora)).body,
      ];
      expect(JSON.stringify(seen)).not.toContain("emma");
      // So would the lookup behind them, for a route that didn't.
      const found = await clientTextTranslationsFor(cora, async () => [
        {
          entity: "coach_form_response",
          id: response.emma,
          clientId: emma,
          texts: ["Knie tut weh emma"],
        },
      ]);
      expect(found.pending).toBe(false);
      expect(jobs).toEqual([]);

      await accounts.restore(who);
      await read(answersPath(emma), cora);
      await read(FEED, cora);
      expect(await kindsFor("emma")).toEqual(BOTH);
      const { body } = await call(answersPath(emma), cora);
      expect(body.data[0].translations.answers.long.text).toBe(
        "EN(Knie tut weh emma)",
      );
    });
  });

  it.each<[string, () => PromiseLike<unknown>]>([
    [
      "the client asks to delete their account",
      () => new AccountRepository().softDelete(emma),
    ],
    [
      "the coach asks to delete theirs",
      () => new AccountRepository().softDelete(cora),
    ],
    [
      "coaching ends",
      () =>
        db
          .update(schema.ptClientRelationships)
          .set({ status: "terminated" })
          .where(eq(schema.ptClientRelationships.id, rel.emma)),
    ],
  ])("sends Claude none of the remaining answers once %s", async (_, leave) => {
    // 20 answers go eight at a time; they leave during the first eight.
    const long = Array.from({ length: 20 }, (_q, i) => `q${i}`);
    await db
      .update(schema.coachFormVersions)
      .set({
        questions: long.map((q) => ({
          id: q,
          type: "long_text",
          prompt: q,
          required: true,
        })),
      } as never)
      .where(eq(schema.coachFormVersions.id, version[cora]));
    await db
      .update(schema.coachFormResponses)
      .set({
        answers: Object.fromEntries(long.map((q) => [q, `Knie ${q}`])),
      } as never)
      .where(eq(schema.coachFormResponses.id, response.emma));
    const job = { ...waiting(), items: [waiting().items[0]!] };
    const real = claude;
    asked = [];
    let left: Promise<unknown> | undefined;
    claude = (text) => {
      left ??= Promise.resolve(leave());
      return real(text);
    };
    await work(job);
    await left;
    expect(asked).toHaveLength(8);
    expect((await rows()).filter((r) => r.entityId === response.emma)).toEqual(
      [],
    );
  });

  it("goes when the client's account is purged", async () => {
    await db.delete(schema.profiles).where(eq(schema.profiles.id, emma));
    expect(await kindsFor("emma")).toEqual([]);
    expect(await kindsFor("ella")).toEqual(BOTH);
  });

  it("saves nothing if the client withdraws while Claude is working", async () => {
    await pg.exec("delete from content_translations");
    const real = claude;
    const ends = () =>
      db
        .update(schema.ptClientRelationships)
        .set({ status: "terminated" })
        .where(eq(schema.ptClientRelationships.id, rel.emma));
    let ended: Promise<unknown> | undefined;
    claude = (text) => {
      ended ??= ends().then();
      return real(text);
    };
    await work({ ...waiting(), items: [waiting().items[0]!] });
    await ended;
    expect(asked.length).toBeGreaterThan(0);
    expect(await kindsFor("emma")).toEqual([]);
  });

  it("holds the coaching still while it saves", async () => {
    // Two connections can't be shown here (PGlite has one), so check that the
    // rows a withdrawal changes are the ones locked, without waiting.
    const seen: string[] = [];
    const watch = (query: string) => seen.push(query);
    const query = pg.query.bind(pg);
    const spy = vi.spyOn(pg, "query").mockImplementation(((
      sql: string,
      ...rest: unknown[]
    ) => {
      watch(sql);
      return (query as (...a: unknown[]) => unknown)(sql, ...rest);
    }) as never);
    for (const { entity, id } of waiting().items)
      expect(
        await loadOriginals(db as never, entity, id, { hold: true }),
      ).toMatchObject({ byClient: true, onlyFor: cora, authorId: emma });
    spy.mockRestore();
    const locking = seen.filter((q) => q.includes("for share nowait"));
    expect(locking).toHaveLength(2);
    for (const q of locking) expect(q).toContain('"pt_client_relationships"');
  });
});

describe("reports and logs", () => {
  it("lets the coach report one, holding ids and nothing they wrote", async () => {
    const { body } = await read(answersPath(emma), cora);
    const { id } = body.data[0].translations.answers.long;
    const sent = await call("/translations/report", cora, "POST", {
      ids: [id],
    });
    expect(sent.status).toBe(204);
    const reports = await db.select().from(schema.contentTranslationReports);
    expect(reports).toEqual([
      {
        id: expect.any(String),
        translationId: id,
        reporterId: cora,
        createdAt: expect.any(Date),
      },
    ]);
    // It goes with the translation.
    await db
      .delete(schema.coachFormResponses)
      .where(
        and(
          eq(schema.coachFormResponses.id, response.emma),
          eq(schema.coachFormResponses.clientId, emma),
        ),
      );
    expect(await db.select().from(schema.contentTranslationReports)).toEqual(
      [],
    );
  });

  it("never logs or queues what a client wrote", async () => {
    await call(answersPath(emma), cora);
    await call(FEED, cora);
    const queued = JSON.stringify(jobs);
    claude = (text) => {
      throw new Error(`the provider quotes ${text}`);
    };
    const errors: string[] = [];
    while (jobs.length > 0)
      await work(jobs.shift()!).catch((e: Error) => errors.push(`${e.stack}`));
    expect(errors).toHaveLength(2);
    claude = (text) => ({ source: "de", text: `EN(${text})` });
    await translateAll();
    await pg.exec("alter table content_translations rename to gone");
    await call(answersPath(emma), cora);
    await pg.exec("alter table gone rename to content_translations");
    const everything = [...logged, queued, ...errors].join("\n");
    expect(logged.length).toBeGreaterThan(0);
    for (const word of ["Knie", "Rücken", "geschlafen", "EN(", "Emma"])
      expect(everything).not.toContain(word);
  });
});

describe("typedAnswers", () => {
  it("reads nothing out of an answer that isn't the shape it should be", () => {
    expect(typedAnswers(QUESTIONS, null)).toEqual({});
    expect(typedAnswers(null, { short: "Hallo" })).toEqual({});
    expect(
      typedAnswers(QUESTIONS, {
        short: 4,
        long: "",
        pain: { value: true },
        consent: null,
        unknown: "Hallo",
      }),
    ).toEqual({});
  });
});
