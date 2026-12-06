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
 * PER-212 PR B — `GET /trainers/me/clients/:clientId/sleep` through the real
 * handler on PGlite, plus the repository on its own. Covers the release flag
 * (off by default), the Sleep area shared and not shared, the relationship
 * filter, two coaches with one athlete and two athletes with one coach. Only
 * the JWT is stubbed (bearer token = user id).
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
import { coachSleepHandler } from "../coachSleepHandlers";
import { CoachSleepRepository } from "../coachSleepRepository";

const TABLES = [
  schema.profiles,
  schema.ptClientRelationships,
  schema.coachClientSettings,
  schema.clientDataAccessLog,
  schema.sleepData,
  schema.dailyActivityData,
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

const app = new Elysia().use(coreErrorHandler).use(coachSleepHandler);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function get(
  clientId: string,
  actor: string | null,
  query = "",
): Promise<{ status: number; json: Json }> {
  const res = await app.handle(
    new Request(
      `http://localhost/trainers/me/clients/${clientId}/sleep${query}`,
      { headers: actor ? { authorization: `Bearer ${actor}` } : {} },
    ),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

// Midday in London on Wednesday 25 Nov.
const NOW = "2026-11-25T12:00:00Z";
const ATHLETE_A = randomUUID();
const ATHLETE_B = randomUUID();
const COACH_A = randomUUID();
const COACH_B = randomUUID();
const STRANGER_COACH = randomUUID();
const PLAIN_USER = randomUUID();

async function relate(
  trainerId: string,
  clientId: string,
  status: "active" | "pending" = "active",
): Promise<string> {
  const id = randomUUID();
  await db.insert(schema.ptClientRelationships).values({
    id,
    trainerId,
    clientId,
    status,
    activatedAt: new Date("2026-10-01T00:00:00Z"),
  } as typeof schema.ptClientRelationships.$inferInsert);
  return id;
}

/** The athlete's area choice for one relationship (Sleep as given). */
async function share(
  relationshipId: string,
  trainerId: string,
  clientId: string,
  sleep: boolean,
) {
  await db.insert(schema.coachDataSharingAreas).values({
    relationshipId,
    trainerId,
    clientId,
    workouts: true,
    food: true,
    body: true,
    habits: true,
    photos: false,
    sleep,
    source: "invite",
  });
}

async function night(
  userId: string,
  sleepDate: string,
  durationMinutes: number,
  dataSource: "apple_health" | "manual" = "apple_health",
  createdAt = "2026-11-25T07:00:00Z",
) {
  await db.insert(schema.sleepData).values({
    userId,
    sleepDate,
    durationMinutes,
    deepSleepMinutes: 60,
    lightSleepMinutes: 200,
    remSleepMinutes: 90,
    awakeMinutes: 10,
    sleepStart: new Date(`${sleepDate}T22:30:00Z`),
    sleepEnd: new Date(`${sleepDate}T06:30:00Z`),
    dataSource,
    createdAt: new Date(createdAt),
  });
}

async function heart(
  userId: string,
  activityDate: string,
  restingHeartRate: number | null,
  dataSource: "apple_health" | "garmin" = "apple_health",
) {
  await db.insert(schema.dailyActivityData).values({
    userId,
    activityDate,
    restingHeartRate,
    dataSource,
  });
}

async function auditRows() {
  return db.select().from(schema.clientDataAccessLog);
}

beforeAll(async () => {
  pg = await PGlite.create();
  for (const table of TABLES) await pg.exec(ddl(table));
  // Production has these as DATE columns (the Drizzle mirror says text), so
  // the driver hands back Dates; match it.
  await pg.exec(
    `alter table sleep_data alter column sleep_date type date using sleep_date::date;
     alter table daily_activity_data alter column activity_date type date using activity_date::date;`,
  );
  db = drizzle(pg, { schema });
  holder.db = db;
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
    {
      id: STRANGER_COACH,
      fullName: "Nobody's coach",
      role: "personal_trainer",
    },
    { id: PLAIN_USER, fullName: "Not a coach", role: "user" },
  ]);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  for (const table of TABLES)
    await pg.exec(`truncate "${getTableConfig(table).name}"`);
});

describe("GET /trainers/me/clients/:clientId/sleep — release flag off (default)", () => {
  it("answers Not shared even when the athlete ticked Sleep, and logs no read", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await share(rel, COACH_A, ATHLETE_A, true);
    await night(ATHLETE_A, "2026-11-24", 420);
    await heart(ATHLETE_A, "2026-11-24", 52);

    const res = await get(ATHLETE_A, COACH_A);
    expect(res.status).toBe(403);
    expect(res.json).toEqual({
      code: "not_shared",
      area: "sleep",
      message: "Not shared",
    });
    expect(await auditRows()).toHaveLength(0);
  });

  it("the repository reads nothing either: sharesArea is false for Sleep", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await share(rel, COACH_A, ATHLETE_A, true);
    await night(ATHLETE_A, "2026-11-24", 420);
    await heart(ATHLETE_A, "2026-11-24", 52);
    const repo = new CoachSleepRepository();
    expect(
      await repo.nights(COACH_A, ATHLETE_A, "2026-11-01", "2026-11-30"),
    ).toEqual([]);
    expect(
      await repo.restingHeartRate(
        COACH_A,
        ATHLETE_A,
        "2026-11-01",
        "2026-11-30",
      ),
    ).toEqual([]);
  });

  it("an unexpected flag value counts as off", async () => {
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "yes");
    const rel = await relate(COACH_A, ATHLETE_A);
    await share(rel, COACH_A, ATHLETE_A, true);
    expect((await get(ATHLETE_A, COACH_A)).status).toBe(403);
  });
});

