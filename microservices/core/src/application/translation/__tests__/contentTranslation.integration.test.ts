import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import * as schema from "@persistence/db/schema";
import { eq } from "drizzle-orm";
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
 * PER-246: coaching text from a client's read to the stored translation. Real
 * Postgres with the shipped migration and its triggers, the real routes and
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
import { spentInWindowUsd } from "../../ai/aiBudget";
import { coachFormsRoutes } from "../../coaching/forms/formsHandlers";
import { coachResourcesRoutes } from "../../coaching/resources/resourcesHandlers";
import { resetRateLimits } from "../../leads/rateLimit";
import { notificationsListHandler } from "../../notifications/list/notificationsListHandler";
import { nutritionMealPlansHandlers } from "../../nutrition/mealPlans/mealPlansHandlers";
import { programGetHandler } from "../../programs/programGetHandler";
import { endCoachClientRelationship } from "../../relationships/endCoachClientRelationship";
import { NutritionPlanRepository } from "../../repositories/nutritionPlanRepository";
import { WorkoutRepository } from "../../repositories/workoutRepository";
import { trainersClientRelationshipsListHandler } from "../../trainers/relationships/trainersClientRelationshipsListHandler";
import { workoutsGetHandler } from "../../workouts/get/workoutsGetHandler";
import { workoutsListHandler } from "../../workouts/list/workoutsListHandler";
import { loadOriginals } from "../contentOriginals";
import {
  type ContentTranslationJob,
  parseContentTranslationJob,
  setContentTranslationQueueForTests,
} from "../contentTranslationQueue";
import { MAX_QUEUED_PER_READ, sourceHash } from "../contentTranslations";
import { handleContentTranslationEvent } from "../contentTranslationWorker";
import { MAX_TRANSLATABLE_CHARS } from "../text";
import {
  CONTENT_TRANSLATION_ENDPOINT,
  DAILY_LIMIT,
  translateContent,
} from "../translateContent";
import {
  MAX_IDS_PER_REPORT,
  REPORTS_PER_MINUTE,
  translationReportRoutes,
} from "../translationReportHandler";
import { accountsLive } from "../accountsLive";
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

/** Cora coaches Emma and Ben. Otto coaches Ella. Coaches write German. */
const cora = randomUUID();
const otto = randomUUID();
const emma = randomUUID(); // English
const ben = randomUUID(); // German, like his coach
const ella = randomUUID(); // English, someone else's client
const rel = { emma: randomUUID(), ben: randomUUID(), ella: randomUUID() };
const id = {
  workout: randomUUID(),
  programme: randomUUID(),
  form: randomUUID(),
  version: randomUUID(),
  request: randomUUID(),
  done: randomUUID(),
  plan: randomUUID(),
  meal: randomUUID(),
  sent: randomUUID(),
  resource: randomUUID(),
  shared: randomUUID(),
  brief: randomUUID(),
};

let pg: PGlite;
let db: PgliteDatabase<typeof schema>;
let jobs: ContentTranslationJob[];
let asked: string[];
let claude: (text: string) => { source: string; text: string };
let logged: string[];

const app = new Elysia()
  .use(workoutsGetHandler)
  .use(workoutsListHandler)
  .use(programGetHandler)
  .use(coachFormsRoutes)
  .use(nutritionMealPlansHandlers)
  .use(coachResourcesRoutes)
  .use(notificationsListHandler)
  .use(trainersClientRelationshipsListHandler)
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
const work = async (job: ContentTranslationJob) =>
  handleContentTranslationEvent({
    Records: [{ body: JSON.stringify(job) }],
  } as never);
/** Run everything queued so far. */
async function drain() {
  while (jobs.length > 0) await work(jobs.shift()!);
}
/** What a client sees once the queue has caught up. */
async function read(path: string, user = emma) {
  await call(path, user);
  await drain();
  return call(path, user);
}
const rows = () => db.select().from(schema.contentTranslations);
const rowsOf = async (entityId: string) =>
  (await rows()).filter((r) => r.entityId === entityId);
const texts = (t: Json) =>
  Object.fromEntries(
    Object.entries(t ?? {}).map(([k, v]) => [k, (v as Json).text]),
  );
const moves = [randomUUID(), randomUUID()] as const;

const insert = (table: PgTable, values: object | object[]) =>
  db.insert(table).values(values as never);

/** Cora has used up today's translations. */
const limitReached = () =>
  Array.from({ length: DAILY_LIMIT }, () => ({
    userId: cora,
    endpoint: CONTENT_TRANSLATION_ENDPOINT,
    createdAt: new Date(),
  }));

const EVERYTHING = [
  "/workouts?type=assigned",
  `/workouts/${id.workout}`,
  `/programs/${id.programme}`,
  "/users/me/form-requests",
  "/users/me/form-history",
  "/nutrition/meal-plans",
  `/nutrition/meal-plans/${id.plan}`,
  "/users/me/resources",
  "/notifications",
  "/clients/me/relationships",
];

