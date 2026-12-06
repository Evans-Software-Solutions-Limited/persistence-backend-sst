import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { is, SQL } from "drizzle-orm";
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
 * PER-221 — `GET /trainers/me/clients/:clientId/expected-week` through the
 * real handler on PGlite: the Next workout against the target, form states,
 * the Check-ins switch, and two-coach / two-user isolation. Only the JWT is
 * stubbed (bearer token = user id).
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
import { coreErrorHandler } from "../../../../shared/errorHandler";
import { clientSectionsRoutes } from "../clientSectionsHandlers";

const TABLES = [
  schema.profiles,
  schema.ptClientRelationships,
  schema.coachClientSettings,
  schema.clientDataAccessLog,
  schema.workoutSessions,
  schema.nutritionEntries,
  schema.nutritionTargetHistory,
  schema.workouts,
  schema.workoutPrograms,
  schema.programAssignments,
  schema.workoutAssignments,
  schema.coachForms,
  schema.coachFormSchedules,
  schema.coachFormScheduleClients,
  schema.coachFormRequests,
  schema.coachDataSharingAreas,
];

const dialect = new PgDialect();

/** A table from the Drizzle mirror: columns, defaults, PKs, no FKs. */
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
            : Array.isArray(c.default)
              ? type.endsWith("[]")
                ? "'{}'"
                : `'${JSON.stringify(c.default)}'`
              : typeof c.default === "object"
                ? `'${JSON.stringify(c.default)}'`
                : String(c.default as number | boolean | bigint));
    }
    return `"${c.name}" ${type}${c.notNull ? " not null" : ""}${c.primary ? " primary key" : ""}${def}`;
  });
  for (const pk of cfg.primaryKeys)
    columns.push(
      `primary key (${pk.columns.map((c) => `"${c.name}"`).join(",")})`,
    );
  return `create table "${cfg.name}" (${columns.join(",")});`;
}

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;