describe("GET /trainers/me/clients/:clientId/sleep — release flag on", () => {
  beforeEach(() => {
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
  });

  it("shared: returns the last 7 local days of nights and resting heart rate, newest first", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await share(rel, COACH_A, ATHLETE_A, true);
    await night(ATHLETE_A, "2026-11-24", 420);
    await night(ATHLETE_A, "2026-11-20", 390);
    // Outside the 7 days (19 Nov to 25 Nov).
    await night(ATHLETE_A, "2026-11-18", 300);
    // The same night from two sources: the newer row wins.
    await night(
      ATHLETE_A,
      "2026-11-22",
      380,
      "apple_health",
      "2026-11-22T07:00:00Z",
    );
    await night(ATHLETE_A, "2026-11-22", 450, "manual", "2026-11-22T09:00:00Z");
    await heart(ATHLETE_A, "2026-11-24", 52);
    // Two sources on one day: the lower reading is kept.
    await heart(ATHLETE_A, "2026-11-23", 58, "apple_health");
    await heart(ATHLETE_A, "2026-11-23", 55, "garmin");
    // A day with activity but no heart reading is left out.
    await heart(ATHLETE_A, "2026-11-21", null);
    await heart(ATHLETE_A, "2026-11-10", 60);

    const res = await get(ATHLETE_A, COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data.from).toBe("2026-11-19");
    expect(res.json.data.to).toBe("2026-11-25");
    expect(
      res.json.data.nights.map((n: Json) => [
        n.date,
        n.durationMinutes,
        n.source,
      ]),
    ).toEqual([
      ["2026-11-24", 420, "apple_health"],
      ["2026-11-22", 450, "manual"],
      ["2026-11-20", 390, "apple_health"],
    ]);
    expect(res.json.data.nights[0]).toMatchObject({
      deepMinutes: 60,
      lightMinutes: 200,
      remMinutes: 90,
      awakeMinutes: 10,
      start: "2026-11-24T22:30:00.000Z",
      end: "2026-11-24T06:30:00.000Z",
    });
    expect(res.json.data.restingHeartRate).toEqual([
      { date: "2026-11-24", bpm: 52 },
      { date: "2026-11-23", bpm: 55 },
    ]);

    const audit = await auditRows();
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      trainerId: COACH_A,
      clientId: ATHLETE_A,
      dataCategory: "sleep_heart",
      route: "/trainers/me/clients/:clientId/sleep",
    });
  });

  it("?days=28 widens the window; a night logged without times has null start and end", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await share(rel, COACH_A, ATHLETE_A, true);
    await db.insert(schema.sleepData).values({
      userId: ATHLETE_A,
      sleepDate: "2026-11-01",
      durationMinutes: 400,
      dataSource: "manual",
    });
    const res = await get(ATHLETE_A, COACH_A, "?days=28");
    expect(res.status).toBe(200);
    expect(res.json.data.from).toBe("2026-10-29");
    expect(res.json.data.nights).toEqual([
      {
        date: "2026-11-01",
        durationMinutes: 400,
        deepMinutes: null,
        lightMinutes: null,
        remMinutes: null,
        awakeMinutes: null,
        start: null,
        end: null,
        source: "manual",
      },
    ]);
    expect((await get(ATHLETE_A, COACH_A, "?days=3")).status).toBe(422);
  });

  it("not shared: Sleep unticked answers Not shared and logs no read", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await share(rel, COACH_A, ATHLETE_A, false);
    await night(ATHLETE_A, "2026-11-24", 420);
    const res = await get(ATHLETE_A, COACH_A);
    expect(res.status).toBe(403);
    expect(res.json.code).toBe("not_shared");
    expect(res.json.area).toBe("sleep");
    expect(await auditRows()).toHaveLength(0);
    expect(
      await new CoachSleepRepository().nights(
        COACH_A,
        ATHLETE_A,
        "2026-11-01",
        "2026-11-30",
      ),
    ).toEqual([]);
  });

  it("not shared: a relationship with no area row reads as legacy, Sleep off", async () => {
    await relate(COACH_A, ATHLETE_A);
    await night(ATHLETE_A, "2026-11-24", 420);
    const res = await get(ATHLETE_A, COACH_A);
    expect(res.status).toBe(403);
    expect(res.json.code).toBe("not_shared");
  });

  it("two coaches, one athlete: only the coach Sleep is shared with reads it", async () => {
    const relA = await relate(COACH_A, ATHLETE_A);
    const relB = await relate(COACH_B, ATHLETE_A);
    await share(relA, COACH_A, ATHLETE_A, true);
    await share(relB, COACH_B, ATHLETE_A, false);
    await night(ATHLETE_A, "2026-11-24", 420);
    await heart(ATHLETE_A, "2026-11-24", 52);

    expect((await get(ATHLETE_A, COACH_A)).json.data.nights).toHaveLength(1);
    expect((await get(ATHLETE_A, COACH_B)).status).toBe(403);
    // The repository masks per relationship too.
    const repo = new CoachSleepRepository();
    expect(
      await repo.nights(COACH_B, ATHLETE_A, "2026-11-01", "2026-11-30"),
    ).toEqual([]);
    expect(
      await repo.restingHeartRate(
        COACH_B,
        ATHLETE_A,
        "2026-11-01",
        "2026-11-30",
      ),
    ).toEqual([]);
  });

  it("two athletes, one coach: each read returns only that athlete's data", async () => {
    const relA = await relate(COACH_A, ATHLETE_A);
    const relB = await relate(COACH_A, ATHLETE_B);
    await share(relA, COACH_A, ATHLETE_A, true);
    await share(relB, COACH_A, ATHLETE_B, true);
    await night(ATHLETE_A, "2026-11-24", 420);
    await night(ATHLETE_B, "2026-11-24", 300);
    await heart(ATHLETE_A, "2026-11-24", 52);
    await heart(ATHLETE_B, "2026-11-24", 70);

    const a = await get(ATHLETE_A, COACH_A);
    const b = await get(ATHLETE_B, COACH_A);
    expect(a.json.data.nights.map((n: Json) => n.durationMinutes)).toEqual([
      420,
    ]);
    expect(a.json.data.restingHeartRate).toEqual([
      { date: "2026-11-24", bpm: 52 },
    ]);
    expect(b.json.data.nights.map((n: Json) => n.durationMinutes)).toEqual([
      300,
    ]);
    expect(b.json.data.restingHeartRate).toEqual([
      { date: "2026-11-24", bpm: 70 },
    ]);
  });

  it("no active relationship: a stranger coach, a pending invite and a non-coach are refused", async () => {
    // Sleep shared with coach A only.
    const rel = await relate(COACH_A, ATHLETE_A);
    await share(rel, COACH_A, ATHLETE_A, true);
    const pending = await relate(COACH_B, ATHLETE_A, "pending");
    await share(pending, COACH_B, ATHLETE_A, true);
    await night(ATHLETE_A, "2026-11-24", 420);

    const stranger = await get(ATHLETE_A, STRANGER_COACH);
    expect(stranger.status).toBe(403);
    expect(stranger.json.code).toBe("not_your_client");
    expect((await get(ATHLETE_A, COACH_B)).status).toBe(403);
    expect((await get(ATHLETE_A, PLAIN_USER)).status).toBe(403);
    expect((await get(ATHLETE_A, null)).status).toBe(401);
    expect(await auditRows()).toHaveLength(0);

    // The repository's relationship join: no active relationship, no rows.
    const repo = new CoachSleepRepository();
    expect(
      await repo.nights(STRANGER_COACH, ATHLETE_A, "2026-11-01", "2026-11-30"),
    ).toEqual([]);
    expect(
      await repo.nights(COACH_B, ATHLETE_A, "2026-11-01", "2026-11-30"),
    ).toEqual([]);
  });
});