beforeAll(async () => {
  pg = await emptyDatabase();
  // Forward twice, back, and forward again.
  await pg.exec(sqlFile("migrations", COACH_TEXT));
  await pg.exec(sqlFile("migrations", COACH_TEXT));
  await pg.exec(sqlFile("rollbacks", COACH_TEXT));
  await pg.exec(sqlFile("rollbacks", COACH_TEXT));
  await pg.exec(sqlFile("migrations", COACH_TEXT));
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
    { id: cora, fullName: "Cora", language: "de", role: "personal_trainer" },
    { id: otto, fullName: "Otto", language: "de", role: "personal_trainer" },
    { id: emma, fullName: "Emma", language: "en" },
    { id: ben, fullName: "Ben", language: "de" },
    { id: ella, fullName: "Ella", language: "en" },
  ]);
  const between = (relId: string, trainerId: string, clientId: string) => ({
    id: relId,
    trainerId,
    clientId,
    status: "active",
    isAiTrainer: false,
  });
  await insert(schema.ptClientRelationships, [
    between(rel.emma, cora, emma),
    between(rel.ben, cora, ben),
    between(rel.ella, otto, ella),
  ]);
  for (const [relationshipId, trainerId, clientId] of [
    [rel.emma, cora, emma],
    [rel.ella, otto, ella],
  ] as const)
    await agree(db, { relationshipId, trainerId, clientId });
  await insert(schema.workouts, {
    id: id.workout,
    name: "Beintag",
    description: "Schwer, aber sauber.",
    createdBy: cora,
    visibility: "private",
  });
  const [lunge, plank] = moves;
  await insert(schema.exercises, [
    { id: lunge, name: "Lunge", createdBy: cora },
    { id: plank, name: "Plank", createdBy: cora },
  ]);
  await insert(schema.workoutExercises, [
    {
      workoutId: id.workout,
      exerciseId: lunge,
      sortOrder: 0,
      notes: "Langsam ablassen",
    },
    { workoutId: id.workout, exerciseId: plank, sortOrder: 1 },
  ]);
  await insert(schema.workoutPrograms, {
    id: id.programme,
    name: "Kraftblock",
    description: "Vier Wochen",
    durationWeeks: 4,
    daysPerWeek: 3,
    createdBy: cora,
  });
  await insert(schema.programWorkouts, {
    programId: id.programme,
    workoutId: id.workout,
    position: 0,
  });
  for (const clientId of [emma, ben]) {
    await insert(schema.workoutAssignments, {
      trainerId: cora,
      clientId,
      workoutId: id.workout,
      assignedDate: "2026-12-01",
      status: "assigned",
    });
    await insert(schema.programAssignments, {
      programId: id.programme,
      clientId,
      assignedBy: cora,
      startDate: "2026-12-01",
      status: "active",
      scheduleMode: "flexible",
    });
  }
  await insert(schema.coachForms, {
    id: id.form,
    trainerId: cora,
    title: "Wochencheck",
    description: "Kurz und ehrlich",
    currentVersionId: id.version,
  });
  await insert(schema.coachFormVersions, {
    id: id.version,
    formId: id.form,
    version: 1,
    questions: [
      {
        id: "q1",
        type: "single_choice",
        prompt: "Wie war die Woche?",
        help: "Ganz grob",
        required: true,
        options: ["Gut", "Schlecht", "10/10"],
      },
      {
        id: "q2",
        type: "number",
        prompt: "Gewicht",
        required: false,
        unit: "kg",
      },
    ],
  });
  const request = (requestId: string, status: string) => ({
    id: requestId,
    trainerId: cora,
    clientId: emma,
    relationshipId: rel.emma,
    formId: id.form,
    formVersionId: id.version,
    trigger: "manual",
    periodKey: requestId,
    status,
  });
  await insert(schema.coachFormRequests, [
    request(id.request, "pending"),
    request(id.done, "completed"),
  ]);
  await insert(schema.coachFormResponses, {
    requestId: id.done,
    clientId: emma,
    answers: { q1: "Gut", q2: 61 },
    replyText: "Pass auf dein Knie auf",
  });
  await insert(schema.nutritionPlans, {
    id: id.plan,
    ownerId: cora,
    name: "Aufbauplan",
    notes: "Viel trinken",
  });
  await insert(schema.nutritionPlanMeals, {
    id: id.meal,
    planId: id.plan,
    name: "Frühstück",
    logSlot: "breakfast",
    position: 0,
  });
  await insert(schema.nutritionPlanAssignments, {
    id: id.sent,
    planId: id.plan,
    trainerId: cora,
    clientId: emma,
    relationshipId: rel.emma,
    note: "Für dich, Emma",
  });
  await insert(schema.coachResources, {
    id: id.resource,
    trainerId: cora,
    kind: "link",
    title: "Dehnübungen",
    url: "https://example.com",
  });
  await insert(schema.coachResourceAssignments, {
    id: id.shared,
    resourceId: id.resource,
    trainerId: cora,
    clientId: emma,
    relationshipId: rel.emma,
  });
  await insert(schema.notifications, [
    {
      id: id.brief,
      userId: emma,
      type: "coach_brief",
      title: "Coach Cora",
      message: "Morgen Beine, nimm es leicht",
      data: { trainerId: cora },
    },
    {
      userId: emma,
      type: "streak_milestone",
      title: "Badge",
      message: "Nicht vom Coach",
      data: {},
    },
  ]);
});

