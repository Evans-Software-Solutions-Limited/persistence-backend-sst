import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import german from "@persistence/seed/data/workouts.de.json";
import * as schema from "@persistence/db/schema";
import { is, SQL } from "drizzle-orm";
import { getTableConfig, PgDialect, PgTable } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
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
 * PER-246: every read that shows an exercise or a built-in workout, through
 * the real handlers on a real Postgres. The bearer token is the user id, every
 * feature is paid for, and Loadout's model is a stub that records its prompt
 * input. Together has its own tests beside its other ones.
 */
const holder = vi.hoisted(() => ({ db: null as unknown }));
const model = vi.hoisted(() => vi.fn());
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
vi.mock("../entitlement/assertEntitlement", async (original) => ({
  ...(await original<object>()),
  assertEntitlement: async () => ({ allowed: true }),
  evaluateWorkoutTotalCapLock: async () => ({ allowed: true }),
}));
vi.mock("../notifications/push/notificationDispatcher", () => ({
  NotificationDispatcher: class {
    async createAndDispatch() {}
    async dispatchExisting() {}
  },
}));
vi.mock("../ai/aiBudget", () => ({
  AI_BUDGET_EXHAUSTED_BODY: {},
  hasAiBudget: async () => true,
}));
vi.mock("../loadout/engine/remapModel", async (original) => ({
  ...(await original<object>()),
  selectSubstitutes: model,
}));

import { coreErrorHandler } from "../../shared/errorHandler";
import { bootstrapHandler } from "../bootstrap/bootstrapHandler";
import { clientSectionsRoutes } from "../coaching/clientSections/clientSectionsHandlers";
import { coachNotificationsRoutes } from "../coaching/events/coachNotificationsHandlers";
import { practiceHandler } from "../coaching/practice/practiceHandlers";
import { dashboardHandler } from "../dashboard/dashboardHandler";
import { exercisesSubstitutesHandler } from "../exercises/substitutes/exercisesSubstitutesHandler";
import { workoutLoadoutPreviewHandler } from "../loadout/preview/workoutLoadoutPreviewHandler";
import { workoutVariationsCreateHandler } from "../loadout/variations/workoutVariationsCreateHandler";
import { getHomeHandler } from "../progress/getHomeHandler";
import { getRecentPRsHandler } from "../progress/getRecentPRsHandler";
import { SYSTEM_USER_ID } from "../repositories/exerciseRepository";
import { sessionsGetHandler } from "../sessions/get/sessionsGetHandler";
import { sessionsRecordHandler } from "../sessions/record/sessionsRecordHandler";
import { trainersClientDetailGetHandler } from "../trainers/clients/trainersClientDetailGetHandler";
import { trainersMeRecordClientSessionHandler } from "../trainers/sessions/trainersMeRecordClientSessionHandler";
import { trainingRoutes } from "../trainingRoutes";
import { workoutsCreateHandler } from "../workouts/create/workoutsCreateHandler";
import { workoutsGetHandler } from "../workouts/get/workoutsGetHandler";
import { workoutsListHandler } from "../workouts/list/workoutsListHandler";
import { workoutsUpdateHandler } from "../workouts/update/workoutsUpdateHandler";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

const dialect = new PgDialect();
/** A table from the Drizzle mirror: columns, defaults and keys only. */
function ddl(table: PgTable) {
  const { name, columns, primaryKeys } = getTableConfig(table);
  const parts = columns.map((c) => {
    const type = c.enumValues?.length ? "text" : c.getSQLType();
    let initial = "";
    if (is(c.default, SQL)) initial = dialect.sqlToQuery(c.default).sql;
    else if (Array.isArray(c.default) && type.endsWith("[]")) initial = "'{}'";
    else if (c.default !== undefined)
      initial = `'${(typeof c.default === "string"
        ? c.default
        : JSON.stringify(c.default)
      ).replaceAll("'", "''")}'`;
    return `"${c.name}" ${type}${c.primary ? " primary key" : ""}${initial && ` default ${initial}`}`;
  });
  for (const key of primaryKeys)
    parts.push(
      `primary key (${key.columns.map((c) => `"${c.name}"`).join(",")})`,
    );
  return `create table "${name}" (${parts.join(",")});`;
}

