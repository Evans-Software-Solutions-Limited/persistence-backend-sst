import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { is, SQL } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as schema from "@persistence/db/schema";

/**
 * PER-225 / PER-193 — the coach's client settings read "What Sam shares with
 * you" from `data.sharing` on `GET /trainers/me/clients/:clientId`. This runs
 * the real handler, gate (`resolveCoachScope`) and sharing read on PGlite, so
 * each coach sees only their own relationship's areas and a coach who isn't
 * the client's active coach gets a 403 with no `sharing` at all.
 *
 * Only the JWT and the client detail modules are stubbed: the modules come
 * from many athlete tables that this read doesn't change, and their own
 * tests cover them.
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
vi.mock("../../../repositories/clientDetailRepository", () => ({
  ClientDetailRepository: class {
    getClientDetail = vi.fn(async () => ({
      client: { id: "c", name: "Sam Patel" },
      adherence: { overall: null, band: null, categories: [] },
      prs: [],
      volume: { weekKg: null, daily: [] },
      calorieHit: null,
      goal: null,
      habits: null,
      aiSummary: {
        summary: null,
        coversDate: null,
        generatedAt: null,
        canManualRefresh: false,
      },
      thisWeek: {
        workoutsCompleted: 0,
        workoutsPlanned: null,
        volumeKg: null,
        prs: 0,
        checkIns: null,
      },
      recentSessions: [],
      notes: [],
    }));
  },
}));
vi.mock("../../../adherence/coachAdherence", async (original) => ({
  ...(await original<object>()),
  clientAdherenceReport: vi.fn(async () => ({ asOf: "2026-12-06" })),
}));
vi.mock("../../../adherence/clientWeek", () => ({
  safeClientWeek: vi.fn(async () => null),
}));
vi.mock("../../../relationships/auditClientDataRead", () => ({
  auditClientDataRead: vi.fn(async () => {}),
}));

import Elysia from "elysia";
import { coreErrorHandler } from "../../../../shared/errorHandler";
import { trainersClientDetailGetHandler } from "../trainersClientDetailGetHandler";

const TABLES = [
  schema.profiles,
  schema.ptClientRelationships,
  schema.coachClientSettings,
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

const app = new Elysia()
  .use(coreErrorHandler)
  .use(trainersClientDetailGetHandler);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function get(
  clientId: string,
  actor: string | null,
): Promise<{ status: number; json: Json }> {
  const res = await app.handle(
    new Request(`http://localhost/trainers/me/clients/${clientId}`, {
      headers: actor ? { authorization: `Bearer ${actor}` } : {},
    }),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

const ATHLETE = randomUUID();
const ATHLETE_B = randomUUID();
const COACH_A = randomUUID();
const COACH_B = randomUUID();
const COACH_C = randomUUID();
const PLAIN_USER = randomUUID();

type Rel = { id: string; trainerId: string; clientId: string };

async function relate(
  trainerId: string,
  clientId: string,
  status: "active" | "ended" = "active",
): Promise<Rel> {
  const id = randomUUID();
  await db.insert(schema.ptClientRelationships).values({
    id,
    trainerId,
    clientId,
    status,
    activatedAt: new Date("2026-10-01T00:00:00Z"),
  } as typeof schema.ptClientRelationships.$inferInsert);
  return { id, trainerId, clientId };
}

async function areas(
  rel: Rel,
  values: Partial<
    Record<"workouts" | "food" | "body" | "photos" | "sleep", boolean>
  >,
) {
  await db.insert(schema.coachDataSharingAreas).values({
    relationshipId: rel.id,
    trainerId: rel.trainerId,
    clientId: rel.clientId,
    workouts: values.workouts ?? true,
    food: values.food ?? true,
    body: values.body ?? true,
    habits: true,
    photos: values.photos ?? false,
    sleep: values.sleep ?? false,
    source: "client_update",
  } as typeof schema.coachDataSharingAreas.$inferInsert);
}

beforeAll(async () => {
  pg = await PGlite.create();
  for (const table of TABLES) await pg.exec(ddl(table));
  db = drizzle(pg, { schema });
  holder.db = db;
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec(
    `truncate ${TABLES.map((t) => `"${getTableConfig(t).name}"`).join(", ")}`,
  );
  await db.insert(schema.profiles).values(
    [
      [ATHLETE, "user"],
      [ATHLETE_B, "user"],
      [COACH_A, "personal_trainer"],
      [COACH_B, "personal_trainer"],
      [COACH_C, "personal_trainer"],
      [PLAIN_USER, "user"],
    ].map(([id, role]) => ({
      id,
      email: `${id}@test.dev`,
      fullName: "Someone",
      role,
    })) as schema.NewProfile[],
  );
});

describe("GET /trainers/me/clients/:clientId · sharing (PER-225 / PER-193)", () => {
  it("each coach of one athlete reads only their own relationship's areas", async () => {
    const relA = await relate(COACH_A, ATHLETE);
    const relB = await relate(COACH_B, ATHLETE);
    await areas(relA, { food: false, photos: true });
    await areas(relB, { workouts: false, body: false });

    const a = await get(ATHLETE, COACH_A);
    expect(a.status).toBe(200);
    expect(a.json.data.sharing).toEqual({
      workouts: true,
      food: false,
      body: true,
      habits: true,
      photos: true,
      sleep: false,
    });

    const b = await get(ATHLETE, COACH_B);
    expect(b.status).toBe(200);
    expect(b.json.data.sharing).toEqual({
      workouts: false,
      food: true,
      body: false,
      habits: true,
      photos: false,
      sleep: false,
    });
  });

  it("a coach can't read another coach's client's sharing (403, no sharing)", async () => {
    const relA = await relate(COACH_A, ATHLETE);
    await areas(relA, { photos: true });
    // COACH_C coaches someone else, not ATHLETE.
    await relate(COACH_C, ATHLETE_B);

    const res = await get(ATHLETE, COACH_C);
    expect(res.status).toBe(403);
    expect(res.json.data).toBeUndefined();
    expect(JSON.stringify(res.json)).not.toContain("sharing");
  });

  it("an ended relationship, a non-coach and no token read nothing", async () => {
    const rel = await relate(COACH_B, ATHLETE, "ended");
    await areas(rel, {});

    const ended = await get(ATHLETE, COACH_B);
    expect(ended.status).toBe(403);
    expect(ended.json.data).toBeUndefined();

    const plain = await get(ATHLETE, PLAIN_USER);
    expect(plain.status).toBe(403);
    expect(plain.json.data).toBeUndefined();

    expect((await get(ATHLETE, null)).status).toBe(401);
  });

  it("PER-239 PR 2: Sleep reads as shared only when ticked and the release flag is on", async () => {
    const relA = await relate(COACH_A, ATHLETE);
    const relB = await relate(COACH_B, ATHLETE);
    await areas(relA, { sleep: true });
    await areas(relB, { sleep: false });
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    try {
      expect((await get(ATHLETE, COACH_A)).json.data.sharing.sleep).toBe(true);
      expect((await get(ATHLETE, COACH_B)).json.data.sharing.sleep).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
    // With the flag off, a stored tick still reads as Not shared.
    expect((await get(ATHLETE, COACH_A)).json.data.sharing.sleep).toBe(false);
  });

  it("a relationship with no areas row reads as the legacy set", async () => {
    await relate(COACH_A, ATHLETE);
    const res = await get(ATHLETE, COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data.sharing).toEqual({
      workouts: true,
      food: true,
      body: true,
      habits: true,
      photos: false,
      sleep: false,
    });
  });
});