describe("what a client reads", () => {
  it("shows the original at once, and the translation beside it next time", async () => {
    const first = await call(`/workouts/${id.workout}`, emma);
    expect(first.body.data.name).toBe("Beintag");
    expect(first.body.data.translations).toBeUndefined();
    // Ids only on the queue.
    expect(jobs).toEqual([
      { readerId: emma, items: [{ entity: "workout", id: id.workout }] },
    ]);
    await drain();

    const { data } = (await call(`/workouts/${id.workout}`, emma)).body;
    expect(data).toMatchObject({
      name: "Beintag",
      description: "Schwer, aber sauber.",
    });
    expect(texts(data.translations)).toEqual({
      name: "EN(Beintag)",
      description: "EN(Schwer, aber sauber.)",
    });
    expect(data.translations.name).toMatchObject({ sourceLanguage: "de" });
    expect(data.exercises[0].notes).toBe("Langsam ablassen");
    expect(texts(data.exercises[0].translations)).toEqual({
      notes: "EN(Langsam ablassen)",
    });
    expect(data.exercises[1].translations).toBeUndefined();
    // Nothing left to do, so nothing is queued or paid for again.
    expect(jobs).toEqual([]);
    expect(asked).toHaveLength(3);
  });

  it("covers the assigned workouts list, but not the client's own", async () => {
    const { body } = await read("/workouts?type=assigned");
    expect(texts(body.data[0].translations).name).toBe("EN(Beintag)");
    await insert(schema.workouts, { name: "Mein Tag", createdBy: emma });
    const own = await call("/workouts?type=mine", emma);
    expect(own.body.data[0].name).toBe("Mein Tag");
    expect(own.body.data[0].translations).toBeUndefined();
    expect(jobs).toEqual([]);
  });

  it("covers a programme and its workouts, without saying who wrote them", async () => {
    const { data } = (await read(`/programs/${id.programme}`)).body;
    expect(texts(data.translations)).toEqual({
      name: "EN(Kraftblock)",
      description: "EN(Vier Wochen)",
    });
    expect(data.workouts[0].name).toBe("Beintag");
    expect(texts(data.workouts[0].translations)).toEqual({
      name: "EN(Beintag)",
    });
    expect(JSON.stringify(data)).not.toContain("createdBy");
  });

  it("covers a form's questions, and keeps the original choices to answer with", async () => {
    const { data } = (await read("/users/me/form-requests")).body;
    const [request] = data.requests;
    expect(texts(request.translations)).toEqual({
      title: "EN(Wochencheck)",
      description: "EN(Kurz und ehrlich)",
    });
    const [q1, q2] = request.version.questions;
    expect(q1.options).toEqual(["Gut", "Schlecht", "10/10"]);
    expect(q1.translations.prompt.text).toBe("EN(Wie war die Woche?)");
    expect(q1.translations.help.text).toBe("EN(Ganz grob)");
    expect(q1.translations.options.map((o: Json) => o?.text ?? null)).toEqual([
      "EN(Gut)",
      "EN(Schlecht)",
      null,
    ]);
    expect(texts(q2.translations)).toEqual({ prompt: "EN(Gewicht)" });
    expect(asked).not.toContain("kg");
  });

  it("covers form history, but never the answers or the coach's reply", async () => {
    const { data } = (await read("/users/me/form-history")).body;
    const [item] = data.items;
    expect(item.translations.title.text).toBe("EN(Wochencheck)");
    expect(item.response.version.questions[0].translations.prompt.text).toBe(
      "EN(Wie war die Woche?)",
    );
    expect(item.response.answers).toEqual({ q1: "Gut", q2: 61 });
    expect(item.response.replyText).toBe("Pass auf dein Knie auf");
    expect(asked.join("|")).not.toContain("Knie");
  });

  it("covers meal plans and the note sent with one, in the list and alone", async () => {
    const { data } = (await read("/nutrition/meal-plans")).body;
    const [sent] = data.fromCoaches;
    expect(sent.note).toBe("Für dich, Emma");
    expect(sent.translations.note.text).toBe("EN(Für dich, Emma)");
    expect(texts(sent.plan.translations)).toEqual({
      name: "EN(Aufbauplan)",
      notes: "EN(Viel trinken)",
    });
    expect(sent.plan.meals[0].translations.name.text).toBe("EN(Frühstück)");

    const one = (await call(`/nutrition/meal-plans/${id.plan}`, emma)).body
      .data;
    expect(one.translations.name.text).toBe("EN(Aufbauplan)");
    expect(one.assignment.translations.note.text).toBe("EN(Für dich, Emma)");
  });

  it("says which language a kept list of plans was translated into, and nothing while off", async () => {
    const into = async () =>
      (await call("/nutrition/meal-plans?since=2026-06-01T00:00:00.000Z", emma))
        .body.data;
    expect((await into()).translatedInto).toMatch(/^en:\d+$/);
    await db
      .update(schema.profiles)
      .set({ language: "de" })
      .where(eq(schema.profiles.id, emma));
    expect((await into()).translatedInto).toMatch(/^de:\d+$/);
    await new AccountRepository().softDelete(emma);
    expect(await into()).not.toHaveProperty("translatedInto");
    await new AccountRepository().restore(emma);
    expect((await into()).translatedInto).toMatch(/^de:\d+$/);
    vi.stubEnv("TRANSLATION_ENABLED", "");
    expect(await into()).not.toHaveProperty("translatedInto");
  });

  it("covers resource titles", async () => {
    const { data } = (await read("/users/me/resources")).body;
    expect(data.resources[0]).toMatchObject({ title: "Dehnübungen" });
    expect(texts(data.resources[0].translations)).toEqual({
      title: "EN(Dehnübungen)",
    });
  });

  it("covers a brief in both places it shows, and no other notification", async () => {
    const list = (await read("/notifications")).body.rows as Json[];
    const brief = list.find((n) => n.id === id.brief);
    expect(brief.message).toBe("Morgen Beine, nimm es leicht");
    expect(texts(brief.translations)).toEqual({
      message: "EN(Morgen Beine, nimm es leicht)",
    });
    expect(
      list.find((n) => n.type === "streak_milestone").translations,
    ).toBeUndefined();
    const { data } = (await call("/clients/me/relationships", emma)).body;
    expect(data[0].assignment.visibleBriefs[0].translations.content.text).toBe(
      "EN(Morgen Beine, nimm es leicht)",
    );
    expect(asked).toEqual(["Morgen Beine, nimm es leicht"]);
  });

  describe("a plan saved on the phone before it was translated", () => {
    const PLANS = "/nutrition/meal-plans";
    /** As the app does it: the `asOf` of one read is the `since` of the next. */
    const plans = async (since?: string) => {
      const { status, body } = await call(
        since ? `${PLANS}?since=${encodeURIComponent(since)}` : PLANS,
        emma,
      );
      expect(status).toBe(200);
      return body.data as {
        asOf: string;
        fromCoaches: Json[];
        translationsPending?: true;
      };
    };
    const note = (d: { fromCoaches: Json[] }) =>
      d.fromCoaches[0]?.translations?.note?.text;
    const translatedAt = (at: string) =>
      db.update(schema.contentTranslations).set({ createdAt: new Date(at) });

    // Nothing else about the plan is new, so only a translation can bring it.
    beforeEach(async () => {
      await pg.exec(`
        update profiles set updated_at = '2026-01-01';
        update nutrition_plans set updated_at = '2026-01-01';
        update nutrition_plan_assignments set updated_at = '2026-01-01';
        update pt_client_relationships set updated_at = '2026-01-01';
      `);
    });

    it("arrives with the next changes-only read", async () => {
      const full = await plans();
      expect(full.fromCoaches[0].note).toBe("Für dich, Emma");
      expect(full.fromCoaches[0].translations).toBeUndefined();

      // The worker hasn't got to it: nothing changed, and nothing is lost.
      const early = await plans(full.asOf);
      expect(early.fromCoaches).toEqual([]);

      await drain();
      const next = await plans(early.asOf);
      expect(next.fromCoaches[0].note).toBe("Für dich, Emma");
      expect(note(next)).toBe("EN(Für dich, Emma)");
      expect(next.fromCoaches[0].plan.translations.name.text).toBe(
        "EN(Aufbauplan)",
      );
    });

    it("says so while one is still to come, and stops when all have", async () => {
      expect(await plans()).toMatchObject({ translationsPending: true });
      // The coach's daily limit is used up: the job ends with nothing saved.
      await insert(schema.aiUsageLog, limitReached());
      await drain();
      expect(await rows()).toEqual([]);
      const full = await plans();
      expect(full).toMatchObject({ translationsPending: true });
      // Only a full read asks again: this one has nothing to ask about.
      jobs = [];
      expect(await plans(full.asOf)).not.toHaveProperty("translationsPending");
      expect(jobs).toEqual([]);

      await db.delete(schema.aiUsageLog);
      await plans();
      await drain();
      expect(await plans()).not.toHaveProperty("translationsPending");
      vi.stubEnv("TRANSLATION_ENABLED", "");
      expect(await plans()).not.toHaveProperty("translationsPending");
    });

    describe("when Claude's answer can't be used", () => {
      /**
       * To the app's next full read, exactly 24 hours after the last one. The
       * worker saved its answer five minutes after that one.
       */
      const aDayPasses = () =>
        pg.exec(
          "update content_translations set created_at = created_at - interval '24 hours' + interval '5 minutes'",
        );
      /** What a read says, and what the job it queued asked Claude for. */
      const readAndWork = async () => {
        asked = [];
        const read = await plans();
        await drain();
        return { pending: read.translationsPending, asked: asked.toSorted() };
      };

      it("is still to come during the day's wait, and is asked for after it", async () => {
        claude = () => ({ source: "??", text: "" });
        const first = await readAndWork();
        expect(first.pending).toBe(true);
        expect(first.asked).not.toEqual([]);

        // A full read inside the wait: the app keeps its date, Claude isn't asked.
        expect(await readAndWork()).toEqual({ pending: true, asked: [] });

        await aDayPasses();
        claude = (text) => ({ source: "de", text: `EN(${text})` });
        expect(await readAndWork()).toEqual({
          pending: true,
          asked: first.asked,
        });
        const done = await plans();
        expect(done).not.toHaveProperty("translationsPending");
        expect(done.fromCoaches[0].plan.translations.name.text).toBe(
          "EN(Aufbauplan)",
        );
      });

      it("stops after a second failure, and the original stays", async () => {
        claude = () => ({ source: "??", text: "" });
        const first = await readAndWork();
        await aDayPasses();
        expect(await readAndWork()).toEqual({
          pending: true,
          asked: first.asked,
        });
        for (let day = 0; day < 3; day++) {
          await aDayPasses();
          expect(await readAndWork()).toEqual({
            pending: undefined,
            asked: [],
          });
        }
        const { plan } = (await plans()).fromCoaches[0];
        expect(plan.name).toBe("Aufbauplan");
        expect(plan).not.toHaveProperty("translations");
      });

      it("starts afresh when the coach changes the text", async () => {
        claude = () => ({ source: "??", text: "" });
        await readAndWork();
        await aDayPasses();
        await readAndWork();
        await db.update(schema.nutritionPlans).set({ name: "Neuer Plan" });
        expect(await readAndWork()).toEqual({
          pending: true,
          asked: ["Neuer Plan"],
        });
      });
    });

    it("isn't missed when it is saved while the full read is being answered", async () => {
      setContentTranslationQueueForTests({
        send: async (job) => void (await work(job)),
      });
      const full = await plans();
      // Saved before the answer left, but after it was put together.
      expect(await rows()).not.toHaveLength(0);
      expect(full.fromCoaches[0].translations).toBeUndefined();
      expect(note(await plans(full.asOf))).toBe("EN(Für dich, Emma)");
    });

    it("isn't missed when it is dated the same instant as `since`, or by a clock running behind", async () => {
      const full = await plans();
      await drain();
      for (const behindMs of [0, 1, 60_000]) {
        await translatedAt(
          new Date(Date.parse(full.asOf) + behindMs).toISOString(),
        );
        expect(note(await plans(full.asOf)), `${behindMs}`).toBe(
          "EN(Für dich, Emma)",
        );
      }
      // `since` is two minutes behind the read it came from, so anything
      // older than that was already there to be read.
      expect(Date.now() - Date.parse(full.asOf)).toBeGreaterThanOrEqual(
        120_000,
      );
      await translatedAt("2026-06-01T00:00:00.000Z");
      expect((await plans(full.asOf)).fromCoaches).toEqual([]);
      expect(note(await plans())).toBe("EN(Für dich, Emma)");
    });
  });

  it("sends a phone that syncs changes the translation made since", async () => {
    const paths = {
      "/nutrition/meal-plans": (d: Json) => d.fromCoaches,
      "/users/me/resources": (d: Json) => d.resources,
      "/users/me/form-requests": (d: Json) => d.requests,
    };
    await pg.exec(`
      update profiles set updated_at = '2026-01-01';
      update nutrition_plans set updated_at = '2026-01-01';
      update nutrition_plan_assignments set updated_at = '2026-01-01';
      update coach_resources set updated_at = '2026-01-01';
      update coach_resource_assignments set assigned_at = '2026-01-01';
      update pt_client_relationships set updated_at = '2026-01-01';
      update coach_form_requests set updated_at = '2026-01-01';
    `);
    const since = "since=2026-06-01T00:00:00.000Z";
    for (const [path, pick] of Object.entries(paths)) {
      expect(
        pick((await call(`${path}?${since}`, emma)).body.data),
        path,
      ).toEqual([]);
      await read(path);
      const [row] = pick((await call(`${path}?${since}`, emma)).body.data);
      expect(row.translations, path).toBeDefined();
    }
    // Off again, a sync is exactly what it was.
    vi.stubEnv("TRANSLATION_ENABLED", "");
    for (const [path, pick] of Object.entries(paths))
      expect(
        pick((await call(`${path}?${since}`, emma)).body.data),
        path,
      ).toEqual([]);
  });
});