const app = new Elysia().use(coreErrorHandler).use(clientSectionsRoutes);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function get(
  clientId: string,
  actor: string | null,
): Promise<{ status: number; json: Json }> {
  const res = await app.handle(
    new Request(
      `http://localhost/trainers/me/clients/${clientId}/expected-week`,
      { headers: actor ? { authorization: `Bearer ${actor}` } : {} },
    ),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

// A Wednesday, midday in London.
const NOW = "2026-11-25T12:00:00Z";
const ATHLETE_A = randomUUID();
const ATHLETE_B = randomUUID();
const COACH_A = randomUUID();
const COACH_B = randomUUID();
const PLAIN_USER = randomUUID();

async function relate(trainerId: string, clientId: string): Promise<string> {
  const id = randomUUID();
  await db.insert(schema.ptClientRelationships).values({
    id,
    trainerId,
    clientId,
    status: "active",
    activatedAt: new Date("2026-10-01T00:00:00Z"),
  } as typeof schema.ptClientRelationships.$inferInsert);
  return id;
}

async function settings(
  relationshipId: string,
  trainerId: string,
  clientId: string,
  values: {
    trackTraining?: boolean;
    sessionsPerWeek?: number;
    features?: Record<string, boolean>;
  },
) {
  await db.insert(schema.coachClientSettings).values({
    relationshipId,
    trainerId,
    clientId,
    trackTraining: values.trackTraining ?? false,
    sessionsPerWeek: values.sessionsPerWeek ?? null,
    features: values.features ?? {},
  });
}

async function session(userId: string, completedAt: string) {
  await db.insert(schema.workoutSessions).values({
    id: randomUUID(),
    userId,
    name: "Session",
    status: "completed",
    startedAt: new Date(Date.parse(completedAt) - 3_000_000),
    completedAt: new Date(completedAt),
  });
}

/** A sequence programme from `trainerId`: the first workout done, then Next. */
async function programme(
  trainerId: string,
  clientId: string,
  names: [string, string],
  scheduleMode: "sequence" | "dated" = "sequence",
) {
  const programId = randomUUID();
  const assignmentId = randomUUID();
  await db.insert(schema.workoutPrograms).values({
    id: programId,
    name: "Lean bulk",
    createdBy: trainerId,
    daysPerWeek: 4,
  } as typeof schema.workoutPrograms.$inferInsert);
  await db.insert(schema.programAssignments).values({
    id: assignmentId,
    programId,
    clientId,
    assignedBy: trainerId,
    startDate: "2026-10-01",
    status: "started",
    scheduleMode,
  });
  for (const [i, name] of names.entries()) {
    const workoutId = randomUUID();
    await db.insert(schema.workouts).values({
      id: workoutId,
      name,
      createdBy: trainerId,
    });
    await db.insert(schema.workoutAssignments).values({
      trainerId,
      clientId,
      workoutId,
      assignedDate: "2026-10-01",
      status: i === 0 ? "completed" : "assigned",
      programAssignmentId: assignmentId,
      sequenceIndex: scheduleMode === "sequence" ? i : null,
      dueDate: scheduleMode === "dated" ? "2026-11-26" : null,
    });
  }
}

/** A form from `trainerId` with one rule reaching every client. */
async function formWithRule(
  trainerId: string,
  title: string,
  rule: {
    trigger: string;
    weekday?: number;
    timeLocal?: string;
    reminders?: { afterHours: number }[];
  },
): Promise<{ formId: string; scheduleId: string }> {
  const formId = randomUUID();
  const scheduleId = randomUUID();
  await db.insert(schema.coachForms).values({ id: formId, trainerId, title });
  await db.insert(schema.coachFormSchedules).values({
    id: scheduleId,
    trainerId,
    formId,
    trigger: rule.trigger,
    audience: "all_clients",
    weekday: rule.weekday ?? null,
    timeLocal: rule.timeLocal ?? null,
    reminders: rule.reminders ?? [],
  });
  return { formId, scheduleId };
}

async function request(values: {
  trainerId: string;
  clientId: string;
  relationshipId: string;
  formId: string;
  scheduleId: string;
  trigger: string;
  sentAt: string;
  status?: string;
  completedAt?: string;
}) {
  await db.insert(schema.coachFormRequests).values({
    trainerId: values.trainerId,
    clientId: values.clientId,
    relationshipId: values.relationshipId,
    formId: values.formId,
    formVersionId: randomUUID(),
    scheduleId: values.scheduleId,
    trigger: values.trigger,
    periodKey: randomUUID(),
    sentAt: new Date(values.sentAt),
    status: values.status ?? "pending",
    completedAt: values.completedAt ? new Date(values.completedAt) : null,
  });
}

beforeAll(async () => {
  pg = await PGlite.create();
  for (const table of TABLES) await pg.exec(ddl(table));
  db = drizzle(pg, { schema });
  holder.db = db;
  // postgres.js returns raw `execute` rows as an array; PGlite wraps them.
  const execute = db.execute.bind(db);
  vi.spyOn(db, "execute").mockImplementation(
    (async (query: Parameters<typeof execute>[0]) =>
      (await execute(query)).rows) as unknown as typeof db.execute,
  );
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  await db.insert(schema.profiles).values([
    { id: ATHLETE_A, fullName: "Sam Patel", timezone: "Europe/London" },
    { id: ATHLETE_B, fullName: "Lena Okafor", timezone: "Europe/London" },
    { id: COACH_A, fullName: "Ellie", role: "personal_trainer" },
    { id: COACH_B, fullName: "Marcus", role: "personal_trainer" },
    { id: PLAIN_USER, fullName: "Not a coach", role: "user" },
  ]);
});

afterEach(async () => {
  vi.useRealTimers();
  for (const table of TABLES)
    await pg.exec(`truncate "${getTableConfig(table).name}"`);
});

describe("GET /trainers/me/clients/:clientId/expected-week", () => {
  it("lists Next against the target and each form's state (C10f)", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await settings(rel, COACH_A, ATHLETE_A, {
      trackTraining: true,
      sessionsPerWeek: 4,
    });
    for (const at of [
      "2026-11-20T08:00:00Z",
      "2026-11-22T08:00:00Z",
      "2026-11-24T08:00:00Z",
    ])
      await session(ATHLETE_A, at);
    // Outside the 7 days.
    await session(ATHLETE_A, "2026-11-17T08:00:00Z");
    await programme(COACH_A, ATHLETE_A, ["Upper B", "Lower B"]);

    const review = await formWithRule(COACH_A, "Progress review", {
      trigger: "once",
      reminders: [{ afterHours: 48 }],
    });
    await request({
      trainerId: COACH_A,
      clientId: ATHLETE_A,
      relationshipId: rel,
      ...review,
      trigger: "once",
      sentAt: "2026-11-24T09:00:00Z",
    });
    const weekly = await formWithRule(COACH_A, "Weekly check-in", {
      trigger: "weekly",
      weekday: 7,
      timeLocal: "09:00",
    });
    await request({
      trainerId: COACH_A,
      clientId: ATHLETE_A,
      relationshipId: rel,
      ...weekly,
      trigger: "weekly",
      sentAt: "2026-11-22T09:00:00Z",
      status: "completed",
      completedAt: "2026-11-22T10:14:00Z",
    });
    // Never sent yet: its first send is this Friday.
    const friday = await formWithRule(COACH_A, "Friday weigh-in", {
      trigger: "weekly",
      weekday: 5,
      timeLocal: "09:00",
    });

    const res = await get(ATHLETE_A, COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data).toEqual({
      workout: {
        name: "Lower B",
        programmeName: "Lean bulk",
        done: 3,
        target: 4,
        status: "notYet",
      },
      forms: [
        {
          formId: review.formId,
          title: "Progress review",
          status: "outstanding",
          sentAt: "2026-11-24T09:00:00.000Z",
          dueAt: null,
          reminderAt: "2026-11-26T09:00:00.000Z",
          nextSendAt: null,
          doneAt: null,
        },
        {
          formId: friday.formId,
          title: "Friday weigh-in",
          status: "notSent",
          sentAt: null,
          dueAt: null,
          reminderAt: null,
          nextSendAt: "2026-11-27T09:00:00.000Z",
          doneAt: null,
        },
        // Sent Sun 22 Nov (this period) and answered: Done, not "Not sent
        // yet" for next Sunday (Inspector Brad, #634).
        {
          formId: weekly.formId,
          title: "Weekly check-in",
          status: "done",
          sentAt: null,
          dueAt: null,
          reminderAt: null,
          nextSendAt: null,
          doneAt: "2026-11-22T10:14:00.000Z",
        },
      ],
      asOf: "2026-11-25T12:00:00.000Z",
    });
    // The read is logged to the coach read-audit.
    const log = await db.select().from(schema.clientDataAccessLog);
    expect(log.map((l) => l.dataCategory)).toEqual(["expected_week"]);
  });

  it("nothing set up: no workout row and no forms", async () => {
    await relate(COACH_A, ATHLETE_A);
    const res = await get(ATHLETE_A, COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data).toMatchObject({ workout: null, forms: [] });
  });

  it("a dated programme has no Next: the target alone", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await settings(rel, COACH_A, ATHLETE_A, {
      trackTraining: true,
      sessionsPerWeek: 3,
    });
    await programme(COACH_A, ATHLETE_A, ["Upper", "Lower"], "dated");
    const res = await get(ATHLETE_A, COACH_A);
    expect(res.json.data.workout).toEqual({
      name: null,
      programmeName: null,
      done: 0,
      target: 3,
      status: "notYet",
    });
  });

  it("PER-212: Workouts not shared: no sessions count or target; the programme's Next stays (programmes are ungated)", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await settings(rel, COACH_A, ATHLETE_A, {
      trackTraining: true,
      sessionsPerWeek: 4,
    });
    await session(ATHLETE_A, "2026-11-24T08:00:00Z");
    await programme(COACH_A, ATHLETE_A, ["Upper B", "Lower B"]);
    await db.insert(schema.coachDataSharingAreas).values({
      relationshipId: rel,
      trainerId: COACH_A,
      clientId: ATHLETE_A,
      workouts: false,
      food: true,
      body: true,
      habits: true,
      photos: false,
      sleep: false,
      source: "client_update",
    });
    const res = await get(ATHLETE_A, COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data.workout).toEqual({
      name: "Lower B",
      programmeName: expect.any(String),
      done: null,
      target: null,
      status: "notYet",
    });
  });

  it("a Next workout whose workout row is gone: no workout row", async () => {
    await relate(COACH_A, ATHLETE_A);
    await programme(COACH_A, ATHLETE_A, ["Upper B", "Lower B"]);
    await pg.exec(`delete from "workouts" where "name" = 'Lower B'`);
    const res = await get(ATHLETE_A, COACH_A);
    expect(res.json.data.workout).toBeNull();
  });

  it("the Check-ins switch off lists no forms", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await settings(rel, COACH_A, ATHLETE_A, { features: { checkIns: false } });
    await formWithRule(COACH_A, "Weekly check-in", {
      trigger: "weekly",
      weekday: 7,
      timeLocal: "09:00",
    });
    const res = await get(ATHLETE_A, COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data.forms).toEqual([]);
  });

  it("two coaches of one athlete: each sees only their own programme and forms", async () => {
    const relA = await relate(COACH_A, ATHLETE_A);
    const relB = await relate(COACH_B, ATHLETE_A);
    await programme(COACH_B, ATHLETE_A, ["B first", "B next"]);
    const bForm = await formWithRule(COACH_B, "Marcus's form", {
      trigger: "once",
    });
    await request({
      trainerId: COACH_B,
      clientId: ATHLETE_A,
      relationshipId: relB,
      ...bForm,
      trigger: "once",
      sentAt: "2026-11-24T09:00:00Z",
    });
    const mine = await formWithRule(COACH_A, "Ellie's form", {
      trigger: "once",
    });
    await request({
      trainerId: COACH_A,
      clientId: ATHLETE_A,
      relationshipId: relA,
      ...mine,
      trigger: "once",
      sentAt: "2026-11-23T09:00:00Z",
    });

    const a = await get(ATHLETE_A, COACH_A);
    expect(a.json.data.workout).toBeNull();
    expect(a.json.data.forms.map((f: Json) => f.title)).toEqual([
      "Ellie's form",
    ]);
    const b = await get(ATHLETE_A, COACH_B);
    expect(b.json.data.workout).toMatchObject({ name: "B next" });
    expect(b.json.data.forms.map((f: Json) => f.title)).toEqual([
      "Marcus's form",
    ]);
  });

  it("403 for another coach's client, a non-coach or no relationship", async () => {
    await relate(COACH_B, ATHLETE_B);
    expect((await get(ATHLETE_B, COACH_A)).status).toBe(403);
    expect((await get(ATHLETE_B, PLAIN_USER)).status).toBe(403);
    const log = await db.select().from(schema.clientDataAccessLog);
    expect(log).toEqual([]);
  });

  it("401 without a token", async () => {
    expect((await get(ATHLETE_A, null)).status).toBe(401);
  });
});