const [anna, ben, coach, otherCoach, chest, barbell, dumbbell] = Array.from(
  { length: 7 },
  () => randomUUID(),
);
const id = {
  bench: randomUUID(),
  press: randomUUID(),
  plank: randomUUID(),
  annas: randomUUID(),
  bens: randomUUID(),
  annasDay: randomUUID(),
  bensDay: randomUUID(),
  builtIn: randomUUID(),
  annasSession: randomUUID(),
  bensSession: randomUUID(),
};
const NOW = new Date();
const NOTE = "8-10 reps, squeeze shoulder blades";
const BUILT_IN_ABOUT =
  "Machine-based upper body workout targeting chest, shoulders, back, biceps, and triceps.";

const app = new Elysia()
  .use(coreErrorHandler)
  .use(bootstrapHandler)
  .use(clientSectionsRoutes)
  .use(coachNotificationsRoutes)
  .use(practiceHandler)
  .use(dashboardHandler)
  .use(exercisesSubstitutesHandler)
  .use(workoutLoadoutPreviewHandler)
  .use(workoutVariationsCreateHandler)
  .use(getHomeHandler)
  .use(getRecentPRsHandler)
  .use(sessionsGetHandler)
  .use(sessionsRecordHandler)
  .use(trainersClientDetailGetHandler)
  .use(trainersMeRecordClientSessionHandler)
  .use(trainingRoutes)
  .use(workoutsCreateHandler)
  .use(workoutsGetHandler)
  .use(workoutsListHandler)
  .use(workoutsUpdateHandler);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