describe("who can read a translation", () => {
  it("gives nothing to another coach's client, before or after it is made", async () => {
    for (const path of EVERYTHING) await read(path);
    const secrets = (await rows()).flatMap((r) => [r.id, r.text ?? r.id]);
    expect(secrets.length).toBeGreaterThan(20);
    for (const path of EVERYTHING) {
      const { body } = await call(path, ella);
      const raw = JSON.stringify(body);
      for (const secret of secrets) expect(raw).not.toContain(secret);
    }
    expect((await call(`/workouts/${id.workout}`, ella)).status).toBe(404);
    expect((await call(`/programs/${id.programme}`, ella)).status).toBe(404);
    expect((await call(`/nutrition/meal-plans/${id.plan}`, ella)).status).toBe(
      404,
    );
    expect(jobs).toEqual([]);
  });

  it("gives nothing to a stranger who can read a public workout", async () => {
    await read(`/workouts/${id.workout}`);
    await db.update(schema.workouts).set({ visibility: "public" });
    const { status, body } = await call(`/workouts/${id.workout}`, ella);
    expect(status).toBe(200);
    expect(body.data.name).toBe("Beintag");
    expect(JSON.stringify(body)).not.toContain("EN(");
    expect(jobs).toEqual([]);
  });

  it("does nothing for a client who reads their coach's language, or the coach", async () => {
    await read(`/workouts/${id.workout}`);
    for (const reader of [ben, cora]) {
      const { status, body } = await call(`/workouts/${id.workout}`, reader);
      expect(status).toBe(200);
      expect(JSON.stringify(body)).not.toContain("EN(");
    }
    expect(jobs).toEqual([]);
  });

  it("does nothing between two people when the other way round", async () => {
    // Emma's own workout, read by Cora: client text isn't covered.
    const own = randomUUID();
    await insert(schema.workouts, {
      id: own,
      name: "Knie schonen",
      createdBy: emma,
      visibility: "public",
    });
    await call(`/workouts/${own}`, cora);
    expect(jobs).toEqual([]);
  });

  it("refuses a job that names the wrong reader or an unknown kind", async () => {
    await work({
      readerId: ella,
      items: [
        { entity: "workout", id: id.workout },
        { entity: "notification", id: id.brief },
        { entity: "nutrition_plan_assignment", id: id.sent },
      ],
    });
    // Ella's coach could be Cora too, and Emma's brief still isn't hers.
    await insert(schema.ptClientRelationships, {
      trainerId: cora,
      clientId: ella,
      status: "active",
      isAiTrainer: false,
    });
    await work({
      readerId: ella,
      items: [
        { entity: "notification", id: id.brief },
        { entity: "nutrition_plan_assignment", id: id.sent },
        { entity: "profiles" as never, id: emma },
        { entity: "workout", id: randomUUID() },
      ],
    });
    expect(asked).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it("only treats a coach's brief as coach text", async () => {
    const [badge] = await db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.type, "streak_milestone"));
    expect(await loadOriginals(db as never, "notification", badge!.id)).toBe(
      null,
    );
  });
});

