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
 * PER-217 (C9a) — `GET /trainers/me/practice` through the real handler on
 * PGlite. Only the JWT is stubbed (bearer token = user id). Proves the
 * numbers, the coach's local month, and that one coach never sees another
 * coach's clients, check-ins or plan.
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
import { practiceHandler } from "../practiceHandlers";

const TABLES = [
  schema.profiles,
  schema.ptClientRelationships,
  schema.coachDataSharingAreas,
  schema.exercises,
  schema.personalRecords,
  schema.coachFormRequests,
  schema.coachFormResponses,
  schema.subscriptionTiers,
  schema.userSubscriptions,
  schema.trainerInviteCodes,
  schema.workoutPrograms,
  schema.coachNotificationSettings,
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
            : Array.isArray(c.default) && type.endsWith("[]")
              ? "'{}'"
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

const app = new Elysia().use(coreErrorHandler).use(practiceHandler);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function get(
  actor: string | null,
): Promise<{ status: number; json: Json }> {
  const res = await app.handle(
    new Request("http://localhost/trainers/me/practice", {
      headers: actor ? { authorization: `Bearer ${actor}` } : {},
    }),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

const NOW = "2026-12-04T12:00:00.000Z";
const COACH_A = randomUUID();
const COACH_B = randomUUID();
const PLAIN = randomUUID();
/** A coach with no clients yet. */
const COACH_C = randomUUID();
/** A's client since October (also coached by B). */
const C1 = randomUUID();
/** A's client since 2 Dec. */
const C2 = randomUUID();
/** Coached by A since August; ended 3 Dec. */
const C3 = randomUUID();
/** Asked A, and A declined (terminated, no end date). */
const C4 = randomUUID();
/** B's client only. */
const C5 = randomUUID();
/** A's client whose account is deleted. */
const C6 = randomUUID();
/** Coached by A since July; ended 15 Oct. */
const C7 = randomUUID();

const SQUAT = randomUUID();
const BENCH = randomUUID();
const DEADLIFT = randomUUID();
const ROW = randomUUID();

const d = (iso: string) => new Date(iso);

async function seed() {
  await db.insert(schema.profiles).values([
    {
      id: COACH_A,
      fullName: "Ellie Hart",
      role: "personal_trainer",
      timezone: "Europe/London",
      createdAt: d("2025-03-02T10:00:00Z"),
    },
    { id: COACH_B, fullName: "Marcus", role: "personal_trainer" },
    { id: PLAIN, fullName: "Not a coach", role: "user" },
    { id: COACH_C, fullName: "New Coach", role: "physiotherapist" },
    { id: C1, fullName: "Sam Patel" },
    { id: C2, fullName: "Priya Shah" },
    { id: C3, fullName: "Jade Moss" },
    { id: C4, fullName: "Tom Reid" },
    { id: C5, fullName: "Lena Okafor" },
    { id: C6, fullName: "Gone", deletedAt: d("2026-11-01T00:00:00Z") },
    { id: C7, fullName: "Ola Ade" },
  ]);

  const rel = (
    trainerId: string,
    clientId: string,
    status: "active" | "terminated" | "pending",
    opts: {
      createdAt: string;
      activatedAt?: string;
      updatedAt?: string;
      endDate?: string;
    },
  ) => ({
    trainerId,
    clientId,
    status,
    createdAt: d(opts.createdAt),
    activatedAt: opts.activatedAt ? d(opts.activatedAt) : null,
    updatedAt: d(opts.updatedAt ?? opts.createdAt),
    endDate: opts.endDate ?? null,
  });
  await db.insert(schema.ptClientRelationships).values([
    rel(COACH_A, C1, "active", {
      createdAt: "2026-08-01T10:00:00Z",
      activatedAt: "2026-10-01T10:00:00Z",
    }),
    rel(COACH_A, C2, "active", {
      createdAt: "2026-12-01T10:00:00Z",
      activatedAt: "2026-12-02T10:00:00Z",
    }),
    rel(COACH_A, C3, "terminated", {
      createdAt: "2026-08-01T10:00:00Z",
      activatedAt: "2026-08-02T10:00:00Z",
      updatedAt: "2026-12-03T10:00:00Z",
      endDate: "2026-12-03",
    }),
    rel(COACH_A, C4, "terminated", {
      createdAt: "2026-11-20T10:00:00Z",
      updatedAt: "2026-12-01T10:00:00Z",
    }),
    rel(COACH_A, C6, "active", {
      createdAt: "2026-09-20T10:00:00Z",
      activatedAt: "2026-09-20T10:00:00Z",
    }),
    rel(COACH_A, C7, "terminated", {
      createdAt: "2026-07-01T10:00:00Z",
      activatedAt: "2026-07-01T10:00:00Z",
      updatedAt: "2026-10-15T10:00:00Z",
      endDate: "2026-10-15",
    }),
    rel(COACH_B, C5, "active", {
      createdAt: "2026-10-01T10:00:00Z",
      activatedAt: "2026-10-01T10:00:00Z",
    }),
    rel(COACH_B, C1, "active", {
      createdAt: "2026-10-01T10:00:00Z",
      activatedAt: "2026-10-01T10:00:00Z",
    }),
  ]);

  await db.insert(schema.exercises).values([
    { id: SQUAT, name: "Squat" },
    { id: BENCH, name: "Bench" },
    { id: DEADLIFT, name: "Deadlift" },
    { id: ROW, name: "Row" },
  ]);
  const pr = (userId: string, exerciseId: string, iso: string) => ({
    userId,
    exerciseId,
    recordType: "max_weight" as const,
    value: "100",
    achievedAt: d(iso),
  });
  await db
    .insert(schema.personalRecords)
    .values([
      pr(C1, BENCH, "2026-12-01T09:00:00Z"),
      pr(C1, SQUAT, "2026-12-02T09:00:00Z"),
      pr(C2, SQUAT, "2026-12-03T09:00:00Z"),
      pr(C1, DEADLIFT, "2026-11-28T09:00:00Z"),
      pr(C5, ROW, "2026-12-01T08:00:00Z"),
      pr(C3, ROW, "2026-12-02T09:00:00Z"),
    ]);

  const FORM = randomUUID();
  const request = (
    trainerId: string,
    clientId: string,
    opts: { trigger?: string; status?: string } = {},
  ) => ({
    id: randomUUID(),
    trainerId,
    clientId,
    relationshipId: randomUUID(),
    formId: FORM,
    formVersionId: randomUUID(),
    trigger: opts.trigger ?? "schedule",
    periodKey: randomUUID(),
    status: opts.status ?? "completed",
  });
  const answered = request(COACH_A, C1);
  const unreviewed = request(COACH_A, C2);
  const exit = request(COACH_A, C3, { trigger: "on_end" });
  const cancelled = request(COACH_A, C1, { status: "cancelled" });
  const lastMonth = request(COACH_A, C1);
  const otherCoach = request(COACH_B, C5);
  await db
    .insert(schema.coachFormRequests)
    .values([answered, unreviewed, exit, cancelled, lastMonth, otherCoach]);
  const response = (
    req: { id: string; clientId: string },
    submitted: string,
    reviewed: string | null,
  ) => ({
    requestId: req.id,
    clientId: req.clientId,
    answers: {},
    submittedAt: d(submitted),
    reviewedAt: reviewed ? d(reviewed) : null,
  });
  await db.insert(schema.coachFormResponses).values([
    response(answered, "2026-12-01T09:00:00Z", "2026-12-01T11:00:00Z"),
    response(unreviewed, "2026-12-02T09:00:00Z", null),
    response(exit, "2026-12-03T09:00:00Z", "2026-12-03T10:00:00Z"),
    response(cancelled, "2026-12-02T09:00:00Z", "2026-12-02T10:00:00Z"),
    // 23:30 on 30 Nov in London: last month.
    response(lastMonth, "2026-11-30T23:30:00Z", "2026-12-01T08:00:00Z"),
    response(otherCoach, "2026-12-02T09:00:00Z", "2026-12-02T10:00:00Z"),
  ]);

  await db.insert(schema.subscriptionTiers).values({
    tierName: "coach_pro",
    displayName: "Coach Pro",
    priceMonthly: "30",
    trainerClientLimit: 20,
    isTrainerTier: true,
  });
  // Setup checklist facts for A only: an invite code, a programme in the
  // library and saved notification settings. B makes its own programme.
  await db.insert(schema.trainerInviteCodes).values({
    trainerId: COACH_A,
    code: "ELLIE1",
    expiresAt: d("2026-12-05T10:00:00Z"),
  });
  await db.insert(schema.workoutPrograms).values([
    { name: "Strength block", createdBy: COACH_A },
    { name: "B's block", createdBy: COACH_B },
  ]);
  await db.insert(schema.coachNotificationSettings).values({
    trainerId: COACH_A,
  });

  await db.insert(schema.userSubscriptions).values({
    userId: COACH_A,
    tierName: "coach_pro",
    paymentStatus: "active",
  });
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
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  await seed();
});

afterEach(async () => {
  vi.useRealTimers();
  for (const table of TABLES)
    await pg.exec(`truncate "${getTableConfig(table).name}"`);
});

describe("GET /trainers/me/practice", () => {
  it("401 without a session", async () => {
    expect((await get(null)).status).toBe(401);
  });

  it("403 for someone who isn't a coach", async () => {
    const res = await get(PLAIN);
    expect(res.status).toBe(403);
    expect(res.json).toEqual({ code: "forbidden", message: "Forbidden" });
  });

  it("returns the coach's month: clients, retention, records, check-ins, seats", async () => {
    const res = await get(COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data).toEqual({
      timezone: "Europe/London",
      month: {
        from: "2026-12-01",
        to: "2026-12-04",
        previousFrom: "2026-11-01",
        previousTo: "2026-11-30",
      },
      trainer: { name: "Ellie Hart", coachSince: "2025-03-02T10:00:00.000Z" },
      // Now: Sam and Priya (the deleted account is left out). At the start
      // of the month: Sam, and Jade who ended on 3 Dec. Tom's declined
      // request and Ola's October ending don't count.
      activeClients: { count: 2, previous: 2 },
      retention: {
        // Created before the 90-day cutoff: Sam (active), Jade and Ola
        // (ended) → 1 of 3.
        pct: 33,
        windowDays: 90,
        left: { month: "2026-12", count: 1 },
      },
      // This month's records by A's active clients only: no Deadlift (last
      // month), no Row (B's client, and Jade who has left).
      records: { count: 3, names: ["Squat", "Bench"] },
      // Sam's reviewed in 2 h and Priya's not yet. Exit forms, cancelled
      // requests, last month's answer and B's forms are left out.
      checkIns: { answered: 2, reviewed: 1, avgReplyMinutes: 120 },
      // The seat cap counts the deleted client's still-active relationship
      // too (countActiveTrainerClients), so Seats shows 3, not 2.
      seats: { used: 3, limit: 20, plan: "Coach Pro" },
      setup: {
        steps: [
          { key: "profile", done: true },
          { key: "plan", done: true },
          { key: "inviteCode", done: true },
          { key: "firstClient", done: true },
          { key: "programme", done: true },
          { key: "notifications", done: true },
        ],
        done: 6,
      },
      asOf: NOW,
    });
  });

  it("never shows one coach another coach's practice", async () => {
    const res = await get(COACH_B);
    expect(res.status).toBe(200);
    const data = res.json.data;
    expect(data.activeClients).toEqual({ count: 2, previous: 2 });
    // Sam is coached by both: his records count for B too; Lena's Row is B's.
    expect(data.records).toEqual({
      count: 3,
      names: ["Squat", "Bench", "Row"],
    });
    expect(data.checkIns).toEqual({
      answered: 1,
      reviewed: 1,
      avgReplyMinutes: 60,
    });
    expect(data.retention.left).toEqual({ month: null, count: 0 });
    expect(data.seats).toEqual({ used: 2, limit: null, plan: null });
    // B has a name, has had a client and made its own programme, but A's
    // invite code and saved settings never count for B.
    expect(data.setup.done).toBe(3);
    expect(
      data.setup.steps
        .filter((s: { done: boolean }) => s.done)
        .map((s: { key: string }) => s.key),
    ).toEqual(["profile", "firstClient", "programme"]);
  });

  it("is all zeros for a coach with no clients yet", async () => {
    const res = await get(COACH_C);
    expect(res.status).toBe(200);
    const data = res.json.data;
    expect(data.activeClients).toEqual({ count: 0, previous: 0 });
    expect(data.records).toEqual({ count: 0, names: [] });
    expect(data.checkIns).toEqual({
      answered: 0,
      reviewed: 0,
      avgReplyMinutes: null,
    });
    expect(data.retention.pct).toBeNull();
    expect(data.setup.done).toBe(1);
  });
});