async function call(
  user: string,
  path: string,
  lang?: string,
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const url = new URL(path, "http://localhost");
  if (lang !== undefined) url.searchParams.set("lang", lang);
  const response = await app.handle(
    new Request(url, {
      method,
      headers: {
        authorization: `Bearer ${user}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  const text = await response.text();
  return { status: response.status, text, json: JSON.parse(text) as Json };
}
async function ok(...args: Parameters<typeof call>) {
  const result = await call(...args);
  expect(result, result.text).toMatchObject({ status: expect.any(Number) });
  expect([200, 201], result.text).toContain(result.status);
  return result;
}
async function hidden<T>(work: () => Promise<T>) {
  vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
  try {
    return await work();
  } finally {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
  }
}

let pg: PGlite;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
  pg = await PGlite.create({ extensions: { pg_trgm } });
  await pg.exec(
    "create type record_type as enum ('1rm','3rm','5rm','10rm','max_reps','max_weight','max_volume','best_time','longest_distance')",
  );
  for (const table of Object.values(schema))
    if (is(table, PgTable)) await pg.exec(ddl(table));
  for (const table of Object.values(schema)) {
    if (!is(table, PgTable)) continue;
    const { name, indexes } = getTableConfig(table);
    for (const { config } of indexes) {
      const columns = config.columns.map((c) => "name" in c && c.name);
      if (config.unique && columns.every(Boolean))
        await pg.exec(
          `create unique index on "${name}" (${columns.map((c) => `"${c}"`).join(",")})${config.where ? ` where ${dialect.sqlToQuery(config.where).sql}` : ""}`,
        );
    }
  }
  const db = drizzle(pg, { schema });
  // In the migrations but not the mirror.
  await pg.exec(
    "create unique index on workouts (created_by, client_request_id)",
  );
  // postgres.js answers a raw query with the rows themselves.
  const execute = db.execute.bind(db);
  holder.db = Object.assign(db, {
    execute: async (query: SQL) => (await execute(query)).rows,
  });

  await db.insert(schema.profiles).values([
    { id: anna, fullName: "Anna", timezone: "UTC" },
    { id: ben, fullName: "Ben", timezone: "UTC" },
    { id: coach, fullName: "Kim", role: "personal_trainer", timezone: "UTC" },
    { id: otherCoach, fullName: "Lee", role: "personal_trainer" },
    { id: SYSTEM_USER_ID, fullName: "System" },
  ]);
  await db.insert(schema.ptClientRelationships).values(
    [anna].map((clientId) => ({
      trainerId: coach,
      clientId,
      status: "active" as const,
      activatedAt: new Date(NOW.getTime() - 90 * 86_400_000),
    })) as (typeof schema.ptClientRelationships.$inferInsert)[],
  );
  await db
    .insert(schema.muscleGroups)
    .values({ id: chest, name: "chest", displayName: "Chest" } as never);
  await db.insert(schema.equipmentTypes).values([
    { id: barbell, name: "Barbell" },
    { id: dumbbell, name: "Dumbbells" },
  ] as never);
  const exercise = (
    exerciseId: string,
    name: string,
    createdBy: string,
    kit: string[] = [],
  ) => ({
    id: exerciseId,
    name,
    createdBy,
    category: "strength" as const,
    primaryMuscles: [chest],
    equipmentRequired: kit,
    isPublic: createdBy === SYSTEM_USER_ID,
  });
  await db
    .insert(schema.exercises)
    .values([
      exercise(id.bench, "Bench Press", SYSTEM_USER_ID, [barbell]),
      exercise(id.press, "Dumbbell Press", SYSTEM_USER_ID, [dumbbell]),
      exercise(id.plank, "Plank", SYSTEM_USER_ID),
      exercise(id.annas, "Annas Curl", anna),
      exercise(id.bens, "Bens Row", ben),
    ]);
  await db.insert(schema.exerciseTranslations).values(
    [
      [id.bench, "Bankdrücken"],
      // Sorts last in German and first in English, to show the order is kept.
      [id.press, "Zweihanteldrücken"],
    ].map(([exerciseId, name]) => ({
      exerciseId: exerciseId!,
      language: "de" as const,
      name: name!,
      sourceHash: "x",
      status: "machine" as const,
    })),
  );
  const workout = (
    workoutId: string,
    name: string,
    createdBy: string,
    isBuiltIn = false,
  ) => ({
    id: workoutId,
    name,
    createdBy,
    description: isBuiltIn ? BUILT_IN_ABOUT : "Mine",
    visibility: isBuiltIn ? ("public" as const) : ("private" as const),
  });
  await db.insert(schema.workouts).values([
    workout(id.builtIn, "Upper Body", SYSTEM_USER_ID, true),
    // The built-in workout's words, but Anna's own copy of them.
    workout(id.annasDay, "Upper Body", anna),
    workout(id.bensDay, "Bens Day", ben),
  ]);
  const rows = (workoutId: string, exerciseIds: string[]) =>
    exerciseIds.map((exerciseId, sortOrder) => ({
      workoutId,
      exerciseId,
      sortOrder,
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 10,
      notes: NOTE,
    }));
  await db
    .insert(schema.workoutExercises)
    .values([
      ...rows(id.builtIn, [id.bench, id.plank]),
      ...rows(id.annasDay, [id.bench, id.plank, id.annas]),
      ...rows(id.bensDay, [id.bench, id.bens]),
    ]);
  const annasLifts = [id.bench, id.plank, id.annas];
  const bensLifts = [id.bench, id.bens];
  const before = new Date(NOW.getTime() - 80 * 86_400_000);
  for (const [user, sessionId, workoutId, exerciseIds, at] of [
    // An earlier, lighter one, so the later ones beat something.
    [anna, randomUUID(), id.annasDay, annasLifts, before],
    [ben, randomUUID(), id.bensDay, bensLifts, before],
    [anna, id.annasSession, id.annasDay, annasLifts, NOW],
    [ben, id.bensSession, id.bensDay, bensLifts, NOW],
  ] as const) {
    await db.insert(schema.workoutSessions).values({
      id: sessionId,
      userId: user,
      workoutId,
      name: "Upper Body",
      status: "completed",
      startedAt: at,
      completedAt: at,
    });
    for (const [sortOrder, exerciseId] of exerciseIds.entries()) {
      const sessionExerciseId = randomUUID();
      const setId = randomUUID();
      await db.insert(schema.sessionExercises).values({
        id: sessionExerciseId,
        sessionId,
        exerciseId,
        sortOrder,
      });
      await db.insert(schema.exerciseSets).values({
        id: setId,
        sessionExerciseId,
        setNumber: 1,
        reps: 5,
        weightKg: at === NOW ? "60" : "40",
        isCompleted: true,
      } as typeof schema.exerciseSets.$inferInsert);
      if (at !== NOW) continue;
      await db.insert(schema.personalRecords).values({
        userId: user,
        exerciseId,
        recordType: "max_weight",
        value: "60",
        achievedAt: new Date(NOW.getTime() + sortOrder),
        setId,
      });
    }
    // What the dashboard's record of the week is chosen from.
    if (at === NOW)
      await db.insert(schema.personalRecords).values({
        userId: user,
        exerciseId: id.bench,
        recordType: "1rm",
        value: "70",
        achievedAt: new Date(NOW.getTime() + 10),
      });
  }
  // The first read of a person's streak saves it, so do that before comparing.
  for (const user of [anna, ben]) await ok(user, "/users/me/bootstrap");
});
afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await pg.close();
});
beforeEach(() => {
  model.mockReset();
  model.mockResolvedValue({
    selections: new Map([
      [0, { sortOrder: 0, exerciseId: id.press, reason: "Fits" }],
    ]),
    usage: { modelId: "stub", latencyMs: 1, inputTokens: 1, outputTokens: 1 },
  });
});

const today = NOW.toISOString().slice(0, 10);
type Read = { path: string; plank?: boolean; annas?: boolean };
/** What Anna reads. Not every one shows the untranslated or the custom one. */
const ANNA: Record<string, Read> = {
  "my workouts": { path: "/workouts" },
  "one workout": { path: `/workouts/${id.annasDay}` },
  "recent records": { path: "/users/me/prs" },
  "records of one exercise": {
    path: `/users/me/prs?exerciseId=${id.bench}`,
    plank: false,
    annas: false,
  },
  home: { path: "/users/me/home" },
  bootstrap: { path: "/users/me/bootstrap" },
  "the dashboard": { path: "/dashboard", plank: false, annas: false },
  "a finished session": { path: `/sessions/${id.annasSession}?summary=true` },
  "muscle volume": { path: "/users/me/muscle-volume?days=7" },
  "a history day": {
    path: `/users/me/history?date=${today}`,
  },
  "the recap": { path: "/users/me/recap?period=week" },
};
/** What Anna's coach reads about her. */
const COACH: Record<string, Read> = {
  "client detail": { path: `/trainers/me/clients/${anna}` },
  // Shows each day's first record only.
  "training week": {
    path: `/trainers/me/clients/${anna}/training-week`,
    plank: false,
    annas: false,
  },
  "training review": {
    path: `/trainers/me/clients/${anna}/training-review`,
  },
  practice: { path: "/trainers/me/practice" },
};
const READS = [
  ...Object.entries(ANNA).map(([name, read]) => ({
    name,
    user: anna,
    ...read,
  })),
  ...Object.entries(COACH).map(([name, read]) => ({
    name: `coach: ${name}`,
    user: coach,
    ...read,
  })),
];

const germanWorkouts = german.text;
/** Puts the English back, so nothing but those words can differ. */
const inEnglish = (text: string) =>
  Object.entries({
    [germanWorkouts[BUILT_IN_ABOUT]]: BUILT_IN_ABOUT,
    [germanWorkouts["Upper Body"]]: "Upper Body",
    [germanWorkouts[NOTE]]: NOTE,
    Bankdrücken: "Bench Press",
  }).reduce((all, [german, english]) => all.replaceAll(german, english), text);

describe.each(READS)("$name", ({ user, path, plank = true, annas = true }) => {
  it("is unchanged with no language, and the same as asking for English", async () => {
    const plain = await ok(user, path);
    expect(plain.text).toContain("Bench Press");
    expect(plain.text).not.toContain("Bankdrücken");
    expect((await ok(user, path, "en")).json).toEqual(plain.json);
  });

  it("differs in German by the translated names only", async () => {
    const german = await ok(user, path, "de");
    expect(german.text).toContain("Bankdrücken");
    expect(german.text.includes("Plank")).toBe(plank);
    expect(german.text.includes("Annas Curl")).toBe(annas);
    expect(JSON.parse(inEnglish(german.text))).toEqual(
      (await ok(user, path)).json,
    );
  });

  it("is English while German is hidden", async () => {
    const plain = await ok(user, path);
    expect((await hidden(() => ok(user, path, "de"))).json).toEqual(plain.json);
  });

  it("refuses a language it doesn't have", async () => {
    expect((await call(user, path, "fr")).status).toBe(422);
  });
});

describe("someone else's data", () => {
  it.each(Object.entries(ANNA))(
    "%s: Ben gets only his own",
    async (name, r) => {
      const { status, text } = await call(ben, r.path, "de");
      expect(text).not.toContain("Annas");
      if (r.path.includes(id.annasDay) || r.path.includes(id.annasSession))
        expect(status).toBe(404);
      else {
        expect(status, name).toBe(200);
        expect(text).toContain("Bankdrücken");
      }
    },
  );

  it.each(Object.entries(COACH))(
    "%s: shows nothing to someone who isn't the coach",
    async (_, r) => {
      const { status, text } = await call(ben, r.path, "de");
      expect(status).toBe(403);
      expect(text).not.toContain("Bankdrücken");
    },
  );
});

describe("built-in workouts", () => {
  const read = async (lang?: string) =>
    (await ok(anna, "/workouts?type=default", lang)).json.data as Json[];

  it("are in German, with their exercises and notes", async () => {
    const [workout, ...others] = await read("de");
    expect(others).toEqual([]);
    expect(workout).toMatchObject({
      id: id.builtIn,
      name: "Oberkörper",
      description:
        "Oberkörper-Workout an Maschinen für Brust, Schultern, Rücken, Bizeps und Trizeps.",
    });
    expect(
      workout.exercises.map((row: Json) => [row.exercise.name, row.notes]),
    ).toEqual([
      ["Bankdrücken", "8–10 Wiederholungen, zieh die Schulterblätter zusammen"],
      ["Plank", "8–10 Wiederholungen, zieh die Schulterblätter zusammen"],
    ]);
    expect(
      (await ok(anna, `/workouts/${id.builtIn}`, "de")).json.data,
    ).toMatchObject({ name: "Oberkörper" });
  });

  it("stay English with no language and while German is hidden", async () => {
    const plain = await read();
    expect(plain[0]).toMatchObject({ name: "Upper Body" });
    expect(plain[0].exercises[0].notes).toBe(NOTE);
    expect(await hidden(() => read("de"))).toEqual(plain);
  });

  it("are German on the dashboard too, beside a copy that isn't touched", async () => {
    const recent = (await ok(anna, "/dashboard", "de")).json.data
      .recentWorkouts as Json[];
    expect(recent.find((w) => w.id === id.annasDay)).toMatchObject({
      name: "Upper Body",
      description: "Mine",
    });
    expect(recent.find((w) => w.id === id.builtIn)).toMatchObject({
      name: "Oberkörper",
    });
  });
});

describe("answers to a save", () => {
  const plan = (exerciseIds: string[]) =>
    exerciseIds.map((exerciseId, sortOrder) => ({
      exerciseId,
      sortOrder,
      targetSets: 3,
    }));
  const exerciseNames = (r: { json: Json }) =>
    r.json.data.exercises.map((row: Json) => row.exercise.name);

  it("a workout: created, sent again and changed", async () => {
    const create = (lang?: string, key: string = randomUUID()) =>
      ok(
        anna,
        "/workouts",
        lang,
        "POST",
        { name: "New", exercises: plan([id.bench, id.annas, id.plank]) },
        { "idempotency-key": key },
      );
    const german = ["Bankdrücken", "Annas Curl", "Plank"];
    const english = ["Bench Press", "Annas Curl", "Plank"];
    const key = randomUUID();
    const first = await create("de", key);
    expect(exerciseNames(first)).toEqual(german);
    const again = await create("de", key);
    expect(again.json.data.id).toBe(first.json.data.id);
    expect(exerciseNames(again)).toEqual(german);
    expect(exerciseNames(await create())).toEqual(english);
    expect(exerciseNames(await hidden(() => create("de")))).toEqual(english);

    const change = (lang?: string) =>
      ok(anna, `/workouts/${first.json.data.id}`, lang, "PATCH", {
        name: "Newer",
      });
    expect(exerciseNames(await change("de"))).toEqual(german);
    expect(exerciseNames(await change())).toEqual(english);
    expect(exerciseNames(await hidden(() => change("de")))).toEqual(english);
    expect(
      (
        await call(ben, `/workouts/${first.json.data.id}`, "de", "PATCH", {
          name: "Mine now",
        })
      ).status,
    ).toBe(404);
  });

  it("a saved Loadout setup", async () => {
    const save = (lang?: string) =>
      ok(anna, `/workouts/${id.annasDay}/variations`, lang, "POST", {
        name: "Hotel",
        sourceEquipmentTypeIds: [barbell],
        exercises: plan([id.bench, id.annas, id.plank]),
      });
    expect(exerciseNames(await save("de"))).toEqual([
      "Bankdrücken",
      "Annas Curl",
      "Plank",
    ]);
    const english = ["Bench Press", "Annas Curl", "Plank"];
    expect(exerciseNames(await save())).toEqual(english);
    expect(exerciseNames(await hidden(() => save("de")))).toEqual(english);
  });

  it("a recorded session: new records, and the same ones when sent again", async () => {
    let weightKg = 100;
    const record = async (user: string, own: string, lang?: string) => {
      weightKg += 10;
      const body = {
        clientSessionId: randomUUID(),
        name: "Session",
        status: "completed",
        startedAt: NOW.toISOString(),
        completedAt: NOW.toISOString(),
        exercises: [id.bench, id.plank, own].map((exerciseId, sortOrder) => ({
          exerciseId,
          sortOrder,
          sets: [{ setNumber: 1, reps: 5, weightKg, isCompleted: true }],
        })),
      };
      const names = async () => [
        ...new Set(
          (
            await ok(user, "/sessions/record", lang, "POST", body)
          ).json.data.personalRecords.map((r: Json) => r.exerciseName),
        ),
      ];
      const first = await names();
      // The answer to a retry is rebuilt from what was saved.
      expect((await names()).sort()).toEqual([...first].sort());
      return first.sort();
    };
    expect(await record(anna, id.annas, "de")).toEqual([
      "Annas Curl",
      "Bankdrücken",
      "Plank",
    ]);
    const english = ["Annas Curl", "Bench Press", "Plank"];
    expect(await record(anna, id.annas)).toEqual(english);
    expect(await hidden(() => record(anna, id.annas, "de"))).toEqual(english);
    // His first plank, so not a record yet.
    expect(await record(ben, id.bens, "de")).toEqual([
      "Bankdrücken",
      "Bens Row",
    ]);
  });
});

describe("the coach's notice of a new record", () => {
  const FEED = "/trainers/me/notifications?kind=record_hit";
  const shown = async (lang?: string) =>
    (await ok(coach, FEED, lang)).json.data as Json[];
  const names = (events: Json[]) =>
    events.map((e) => e.payload.records.map((r: Json) => r.exerciseName));

  beforeAll(async () => {
    // Only this one: the sessions saved above wrote theirs too.
    await pg.exec("delete from coach_events");
    // Anna's app is in German; what is saved for her coach is still English.
    await ok(anna, "/sessions/record", "de", "POST", {
      clientSessionId: randomUUID(),
      name: "Heavy",
      status: "completed",
      startedAt: NOW.toISOString(),
      completedAt: NOW.toISOString(),
      exercises: [id.bench, id.plank, id.annas].map(
        (exerciseId, sortOrder) => ({
          exerciseId,
          sortOrder,
          sets: [{ setNumber: 1, reps: 1, weightKg: 250, isCompleted: true }],
        }),
      ),
    });
  });

  it("shows the names in the coach's language, and keeps the saved ones", async () => {
    const english = await shown();
    expect(names(english)).toHaveLength(1);
    const once = (events: Json[]) => [...new Set(names(events)[0])].sort();
    expect(once(english)).toEqual(["Annas Curl", "Bench Press", "Plank"]);
    const german = await shown("de");
    expect(once(german)).toEqual(["Annas Curl", "Bankdrücken", "Plank"]);
    // Everything else in the notice is the same.
    expect(JSON.parse(inEnglish(JSON.stringify(german)))).toEqual(english);
    expect(await shown("en")).toEqual(english);
    expect(await hidden(() => shown("de"))).toEqual(english);
    const saved = await pg.query<{ payload: Json }>(
      "select payload from coach_events where kind = 'record_hit'",
    );
    expect(JSON.stringify(saved.rows)).toContain("Bench Press");
    expect(JSON.stringify(saved.rows)).not.toContain("Bankdrücken");
  });

  it("keeps the saved name of a custom or deleted exercise", async () => {
    const gone = randomUUID();
    await pg.query(
      `insert into coach_events (trainer_id, client_id, kind, payload, dedupe_key, occurred_at)
       values ($1, $2, 'record_hit', $3, 'custom', now())`,
      [
        coach,
        anna,
        JSON.stringify({
          records: [
            { exerciseId: id.annas, exerciseName: "Annas old name" },
            { exerciseId: gone, exerciseName: "Gone" },
            { exerciseId: id.bench, exerciseName: "Bench Press" },
          ],
        }),
      ],
    );
    expect(names(await shown("de"))).toContainEqual([
      "Annas old name",
      "Gone",
      "Bankdrücken",
    ]);
  });

  it("leaves other notices alone, and refuses an unknown language", async () => {
    const other = "/trainers/me/notifications?kind=workout_completed";
    const english = await ok(coach, other);
    expect(english.json.data).toHaveLength(1);
    expect((await ok(coach, other, "de")).json.data).toEqual(english.json.data);
    expect((await call(coach, FEED, "fr")).status).toBe(422);
  });

  it("isn't shown to anyone but that coach", async () => {
    expect((await call(ben, FEED, "de")).status).toBe(403);
    const { json } = await ok(otherCoach, FEED, "de");
    expect(json.data).toEqual([]);
  });
});

describe("a session the coach logs", () => {
  it("answers with the records' names in the coach's language", async () => {
    let weightKg = 300;
    const log = async (lang?: string, actor = coach) => {
      weightKg += 10;
      return call(
        actor,
        `/trainers/me/clients/${anna}/sessions/record`,
        lang,
        "POST",
        {
          clientSessionId: randomUUID(),
          status: "completed",
          startedAt: NOW.toISOString(),
          completedAt: NOW.toISOString(),
          exercises: [id.bench, id.plank, id.annas].map(
            (exerciseId, sortOrder) => ({
              exerciseId,
              sortOrder,
              sets: [{ setNumber: 1, reps: 5, weightKg, isCompleted: true }],
            }),
          ),
        },
      );
    };
    const names = async (response: ReturnType<typeof log>) => {
      const { status, json, text } = await response;
      expect(status, text).toBe(201);
      return [
        ...new Set(json.data.personalRecords.map((r: Json) => r.exerciseName)),
      ].sort();
    };
    const english = ["Annas Curl", "Bench Press", "Plank"];
    expect(await names(log("de"))).toEqual([
      "Annas Curl",
      "Bankdrücken",
      "Plank",
    ]);
    expect(await names(log())).toEqual(english);
    expect(await hidden(() => names(log("de")))).toEqual(english);
    expect((await log("de", otherCoach)).status).toBe(403);
  });
});

describe("swap suggestions", () => {
  const suggest = async (lang?: string, user = anna) => {
    const { data } = (
      await ok(
        user,
        `/exercises/substitutes?forExerciseId=${id.bench}&equipment=${dumbbell}`,
        lang,
      )
    ).json;
    return [...data.best, ...data.others] as Json[];
  };

  it("keep the English order and show the translated names", async () => {
    const english = await suggest();
    const german = await suggest("de");
    expect(german.map((e) => e.id)).toEqual(english.map((e) => e.id));
    const shown = Object.fromEntries(german.map((e) => [e.id, e.name]));
    expect(shown).toEqual({
      [id.press]: "Zweihanteldrücken",
      [id.plank]: "Plank",
      [id.annas]: "Annas Curl",
    });
    expect(english.map((e) => e.name)).toContain("Dumbbell Press");
    expect(await suggest("en")).toEqual(english);
    expect(await hidden(() => suggest("de"))).toEqual(english);
  });

  describe("searched", () => {
    const find = async (search: string, lang?: string, user = anna) => {
      const { data } = (
        await ok(
          user,
          `/exercises/substitutes?forExerciseId=${id.plank}&equipment=${barbell}&search=${encodeURIComponent(search)}`,
          lang,
        )
      ).json;
      return {
        best: data.best.map((e: Json) => e.name),
        others: data.others.map((e: Json) => e.name),
      };
    };

    it.each([
      ["Bankdrücken", ["Bankdrücken"], []],
      ["bankdr", ["Bankdrücken"], []],
      // By its English name, or a word of each.
      ["bench press", ["Bankdrücken"], []],
      ["bench-drücken", ["Bankdrücken"], []],
      ["drücken", ["Bankdrücken"], ["Zweihanteldrücken"]],
      ["press", ["Bankdrücken"], ["Zweihanteldrücken"]],
      ["curl", ["Annas Curl"], []],
      ["100%", [], []],
    ])("%s, in German", async (search, best, others) => {
      expect(await find(search, "de")).toEqual({ best, others });
    });

    it("is unchanged in English and while German is hidden", async () => {
      const press = { best: ["Bench Press"], others: ["Dumbbell Press"] };
      const none = { best: [], others: [] };
      expect(await find("press")).toEqual(press);
      expect(await find("press", "en")).toEqual(press);
      expect(await find("Bankdrücken")).toEqual(none);
      expect(await hidden(() => find("Bankdrücken", "de"))).toEqual(none);
      expect(await hidden(() => find("press", "de"))).toEqual(press);
    });

    it("never finds someone else's custom exercise", async () => {
      expect(await find("curl", "de", ben)).toEqual({ best: [], others: [] });
    });
  });

  it("never offer someone else's custom exercise", async () => {
    expect((await suggest("de", ben)).map((e) => e.name).sort()).toEqual([
      "Bens Row",
      "Plank",
      "Zweihanteldrücken",
    ]);
  });
});

describe("a Loadout preview", () => {
  const preview = async (workoutId: string, lang?: string, user = anna) =>
    (
      await ok(user, `/workouts/${workoutId}/loadout/preview`, lang, "POST", {
        equipmentTypeIds: [dumbbell],
      })
    ).json.data as Json;
  const shown = (data: Json) =>
    data.rows.map((row: Json) => [row.exercise.name, row.notes]);

  it("asks the model in English and answers in German", async () => {
    expect(shown(await preview(id.annasDay, "de"))).toEqual([
      ["Zweihanteldrücken", NOTE],
      ["Plank", NOTE],
      ["Annas Curl", NOTE],
    ]);
    const asked = JSON.stringify(model.mock.calls);
    expect(asked).toContain("Bench Press");
    expect(asked).toContain("Dumbbell Press");
    expect(asked).not.toMatch(/Bankdrücken|Zweihanteldrücken/);

    model.mockClear();
    const english = await preview(id.annasDay);
    expect(shown(english)[0][0]).toBe("Dumbbell Press");
    // The same question whatever the language.
    const { calls } = model.mock;
    expect(asked.replace(/"timeoutMs":\d+/, "")).toBe(
      JSON.stringify(calls).replace(/"timeoutMs":\d+/, ""),
    );
    expect(await hidden(() => preview(id.annasDay, "de"))).toEqual(english);
  });

  it("translates a built-in workout's own text", async () => {
    const data = await preview(id.builtIn, "de", ben);
    expect(data.parentName).toBe("Oberkörper");
    expect(shown(data)[1]).toEqual([
      "Plank",
      "8–10 Wiederholungen, zieh die Schulterblätter zusammen",
    ]);
    expect((await preview(id.builtIn, undefined, ben)).parentName).toBe(
      "Upper Body",
    );
  });

  it("translates a plan that needs no swap", async () => {
    const data = (
      await ok(anna, `/workouts/${id.annasDay}/loadout/preview`, "de", "POST", {
        equipmentTypeIds: [barbell, dumbbell],
      })
    ).json.data;
    expect(shown(data)[0][0]).toBe("Bankdrücken");
    expect(model).not.toHaveBeenCalled();
  });

  it("isn't open to someone else", async () => {
    expect(
      (
        await call(
          ben,
          `/workouts/${id.annasDay}/loadout/preview`,
          "de",
          "POST",
          { equipmentTypeIds: [dumbbell] },
        )
      ).status,
    ).toBe(404);
  });
});