describe("when the original changes", () => {
  it("forgets only the edited text, in the same save, and shows the new one", async () => {
    await read(`/workouts/${id.workout}`);
    await db
      .update(schema.workouts)
      .set({ name: "Rückentag" })
      .where(eq(schema.workouts.id, id.workout));
    expect((await rowsOf(id.workout)).map((r) => r.text).toSorted()).toEqual([
      "EN(Langsam ablassen)",
      "EN(Schwer, aber sauber.)",
    ]);
    const { data } = (await call(`/workouts/${id.workout}`, emma)).body;
    expect(data.name).toBe("Rückentag");
    expect(data.translations.name).toBeUndefined();
    await drain();
    const later = (await call(`/workouts/${id.workout}`, emma)).body.data;
    expect(later.translations.name.text).toBe("EN(Rückentag)");
  });

  it("forgets every other kind of text when it is edited", async () => {
    for (const path of EVERYTHING) await read(path);
    const count = async (entityId: string) => (await rowsOf(entityId)).length;
    const before = {
      programme: await count(id.programme),
      form: await count(id.form),
      plan: await count(id.plan),
      note: await count(id.sent),
      resource: await count(id.resource),
      brief: await count(id.brief),
    };
    expect(before).toEqual({
      programme: 2,
      form: 2,
      plan: 3,
      note: 1,
      resource: 1,
      brief: 1,
    });
    await pg.exec(`
      update workout_programs set description = null;
      update coach_forms set title = 'Neu';
      update nutrition_plans set notes = 'Neu';
      update nutrition_plan_meals set name = 'Neu';
      update nutrition_plan_assignments set note = 'Neu';
      update coach_resources set title = 'Neu';
      update notifications set message = 'Neu';
    `);
    expect(await count(id.programme)).toBe(1);
    expect(await count(id.form)).toBe(1);
    expect(await count(id.plan)).toBe(1);
    expect(await count(id.sent)).toBe(0);
    expect(await count(id.resource)).toBe(0);
    expect(await count(id.brief)).toBe(0);
  });

  it("leaves translations alone when something else about the row changes", async () => {
    await read(`/workouts/${id.workout}`);
    await pg.exec("update workouts set name = name, visibility = 'friends'");
    expect(await rowsOf(id.workout)).toHaveLength(3);
  });

  const plan = (notes: (string | null)[]) =>
    notes.map((n, sortOrder) => ({
      exerciseId: moves[sortOrder % 2]!,
      sortOrder,
      targetSets: 4,
      notes: n,
    }));
  const saveWorkout = (notes: (string | null)[], name?: string) =>
    new WorkoutRepository().update(id.workout, cora, {
      ...(name && { name }),
      exercises: plan(notes),
    });
  const kept = async (entityId: string) =>
    (await rowsOf(entityId)).map((r) => r.text).toSorted();

  it("keeps what a coach's save puts back unchanged, and pays for nothing", async () => {
    await read(`/workouts/${id.workout}`);
    const before = await rowsOf(id.workout);
    const oldRows = await db.select().from(schema.workoutExercises);
    await saveWorkout(["Langsam ablassen", null]);
    const newRows = await db.select().from(schema.workoutExercises);
    // The save really did replace every row.
    expect(newRows.map((r) => r.id)).not.toContain(oldRows[0]!.id);
    expect(await rowsOf(id.workout)).toEqual(before);
    asked = [];
    await read(`/workouts/${id.workout}`);
    expect(asked).toEqual([]);
  });

  it("does the same for a meal plan, down to the meal that changed", async () => {
    await read(`/nutrition/meal-plans/${id.plan}`);
    const before = await kept(id.plan);
    const save = (meals: string[]) =>
      new NutritionPlanRepository().replace(cora, id.plan, {
        name: "Aufbauplan",
        notes: "Viel trinken",
        meals: meals.map((name) => ({
          name,
          logSlot: "breakfast" as const,
          items: [],
        })),
      });
    expect(await save(["Frühstück"])).toMatchObject({ ok: true });
    expect(await kept(id.plan)).toEqual(before);
    expect(await save(["Abendessen"])).toMatchObject({ ok: true });
    expect(await kept(id.plan)).toEqual(
      before.filter((t) => t !== "EN(Frühstück)"),
    );
  });

  it("goes with a note a coach's save really changes or drops", async () => {
    await read(`/workouts/${id.workout}`);
    await saveWorkout(["Schnell ablassen", null]);
    expect(await kept(id.workout)).toEqual([
      "EN(Beintag)",
      "EN(Schwer, aber sauber.)",
    ]);
    await read(`/workouts/${id.workout}`);
    expect(await kept(id.workout)).toContain("EN(Schnell ablassen)");
    await saveWorkout([]);
    expect(await kept(id.workout)).not.toContain("EN(Schnell ablassen)");
  });

  it("stays while another row, or the name, still says the same", async () => {
    await saveWorkout(["Langsam", "Langsam"]);
    await read(`/workouts/${id.workout}`);
    await pg.exec(
      "update workout_exercises set notes = 'X' where sort_order = 0",
    );
    expect(await kept(id.workout)).toContain("EN(Langsam)");
    await pg.exec("delete from workout_exercises where sort_order = 1");
    expect(await kept(id.workout)).not.toContain("EN(Langsam)");

    await saveWorkout(["Beintag"]);
    await saveWorkout([]);
    expect(await kept(id.workout)).toContain("EN(Beintag)");
    await saveWorkout(["Beintag"], "Rückentag");
    expect(await kept(id.workout)).toContain("EN(Beintag)");
    await saveWorkout([]);
    expect(await kept(id.workout)).not.toContain("EN(Beintag)");
  });

  it("saves nothing for a text edited or deleted while Claude was working", async () => {
    let edit = "update workouts set name = 'Anders'";
    claude = (text) => ({ source: "de", text: `EN(${text})` });
    const real = holder.db as PgliteDatabase<typeof schema>;
    setTranslatorClientForTests({
      messages: {
        create: async () => {
          await pg.exec(edit);
          return {
            stop_reason: "tool_use",
            content: [
              {
                type: "tool_use",
                name: "save_translation",
                input: { source_language: "de", translation: "Old words" },
              },
            ],
          };
        },
      },
    });
    const job: ContentTranslationJob = {
      readerId: emma,
      items: [{ entity: "workout", id: id.workout }],
    };
    await work(job);
    const hashes = (await rowsOf(id.workout)).map((r) => r.sourceHash);
    expect(hashes).not.toContain(sourceHash("Beintag"));
    expect(hashes).toHaveLength(2);
    await real.delete(schema.contentTranslations);
    edit = "delete from workouts";
    await work(job);
    expect(await rows()).toEqual([]);
  });
});

describe("when the original, the account or the coaching goes", () => {
  it("goes when the original is deleted", async () => {
    for (const path of EVERYTHING) await read(path);
    await new WorkoutRepository().delete(id.workout, cora);
    expect(await rowsOf(id.workout)).toEqual([]);
    await pg.exec(`
      delete from workout_programs; delete from coach_forms;
      delete from nutrition_plans; delete from coach_resources;
      delete from notifications;
    `);
    expect(await rows()).toEqual([]);
  });

  it("goes when an older app deletes the original with no rights here", async () => {
    await read("/notifications");
    await pg.exec(`
      grant select, delete on notifications to authenticated;
      set role authenticated;
    `);
    try {
      await expect(
        pg.query("select * from content_translations"),
      ).rejects.toThrow(/permission denied/);
      await expect(
        pg.query("select * from content_translation_reports"),
      ).rejects.toThrow(/permission denied/);
      await pg.exec("delete from notifications");
    } finally {
      await pg.exec("reset role");
    }
    expect(await rows()).toEqual([]);
  });

  it("goes when the coach's account is purged", async () => {
    for (const path of EVERYTHING) await read(path);
    await db
      .update(schema.profiles)
      .set({ deletedAt: new Date("2026-01-01") })
      .where(eq(schema.profiles.id, cora));
    // From the moment they ask to delete it, nothing more is translated.
    const during = await call("/notifications", emma);
    expect(JSON.stringify(during.body)).not.toContain("EN(");
    expect(await new AccountRepository().purgeUserData(cora)).toBe(true);
    // The brief is Emma's notification and stays hers, as it did before.
    const left = await rows();
    expect(left.map((r) => r.entityType)).toEqual(["notification"]);
  });

  describe.each([
    ["client", emma],
    ["coach", cora],
  ])("while the %s's account is set for deletion", (_, who) => {
    const accounts = new AccountRepository();
    const waiting: ContentTranslationJob = {
      readerId: emma,
      items: [
        { entity: "workout", id: id.workout },
        { entity: "notification", id: id.brief },
      ],
    };

    it("stores nothing for a job that was already waiting", async () => {
      await accounts.softDelete(who);
      await work(waiting);
      expect(asked).toEqual([]);
      expect(await rows()).toEqual([]);
    });

    it("stores nothing if they ask while Claude is working", async () => {
      const asking: Promise<unknown>[] = [];
      claude = (text) => {
        asking.push(accounts.softDelete(who));
        return { source: "de", text: `EN(${text})` };
      };
      await work(waiting);
      await Promise.all(asking);
      expect(asked).not.toEqual([]);
      expect(await rows()).toEqual([]);
    });

    it("gives the signed-in client only originals, until it is cancelled", async () => {
      const seen = async () => {
        const found: string[] = [];
        for (const path of EVERYTHING)
          found.push(
            ...(JSON.stringify((await call(path, emma)).body).match(
              /EN\([^)]*\)/g,
            ) ?? []),
          );
        return found;
      };
      for (const path of EVERYTHING) await read(path);
      const before = await seen();
      expect(before.length).toBeGreaterThan(EVERYTHING.length);
      await accounts.softDelete(who);
      expect(await seen()).toEqual([]);
      expect(jobs).toEqual([]);

      await accounts.restore(who);
      expect(await seen()).toEqual(before);
      // And new text is translated again.
      await pg.exec("delete from content_translations");
      await read(`/workouts/${id.workout}`);
      expect(await rowsOf(id.workout)).not.toEqual([]);
    });
  });

  it("holds both accounts still while it saves", async () => {
    const seen: string[] = [];
    const query = pg.query.bind(pg);
    const spy = vi.spyOn(pg, "query").mockImplementation(((
      sql: string,
      ...rest: unknown[]
    ) => {
      seen.push(`${sql} ${JSON.stringify(rest[0])}`);
      return (query as (...a: unknown[]) => unknown)(sql, ...rest);
    }) as never);
    expect(await accountsLive(db as never, [emma, cora], { hold: true })).toBe(
      true,
    );
    spy.mockRestore();
    const locking = seen.filter((q) => q.includes("for share nowait"));
    expect(locking).toHaveLength(1);
    for (const part of ['"profiles"', emma, cora])
      expect(locking[0]).toContain(part);
  });

  it("goes when the client's account is purged, if only they could read it", async () => {
    for (const path of EVERYTHING) await read(path);
    const [{ translations }] = (
      await call("/notifications", emma)
    ).body.rows.filter((n: Json) => n.translations);
    await call("/translations/report", emma, "POST", {
      ids: [translations.message.id],
    });
    await db
      .update(schema.profiles)
      .set({ deletedAt: new Date("2026-01-01") })
      .where(eq(schema.profiles.id, emma));
    expect(await new AccountRepository().purgeUserData(emma)).toBe(true);
    const kinds = new Set((await rows()).map((r) => r.entityType));
    expect(kinds).toEqual(
      new Set([
        "workout",
        "workout_program",
        "coach_form",
        "coach_form_version",
        "nutrition_plan",
        "coach_resource",
      ]),
    );
    expect(await db.select().from(schema.contentTranslationReports)).toEqual(
      [],
    );
  });

  it("is no longer shown or made once coaching ends, though originals may be", async () => {
    for (const path of EVERYTHING) await read(path);
    await insert(schema.notifications, {
      userId: emma,
      type: "coach_brief",
      title: "Coach Cora",
      message: "Noch etwas",
      data: { trainerId: cora },
    });
    await endCoachClientRelationship({
      trainerId: cora,
      clientId: emma,
      initiatedBy: "trainer",
    });
    asked = [];
    for (const path of EVERYTHING) {
      const { body } = await call(path, emma);
      expect(JSON.stringify(body), path).not.toContain("EN(");
    }
    const history = (await call("/users/me/form-history", emma)).body.data;
    expect(history.items.some((i: Json) => i.title === "Wochencheck")).toBe(
      true,
    );
    expect(jobs).toEqual([]);
    // A job that was already waiting does nothing.
    await work({
      readerId: emma,
      items: [{ entity: "coach_form", id: id.form }],
    });
    expect(asked).toEqual([]);
  });
});

describe("the switch, the limit and failures", () => {
  it.each([
    ["the switch is off", "TRANSLATION_ENABLED"],
    ["there is no key", "ANTHROPIC_API_KEY"],
    ["only English is on offer", "SHOW_UNRELEASED_LANGUAGES"],
  ])("shows, queues and makes nothing when %s", async (_why, variable) => {
    await read(`/workouts/${id.workout}`);
    asked = [];
    vi.stubEnv(variable, "");
    for (const path of EVERYTHING) {
      const { status, body } = await call(path, emma);
      expect(status, path).toBe(200);
      expect(JSON.stringify(body)).not.toContain("translations");
    }
    expect(jobs).toEqual([]);
    const waiting = { entity: "coach_form" as const, id: id.form };
    await work({ readerId: emma, items: [waiting] });
    expect(asked).toEqual([]);
  });

  it("counts towards the coach's own daily limit, not their AI budget", async () => {
    await read(`/workouts/${id.workout}`);
    const usage = await db.select().from(schema.aiUsageLog);
    expect(usage).toHaveLength(3);
    expect(usage[0]).toMatchObject({
      userId: cora,
      endpoint: CONTENT_TRANSLATION_ENDPOINT,
    });
    expect(Number(usage[0]!.costUsd)).toBeGreaterThan(0);
    expect(await spentInWindowUsd(cora)).toBe(0);
  });

  it("leaves the original when the limit is reached", async () => {
    await insert(schema.aiUsageLog, limitReached());
    const { body } = await read(`/workouts/${id.workout}`);
    expect(body.data.name).toBe("Beintag");
    expect(body.data.translations).toBeUndefined();
    expect(asked).toEqual([]);
  });

  it("keeps what worked when Claude fails, and only retries the rest", async () => {
    claude = (text) => {
      if (text === "Langsam ablassen") throw new Error(`boom ${text}`);
      return { source: "de", text: `EN(${text})` };
    };
    await call(`/workouts/${id.workout}`, emma);
    const job = jobs.shift()!;
    await expect(work(job)).rejects.toThrow(
      "content translation will be retried: translation failed: provider",
    );
    expect(await rowsOf(id.workout)).toHaveLength(2);
    asked = [];
    claude = (text) => ({ source: "de", text: `EN(${text})` });
    await work(job);
    expect(asked).toEqual(["Langsam ablassen"]);
  });

  it("asks again about an unusable answer only after a day", async () => {
    claude = () => ({ source: "??", text: "" });
    await read("/users/me/resources");
    expect((await rows()).map((r) => r.status)).toEqual(["unusable"]);
    expect(jobs).toEqual([]);
    await pg.exec(
      "update content_translations set created_at = now() - interval '25 hours'",
    );
    claude = (text) => ({ source: "de", text: `EN(${text})` });
    const { body } = await read("/users/me/resources");
    expect(body.data.resources[0].translations.title.text).toBe(
      "EN(Dehnübungen)",
    );
    expect(await rows()).toHaveLength(1);
  });

  it("remembers that a text needs no translation or is too long", async () => {
    await db
      .update(schema.workouts)
      .set({ description: "x".repeat(MAX_TRANSLATABLE_CHARS + 1) });
    claude = (text) => ({ source: "en", text });
    await read(`/workouts/${id.workout}`);
    expect((await rowsOf(id.workout)).map((r) => r.status).toSorted()).toEqual([
      "not_needed",
      "not_needed",
      "too_long",
    ]);
    expect(jobs).toEqual([]);
  });

  it("queues what it ran out of time for", async () => {
    const items = [
      { entity: "workout" as const, id: id.workout },
      { entity: "coach_form" as const, id: id.form },
    ];
    const times = [0, 0, 1e9];
    const out = await translateContent(
      { readerId: emma, items },
      () => times.shift() ?? 1e9,
    );
    expect(out).toMatchObject({ saved: 3, left: [items[1]] });
    const send = vi.fn(async () => {});
    setContentTranslationQueueForTests({ send });
    const now = vi.spyOn(Date, "now");
    let t = 1_800_000_000_000;
    now.mockImplementation(() => (t += 50_000));
    await work({ readerId: emma, items: [items[1]!] });
    now.mockRestore();
    expect(send).toHaveBeenCalledWith({ readerId: emma, items: [items[1]] });
  });

  it("queues at most 50 things for one read", async () => {
    await insert(
      schema.notifications,
      Array.from({ length: 60 }, (_, i) => ({
        userId: emma,
        type: "coach_brief",
        title: "Coach Cora",
        message: `Nachricht ${i}`,
        data: { trainerId: cora },
      })),
    );
    await call("/notifications?limit=100", emma);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.items).toHaveLength(MAX_QUEUED_PER_READ);
  });

  it("still shows the original when the queue or the lookup is down", async () => {
    setContentTranslationQueueForTests({
      send: async () => {
        throw new Error("queue down");
      },
    });
    expect((await call(`/workouts/${id.workout}`, emma)).status).toBe(200);
    await pg.exec("alter table content_translations rename to gone");
    try {
      const { status, body } = await call(`/workouts/${id.workout}`, emma);
      expect(status).toBe(200);
      expect(body.data.name).toBe("Beintag");
    } finally {
      await pg.exec("alter table gone rename to content_translations");
    }
  });

  it("drops a queue item it can't read", async () => {
    for (const body of ["", "null", "{}", '{"readerId":"x","items":[{}]}']) {
      expect(parseContentTranslationJob(body)).toBeNull();
      expect(
        await handleContentTranslationEvent({ Records: [{ body }] } as never),
      ).toEqual({ status: "unparseable" });
    }
    expect(
      await handleContentTranslationEvent({ Records: [] } as never),
    ).toEqual({ status: "empty" });
  });

  it("never logs or queues what anyone wrote", async () => {
    for (const path of EVERYTHING) await read(path);
    claude = (text) => {
      throw new Error(`the provider quotes ${text}`);
    };
    await pg.exec("update workouts set name = 'Geheimtag'");
    await call(`/workouts/${id.workout}`, emma);
    const queuedJobs = JSON.stringify(jobs);
    const errors: unknown[] = [];
    await drain().catch((e: unknown) => errors.push(e));
    expect(errors).toHaveLength(1);
    const everything = [
      ...logged,
      queuedJobs,
      `${(errors[0] as Error).stack}`,
    ].join("\n");
    for (const word of ["Beintag", "Geheimtag", "Wochencheck", "EN(", "Emma"])
      expect(everything).not.toContain(word);
  });
});

describe("reporting a translation", () => {
  const report = (ids: string | string[], user: string) =>
    call("/translations/report", user, "POST", { ids: [ids].flat() });
  const reports = () => db.select().from(schema.contentTranslationReports);

  it("records who and which, once, and changes nothing else", async () => {
    const { body } = await read(`/workouts/${id.workout}`);
    const translation = body.data.translations.name;
    expect((await report(translation.id, emma)).status).toBe(204);
    expect((await report(translation.id, emma)).status).toBe(204);
    expect(await reports()).toMatchObject([
      { translationId: translation.id, reporterId: emma },
    ]);
    const again = await call(`/workouts/${id.workout}`, emma);
    expect(again.body.data.translations.name).toEqual(translation);
    // Edited away: so is the report.
    await pg.exec("update workouts set name = 'Neu'");
    expect(await reports()).toEqual([]);
  });

  it("says the same for one that doesn't exist, and nothing without sign-in", async () => {
    expect(await report(randomUUID(), ella)).toEqual({
      status: 204,
      body: null,
    });
    expect(await reports()).toEqual([]);
    const res = await app.handle(
      new Request("http://localhost/translations/report", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [randomUUID()] }),
      }),
    );
    expect(res.status).toBe(401);
    expect((await report("not-an-id", emma)).status).toBe(422);
    expect((await report([], emma)).status).toBe(422);
    const tooMany = Array.from({ length: MAX_IDS_PER_REPORT + 1 }, randomUUID);
    expect((await report(tooMany, emma)).status).toBe(422);
  });

  it("takes everything one line stands for as one report", async () => {
    const { body } = await read(`/workouts/${id.workout}`);
    const { name, description } = body.data.translations;
    const ids = [name.id, description.id];
    // One already reported, one repeated, one edited away since.
    await report(name.id, emma);
    for (let i = 1; i < REPORTS_PER_MINUTE; i++)
      expect((await report([...ids, name.id, randomUUID()], emma)).status).toBe(
        204,
      );
    expect((await reports()).map((r) => r.translationId).sort()).toEqual(
      ids.sort(),
    );
    expect((await report(ids, emma)).status).toBe(429);
  });

  it("limits how fast one person can report", async () => {
    for (let i = 0; i < REPORTS_PER_MINUTE; i++)
      await report(randomUUID(), emma);
    const { status, body } = await report(randomUUID(), emma);
    expect(status).toBe(429);
    expect(body.code).toBe("rate_limited");
  });
});
