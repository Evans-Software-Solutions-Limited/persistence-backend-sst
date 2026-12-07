import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { eq, is, sql, SQL } from "drizzle-orm";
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
 * PER-223 (K1a): the This week panel's four counts, on PGlite through the
 * real queries, and `/trainers/me/today` returning them. Tables come from the
 * Drizzle mirror (no foreign keys, so rows can be seeded directly). Two
 * coaches share a client so every count proves it only reads the caller's
 * own active clients. Stubbed: the JWT (bearer = user id), and the queue and
 * schedule (their own suites cover them).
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
vi.mock("../feedRepository", async (original) => ({
  ...(await original<object>()),
  todayQueue: async () => ({ queue: [], counts: { total: 0, byKind: {} } }),
}));
vi.mock("../../sessions/sessionRepository", async (original) => ({
  ...(await original<object>()),
  todaySchedule: async () => [],
}));

import Elysia from "elysia";
import { coreErrorHandler } from "../../../../shared/errorHandler";
import { coachNotificationsRoutes } from "../coachNotificationsHandlers";
import {
  checkInsThisWeek,
  clientPrsThisWeek,
  programmesEndingThisWeek,
  sessionsLoggedThisWeek,
  todayStripAndWeek,
} from "../thisWeek";

const dialect = new PgDialect();

const TABLES = [
  schema.profiles,
  schema.ptClientRelationships,
  schema.coachDataSharingAreas,
  schema.coachClientSettings,
  schema.coachFormRequests,
  schema.coachFormResponses,
  schema.workoutSessions,
  schema.workoutPrograms,
  schema.programAssignments,
  schema.workoutAssignments,
  schema.nutritionEntries,
  schema.nutritionTargetHistory,
  schema.nutritionTargets,
  schema.userGoals,
  schema.habitConfigs,
  schema.habitCompletions,
  // PER-200: Client PRs this week.
  schema.personalRecords,
];

/** Columns, defaults and plain uniques (the other PGlite suites' helper). */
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

// Friday 20 Nov 2026, 10:00 GMT.
const NOW = new Date("2026-11-20T10:00:00Z");
const DAY = 86_400_000;
const ago = (days: number, from: Date = NOW) =>
  new Date(from.getTime() - days * DAY);
const COACHED_SINCE = new Date("2026-01-01T00:00:00Z");

const COACH_A = randomUUID();
const COACH_B = randomUUID();
/** A's and B's client. */
const SAM = randomUUID();
/** A's client. */
const PRIYA = randomUUID();
/** A's former client (relationship ended). */
const JADE = randomUUID();
/** A's client whose account is deleted. */
const GONE = randomUUID();
/** A's client who joined three days ago. */
const NEW = randomUUID();
const ATHLETE_U = randomUUID();

const REL = {
  aSam: randomUUID(),
  bSam: randomUUID(),
  aPriya: randomUUID(),
  aJade: randomUUID(),
  aGone: randomUUID(),
  aNew: randomUUID(),
  aiSam: randomUUID(),
};

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;

const app = new Elysia().use(coreErrorHandler).use(coachNotificationsRoutes);

async function http(path: string, actor: string | null) {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      headers: actor ? { authorization: `Bearer ${actor}` } : {},
    }),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

async function seedPeople(activatedNew: Date = ago(3)) {
  await db.insert(schema.profiles).values([
    { id: COACH_A, email: "a@x.test", role: "personal_trainer" },
    { id: COACH_B, email: "b@x.test", role: "personal_trainer" },
    { id: SAM, email: "sam@x.test", role: "user" },
    { id: PRIYA, email: "priya@x.test", role: "user" },
    { id: JADE, email: "jade@x.test", role: "user" },
    { id: GONE, email: "gone@x.test", role: "user", deletedAt: ago(30) },
    { id: NEW, email: "new@x.test", role: "user" },
    { id: ATHLETE_U, email: "u@x.test", role: "user" },
  ] as (typeof schema.profiles.$inferInsert)[]);
  const rel = (
    id: string,
    trainerId: string,
    clientId: string,
    status: "active" | "terminated",
    activatedAt: Date = COACHED_SINCE,
    isAiTrainer = false,
  ) => ({ id, trainerId, clientId, status, activatedAt, isAiTrainer });
  await db
    .insert(schema.ptClientRelationships)
    .values([
      rel(REL.aSam, COACH_A, SAM, "active"),
      rel(REL.bSam, COACH_B, SAM, "active"),
      rel(REL.aPriya, COACH_A, PRIYA, "active"),
      rel(REL.aJade, COACH_A, JADE, "terminated"),
      rel(REL.aGone, COACH_A, GONE, "active"),
      rel(REL.aNew, COACH_A, NEW, "active", activatedNew),
      rel(REL.aiSam, COACH_A, ATHLETE_U, "active", COACHED_SINCE, true),
    ] as (typeof schema.ptClientRelationships.$inferInsert)[]);
}

beforeAll(async () => {
  pg = await PGlite.create();
  db = drizzle(pg, { schema });
  holder.db = db;
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec("drop schema if exists public cascade; create schema public;");
  for (const t of TABLES) await pg.exec(ddl(t));
  await seedPeople();
});

// ─── Check-ins reviewed ──────────────────────────────────────────────────────

async function answer(opts: {
  trainerId: string;
  clientId: string;
  relationshipId: string;
  submittedAt: Date;
  reviewed?: boolean;
  trigger?: string;
  status?: string;
}) {
  const requestId = randomUUID();
  await db.insert(schema.coachFormRequests).values({
    id: requestId,
    trainerId: opts.trainerId,
    clientId: opts.clientId,
    relationshipId: opts.relationshipId,
    formId: randomUUID(),
    formVersionId: randomUUID(),
    trigger: opts.trigger ?? "weekly",
    periodKey: requestId,
    sentAt: ago(1, opts.submittedAt),
    status: opts.status ?? "completed",
  });
  await db.insert(schema.coachFormResponses).values({
    requestId,
    clientId: opts.clientId,
    answers: {},
    submittedAt: opts.submittedAt,
    reviewedAt: opts.reviewed ? opts.submittedAt : null,
  });
}

describe("checkInsThisWeek", () => {
  it("counts the last 7 days' answers on the coach's active clients, and how many are reviewed", async () => {
    const a = { trainerId: COACH_A };
    // Counted: two reviewed, one not.
    await answer({
      ...a,
      clientId: SAM,
      relationshipId: REL.aSam,
      submittedAt: ago(1),
      reviewed: true,
    });
    await answer({
      ...a,
      clientId: PRIYA,
      relationshipId: REL.aPriya,
      submittedAt: ago(6.9),
      reviewed: true,
    });
    await answer({
      ...a,
      clientId: PRIYA,
      relationshipId: REL.aPriya,
      submittedAt: ago(2),
    });
    // Not counted: older than 7 days, an exit form, a cancelled request,
    // an ended relationship, a deleted account, the AI coach, coach B's.
    await answer({
      ...a,
      clientId: SAM,
      relationshipId: REL.aSam,
      submittedAt: ago(7.1),
      reviewed: true,
    });
    await answer({
      ...a,
      clientId: SAM,
      relationshipId: REL.aSam,
      submittedAt: ago(1),
      trigger: "on_end",
    });
    await answer({
      ...a,
      clientId: SAM,
      relationshipId: REL.aSam,
      submittedAt: ago(1),
      status: "cancelled",
    });
    await answer({
      ...a,
      clientId: JADE,
      relationshipId: REL.aJade,
      submittedAt: ago(1),
    });
    await answer({
      ...a,
      clientId: GONE,
      relationshipId: REL.aGone,
      submittedAt: ago(1),
    });
    await answer({
      ...a,
      clientId: ATHLETE_U,
      relationshipId: REL.aiSam,
      submittedAt: ago(1),
    });
    await answer({
      trainerId: COACH_B,
      clientId: SAM,
      relationshipId: REL.bSam,
      submittedAt: ago(1),
    });

    expect(await checkInsThisWeek(COACH_A, NOW)).toEqual({
      reviewed: 2,
      total: 3,
    });
    expect(await checkInsThisWeek(COACH_B, NOW)).toEqual({
      reviewed: 0,
      total: 1,
    });
  });

  it("does not count another coach's form on a shared relationship id", async () => {
    // A row claiming coach B on A's relationship never counts for either.
    await answer({
      trainerId: COACH_B,
      clientId: SAM,
      relationshipId: REL.aSam,
      submittedAt: ago(1),
    });
    expect(await checkInsThisWeek(COACH_A, NOW)).toEqual({
      reviewed: 0,
      total: 0,
    });
    expect(await checkInsThisWeek(COACH_B, NOW)).toEqual({
      reviewed: 0,
      total: 0,
    });
  });

  it("is zero with no answers", async () => {
    expect(await checkInsThisWeek(COACH_A, NOW)).toEqual({
      reviewed: 0,
      total: 0,
    });
  });
});

// ─── Sessions clients logged ─────────────────────────────────────────────────

async function session(
  userId: string,
  completedAt: Date | null,
  status = "completed",
) {
  await db.insert(schema.workoutSessions).values({
    userId,
    status: status as "completed",
    startedAt: completedAt ?? NOW,
    completedAt,
  });
}

describe("sessionsLoggedThisWeek", () => {
  it("counts completed workouts by the coach's active clients in the last 7 days", async () => {
    await session(SAM, ago(0.5));
    await session(SAM, ago(6.5));
    await session(PRIYA, ago(2));
    // Not counted: too old, in progress, ended, deleted, AI coach.
    await session(SAM, ago(7.5));
    await session(PRIYA, null, "in_progress");
    await session(JADE, ago(1));
    await session(GONE, ago(1));
    await session(ATHLETE_U, ago(1));
    // Before NEW started with the coach, then after.
    await session(NEW, ago(5));
    await session(NEW, ago(1));

    expect(await sessionsLoggedThisWeek(COACH_A, NOW)).toBe(4);
    // B shares Sam only.
    expect(await sessionsLoggedThisWeek(COACH_B, NOW)).toBe(2);
  });

  it("counts every session of a client with no activation date", async () => {
    await db.delete(schema.ptClientRelationships);
    await db.insert(schema.ptClientRelationships).values({
      id: REL.aSam,
      trainerId: COACH_A,
      clientId: SAM,
      status: "active",
      activatedAt: null,
    } as typeof schema.ptClientRelationships.$inferInsert);
    await session(SAM, ago(3));
    expect(await sessionsLoggedThisWeek(COACH_A, NOW)).toBe(1);
  });
});

// ─── Programmes ending ───────────────────────────────────────────────────────

async function programme(opts: {
  clientId: string;
  assignedBy: string | null;
  endDate?: string | null;
  scheduleMode?: "dated" | "sequence";
  status?: "assigned" | "started" | "completed";
  durationWeeks?: number | null;
  left?: number;
  done?: number;
}) {
  const programId = randomUUID();
  await db.insert(schema.workoutPrograms).values({
    id: programId,
    name: "Strength block",
    durationWeeks: opts.durationWeeks === undefined ? 8 : opts.durationWeeks,
  });
  const id = randomUUID();
  await db.insert(schema.programAssignments).values({
    id,
    programId,
    clientId: opts.clientId,
    assignedBy: opts.assignedBy,
    startDate: "2026-10-01",
    endDate: opts.endDate ?? null,
    scheduleMode: opts.scheduleMode ?? "dated",
    status: opts.status ?? "started",
  });
  const rows = [
    ...Array.from({ length: opts.left ?? 0 }, () => "assigned"),
    ...Array.from({ length: opts.done ?? 0 }, () => "completed"),
  ];
  for (const status of rows) {
    await db.insert(schema.workoutAssignments).values({
      trainerId: opts.assignedBy ?? COACH_A,
      clientId: opts.clientId,
      workoutId: randomUUID(),
      assignedDate: "2026-11-01",
      programAssignmentId: id,
      status,
    } as typeof schema.workoutAssignments.$inferInsert);
  }
}

describe("programmesEndingThisWeek", () => {
  it("counts the coach's live programmes the ending check would raise", async () => {
    // Counted: dated ending today and in 7 days; sequence with 1 and 2 left.
    await programme({
      clientId: SAM,
      assignedBy: COACH_A,
      endDate: "2026-11-20",
    });
    await programme({
      clientId: PRIYA,
      assignedBy: COACH_A,
      endDate: "2026-11-27",
    });
    await programme({
      clientId: SAM,
      assignedBy: COACH_A,
      scheduleMode: "sequence",
      left: 1,
      done: 7,
    });
    await programme({
      clientId: PRIYA,
      assignedBy: COACH_A,
      scheduleMode: "sequence",
      left: 2,
      done: 6,
    });
    // Not counted: ends in 8 days, ended yesterday, completed, no end date,
    // sequence with 3 left / none left / no length, ended relationship,
    // deleted account, AI coach, coach B's on a shared client.
    await programme({
      clientId: SAM,
      assignedBy: COACH_A,
      endDate: "2026-11-28",
    });
    await programme({
      clientId: SAM,
      assignedBy: COACH_A,
      endDate: "2026-11-19",
    });
    await programme({
      clientId: SAM,
      assignedBy: COACH_A,
      endDate: "2026-11-22",
      status: "completed",
    });
    await programme({ clientId: SAM, assignedBy: COACH_A, endDate: null });
    await programme({
      clientId: SAM,
      assignedBy: COACH_A,
      scheduleMode: "sequence",
      left: 3,
    });
    await programme({
      clientId: SAM,
      assignedBy: COACH_A,
      scheduleMode: "sequence",
      left: 0,
      done: 8,
    });
    await programme({
      clientId: SAM,
      assignedBy: COACH_A,
      scheduleMode: "sequence",
      left: 1,
      durationWeeks: null,
    });
    await programme({
      clientId: JADE,
      assignedBy: COACH_A,
      endDate: "2026-11-22",
    });
    await programme({
      clientId: GONE,
      assignedBy: COACH_A,
      endDate: "2026-11-22",
    });
    await programme({
      clientId: ATHLETE_U,
      assignedBy: COACH_A,
      endDate: "2026-11-22",
    });
    await programme({
      clientId: SAM,
      assignedBy: COACH_B,
      endDate: "2026-11-22",
    });
    // A programme a deleted coach assigned has no coach to count it for.
    await programme({
      clientId: PRIYA,
      assignedBy: null,
      endDate: "2026-11-22",
    });

    expect(await programmesEndingThisWeek(COACH_A, NOW)).toBe(4);
    expect(await programmesEndingThisWeek(COACH_B, NOW)).toBe(1);
  });
});

// ─── Together, and through the route ────────────────────────────────────────

async function settings(
  relationshipId: string,
  trainerId: string,
  clientId: string,
  s: {
    trackTraining?: boolean;
    trackCalories?: boolean;
    sessionsPerWeek?: number | null;
  },
) {
  await db.insert(schema.coachClientSettings).values({
    relationshipId,
    trainerId,
    clientId,
    trackTraining: s.trackTraining ?? false,
    trackCalories: s.trackCalories ?? false,
    sessionsPerWeek: s.sessionsPerWeek ?? null,
  });
}

/** Seven completed days, `on` of them within ±10% of a 2,000 kcal target. */
async function calorieWeek(userId: string, on: number, now: Date) {
  await db.insert(schema.nutritionTargetHistory).values({
    userId,
    dailyKcal: "2000",
    proteinG: "150",
    carbsG: "200",
    fatG: "60",
    effectiveAt: ago(60, now),
  } as typeof schema.nutritionTargetHistory.$inferInsert);
  for (let d = 1; d <= 7; d++) {
    await db.insert(schema.nutritionEntries).values({
      userId,
      loggedAt: ago(d, now),
      mealSlot: "lunch",
      servings: "1",
      kcal: d <= on ? "2000" : "3000",
      proteinG: "0",
      carbsG: "0",
      fatG: "0",
    } as typeof schema.nutritionEntries.$inferInsert);
  }
}

/** A habit on `clientId`, set by `assignedBy` (null = the client's own). */
async function habit(opts: {
  clientId: string;
  assignedBy: string | null;
  category: "calories" | "steps" | "gym" | "water" | "sleep";
  targetValue: number;
  daysPerWeek?: number | null;
  tolerancePct?: number | null;
  effectiveFrom?: string;
  active?: boolean;
}): Promise<string> {
  const goalId = randomUUID();
  await db.insert(schema.userGoals).values({
    id: goalId,
    userId: opts.clientId,
    goalTypeId: randomUUID(),
    isActive: opts.active ?? true,
    assignedByUserId: opts.assignedBy,
  });
  const rule =
    opts.category === "calories"
      ? "within_tolerance"
      : opts.category === "gym"
        ? "count"
        : "value_gte";
  await db.insert(schema.habitConfigs).values({
    userId: opts.clientId,
    goalId,
    category: opts.category,
    targetValue: String(opts.targetValue),
    unit: "x",
    period: rule === "count" ? "weekly" : "daily",
    completionRule: rule,
    daysPerWeek: opts.daysPerWeek ?? null,
    tolerancePct: opts.tolerancePct == null ? null : String(opts.tolerancePct),
    effectiveFrom: opts.effectiveFrom ?? "2026-10-01",
  } as typeof schema.habitConfigs.$inferInsert);
  return goalId;
}

async function fuelTarget(userId: string, dailyKcal: number) {
  await db.insert(schema.nutritionTargets).values({
    userId,
    dailyKcal: String(dailyKcal),
    proteinG: "150",
    carbsG: "200",
    fatG: "60",
  } as typeof schema.nutritionTargets.$inferInsert);
}

/** `value` logged for a habit on each of the last `n` completed days. */
async function habitDays(
  userId: string,
  goalId: string,
  n: number,
  value: number,
) {
  for (let d = 1; d <= n; d++) {
    const at = ago(d);
    await db.insert(schema.habitCompletions).values({
      userId,
      goalId,
      completedAt: at,
      localCompletedDate: at.toISOString().slice(0, 10),
      value: String(value),
    });
  }
}

describe("todayStripAndWeek", () => {
  it("returns the strip and all four counts, with clients on track per area", async () => {
    // Sam: training met (2 of 2); a coach-set calorie habit of 5 days a
    // week within ±10%, and 5 of 7 days on target → on track.
    await settings(REL.aSam, COACH_A, SAM, {
      trackTraining: true,
      trackCalories: true,
      sessionsPerWeek: 2,
    });
    // Priya: training behind (1 of 3); her calorie habit is her own (not a
    // coach-set target) → left out of Calories; a coach-set steps habit of
    // 10,000 on 5 days, done on 3 → not on track.
    await settings(REL.aPriya, COACH_A, PRIYA, {
      trackTraining: true,
      trackCalories: true,
      sessionsPerWeek: 3,
    });
    // NEW: tracks training with no target → left out of both numbers.
    await settings(REL.aNew, COACH_A, NEW, { trackTraining: true });
    await session(SAM, ago(1));
    await session(SAM, ago(2));
    await session(PRIYA, ago(1));
    await calorieWeek(SAM, 5, NOW);
    await calorieWeek(PRIYA, 4, NOW);
    await fuelTarget(SAM, 2000);
    await fuelTarget(PRIYA, 2000);
    await habit({
      clientId: SAM,
      assignedBy: COACH_A,
      category: "calories",
      targetValue: 2000,
      daysPerWeek: 5,
      tolerancePct: 10,
    });
    await habit({
      clientId: PRIYA,
      assignedBy: null,
      category: "calories",
      targetValue: 2000,
      daysPerWeek: 1,
      tolerancePct: 50,
    });
    const steps = await habit({
      clientId: PRIYA,
      assignedBy: COACH_A,
      category: "steps",
      targetValue: 10000,
      daysPerWeek: 5,
    });
    await habitDays(PRIYA, steps, 3, 12000);
    await answer({
      trainerId: COACH_A,
      clientId: SAM,
      relationshipId: REL.aSam,
      submittedAt: ago(1),
      reviewed: true,
    });
    await programme({
      clientId: SAM,
      assignedBy: COACH_A,
      endDate: "2026-11-24",
    });

    const out = await todayStripAndWeek(COACH_A, NOW);
    expect(out.strip.training).toEqual({ done: 3, target: 5, clients: 2 });
    expect(out.strip.calories).toMatchObject({
      daysOnTarget: 9,
      daysCounted: 14,
      clients: 2,
    });
    expect(out.thisWeek).toEqual({
      checkIns: { reviewed: 1, total: 1 },
      sessionsLogged: 3,
      onTrack: {
        training: { onTrack: 1, clients: 2 },
        calories: { onTrack: 1, clients: 1 },
        steps: { onTrack: 0, clients: 1 },
      },
      programmesEnding: 1,
    });
  });

  it("leaves both on-track areas out when nothing is tracked", async () => {
    const out = await todayStripAndWeek(COACH_B, NOW);
    expect(out.thisWeek!.onTrack).toEqual({});
    expect(out.thisWeek!.sessionsLogged).toBe(0);
  });

  it("counts only habits this coach set, with the area switched on", async () => {
    await fuelTarget(SAM, 2000);
    await fuelTarget(PRIYA, 2000);
    await calorieWeek(SAM, 7, NOW);
    // Coach B's calorie habit on Sam (B has calories tracked): B's row only.
    await settings(REL.bSam, COACH_B, SAM, { trackCalories: true });
    await habit({
      clientId: SAM,
      assignedBy: COACH_B,
      category: "calories",
      targetValue: 2000,
      daysPerWeek: 7,
      tolerancePct: 10,
    });
    // A's steps habit on Sam, done on 6 of 7 days → on track.
    const steps = await habit({
      clientId: SAM,
      assignedBy: COACH_A,
      category: "steps",
      targetValue: 8000,
      daysPerWeek: 6,
    });
    await habitDays(SAM, steps, 6, 9000);
    // A's gym habit on Sam: 3 a week, 2 done → not on track.
    await habit({
      clientId: SAM,
      assignedBy: COACH_A,
      category: "gym",
      targetValue: 3,
    });
    await session(SAM, ago(1));
    await session(SAM, ago(2));
    // A's water habit on Priya, but A switched Habits off for her → left out.
    await db.insert(schema.coachClientSettings).values({
      relationshipId: REL.aPriya,
      trainerId: COACH_A,
      clientId: PRIYA,
      features: { habits: false },
    });
    await habit({
      clientId: PRIYA,
      assignedBy: COACH_A,
      category: "water",
      targetValue: 2,
      daysPerWeek: 5,
    });
    // A's sleep habit on Priya that is no longer active → left out.
    await habit({
      clientId: PRIYA,
      assignedBy: COACH_A,
      category: "sleep",
      targetValue: 8,
      daysPerWeek: 5,
      active: false,
    });
    // A's calorie habit on Priya, but A doesn't track her calories → left out.
    await habit({
      clientId: PRIYA,
      assignedBy: COACH_A,
      category: "calories",
      targetValue: 2000,
      daysPerWeek: 1,
      tolerancePct: 10,
    });
    // A's habit on a former client → left out.
    await habit({
      clientId: JADE,
      assignedBy: COACH_A,
      category: "steps",
      targetValue: 1000,
      daysPerWeek: 1,
    });

    const a = await todayStripAndWeek(COACH_A, NOW);
    expect(a.thisWeek!.onTrack).toEqual({
      steps: { onTrack: 1, clients: 1 },
      gym: { onTrack: 0, clients: 1 },
    });
    const b = await todayStripAndWeek(COACH_B, NOW);
    expect(b.thisWeek!.onTrack).toEqual({
      calories: { onTrack: 1, clients: 1 },
    });
  });

  it("leaves a client who joined this week out of training on track", async () => {
    // Sam: coached all week, behind (1 of 3).
    await settings(REL.aSam, COACH_A, SAM, {
      trackTraining: true,
      sessionsPerWeek: 3,
    });
    // NEW joined 3 days ago with a target of 2: behind or met, not counted.
    await settings(REL.aNew, COACH_A, NEW, {
      trackTraining: true,
      sessionsPerWeek: 2,
    });
    await session(SAM, ago(1));
    await session(NEW, ago(1));

    const out = await todayStripAndWeek(COACH_A, NOW);
    expect(out.thisWeek!.onTrack).toEqual({
      training: { onTrack: 0, clients: 1 },
    });
    // Their workouts still count as sessions logged.
    expect(out.thisWeek!.sessionsLogged).toBe(2);
  });
});

describe("GET /trainers/me/today", () => {
  it("returns thisWeek beside the strip, for the caller only", async () => {
    const now = new Date();
    await answer({
      trainerId: COACH_A,
      clientId: SAM,
      relationshipId: REL.aSam,
      submittedAt: ago(1, now),
    });
    await answer({
      trainerId: COACH_B,
      clientId: SAM,
      relationshipId: REL.bSam,
      submittedAt: ago(1, now),
      reviewed: true,
    });
    await session(PRIYA, ago(1, now));

    const a = await http("/trainers/me/today", COACH_A);
    expect(a.status).toBe(200);
    expect(a.json.data.thisWeek).toEqual({
      checkIns: { reviewed: 0, total: 1 },
      sessionsLogged: 1,
      onTrack: {},
      programmesEnding: 0,
    });
    expect(a.json.data.strip).toEqual({});

    const b = await http("/trainers/me/today", COACH_B);
    expect(b.json.data.thisWeek.checkIns).toEqual({ reviewed: 1, total: 1 });
    expect(b.json.data.thisWeek.sessionsLogged).toBe(0);
  });

  it("refuses an athlete (403) and a missing token (401)", async () => {
    expect((await http("/trainers/me/today", SAM)).status).toBe(403);
    expect((await http("/trainers/me/today", null)).status).toBe(401);
  });

  it("still loads Today, without thisWeek, when the counts can't be read", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    // A read the panel needs fails (here: its table is missing).
    await pg.exec("drop table workout_sessions;");

    const res = await http("/trainers/me/today", COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data.queue).toEqual([]);
    expect(res.json.data.schedule).toEqual([]);
    expect(res.json.data.strip).toEqual({});
    expect("thisWeek" in res.json.data).toBe(false);
    expect(errors).toHaveBeenCalledWith(
      "[coach-today] This week counts failed",
      expect.objectContaining({ trainerId: COACH_A }),
    );
    errors.mockRestore();
  });

  it("keeps the strip when the counts fail", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await settings(REL.aSam, COACH_A, SAM, {
      trackCalories: true,
    });
    await calorieWeek(SAM, 5, NOW);
    await pg.exec("drop table coach_form_responses;");

    const out = await todayStripAndWeek(COACH_A, NOW);
    expect(out.thisWeek).toBeUndefined();
    expect(out.strip.calories).toMatchObject({
      daysOnTarget: 5,
      daysCounted: 7,
      clients: 1,
    });
    errors.mockRestore();
  });
});

// ─── Client PRs this week (PER-200, K1a) ─────────────────────────────────────

const SQUAT = randomUUID();
const BENCH = randomUUID();

/**
 * A record as `recordPRsForSession` writes it: one row per client, exercise
 * and type, replaced when it is beaten (the same conflict target and set).
 */
async function record(
  userId: string,
  exerciseId: string,
  value: number,
  achievedAt: Date,
  recordType: "max_weight" | "max_volume" = "max_weight",
) {
  await db
    .insert(schema.personalRecords)
    .values({
      userId,
      exerciseId,
      recordType,
      value: value.toFixed(2),
      achievedAt,
    })
    .onConflictDoUpdate({
      target: [
        schema.personalRecords.userId,
        schema.personalRecords.exerciseId,
        schema.personalRecords.recordType,
      ],
      set: {
        value: sql`excluded.value`,
        achievedAt: sql`excluded.achieved_at`,
      },
      where: sql`${schema.personalRecords.value} < excluded.value`,
    });
}

async function sharing(
  relationshipId: string,
  trainerId: string,
  clientId: string,
  over: { workouts?: boolean; body?: boolean },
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
    sleep: false,
    ...over,
    source: "client_update",
  });
}

describe("clientPrsThisWeek", () => {
  beforeEach(async () => {
    // The table's unique index, so a beaten record replaces the old row.
    await pg.exec(
      "create unique index personal_records_user_exercise_type_idx on personal_records (user_id, exercise_id, record_type);",
    );
  });

  it("counts records the coach's active clients set in the last 7 days", async () => {
    await record(SAM, SQUAT, 140, ago(1));
    await record(SAM, BENCH, 100, ago(6.5), "max_volume");
    await record(PRIYA, SQUAT, 80, ago(3));
    // Not counted: too old, ended, deleted, AI coach, and NEW's record from
    // before they started with the coach.
    await record(SAM, BENCH, 90, ago(8));
    await record(JADE, SQUAT, 60, ago(1));
    await record(GONE, SQUAT, 60, ago(1));
    await record(ATHLETE_U, SQUAT, 60, ago(1));
    await record(NEW, SQUAT, 50, ago(5));
    await record(NEW, BENCH, 40, ago(1));

    expect(await clientPrsThisWeek(COACH_A, NOW)).toBe(4);
    // B coaches Sam only.
    expect(await clientPrsThisWeek(COACH_B, NOW)).toBe(2);
  });

  it("leaves out a client who doesn't share Workouts and records", async () => {
    await record(SAM, SQUAT, 140, ago(1));
    await record(PRIYA, SQUAT, 80, ago(1));
    await sharing(REL.aPriya, COACH_A, PRIYA, { workouts: false });
    // Sam shares Workouts with A but not with B.
    await sharing(REL.aSam, COACH_A, SAM, { body: false });
    await sharing(REL.bSam, COACH_B, SAM, { workouts: false });

    expect(await clientPrsThisWeek(COACH_A, NOW)).toBe(1);
    expect(await clientPrsThisWeek(COACH_B, NOW)).toBe(0);

    // Switched back on, Priya's record counts again.
    await db
      .update(schema.coachDataSharingAreas)
      .set({ workouts: true })
      .where(eq(schema.coachDataSharingAreas.relationshipId, REL.aPriya));
    expect(await clientPrsThisWeek(COACH_A, NOW)).toBe(2);
  });

  it("never counts another coach's clients", async () => {
    const BEN = randomUUID();
    await db.insert(schema.profiles).values({
      id: BEN,
      email: "ben@x.test",
      role: "user",
    } as typeof schema.profiles.$inferInsert);
    await db.insert(schema.ptClientRelationships).values({
      id: randomUUID(),
      trainerId: COACH_B,
      clientId: BEN,
      status: "active",
      activatedAt: COACHED_SINCE,
    } as typeof schema.ptClientRelationships.$inferInsert);
    await record(BEN, SQUAT, 120, ago(1));
    await record(BEN, BENCH, 90, ago(2));

    expect(await clientPrsThisWeek(COACH_A, NOW)).toBe(0);
    expect(await clientPrsThisWeek(COACH_B, NOW)).toBe(2);
  });

  it("doesn't count a record that was beaten: only the one held now", async () => {
    // Set on Monday, beaten on Thursday: one record held, counted once.
    await record(SAM, SQUAT, 130, ago(4));
    await record(SAM, SQUAT, 135, ago(1));
    // Set this week, then beaten today: still one.
    await record(PRIYA, BENCH, 70, ago(5));
    await record(PRIYA, BENCH, 72.5, ago(0.5));
    // A lighter lift doesn't replace the record it didn't beat.
    await record(PRIYA, BENCH, 60, ago(0.2));

    expect(await clientPrsThisWeek(COACH_A, NOW)).toBe(2);
    const held = await db
      .select()
      .from(schema.personalRecords)
      .where(eq(schema.personalRecords.userId, PRIYA));
    expect(held).toHaveLength(1);
    expect(held[0]!.value).toBe("72.50");

    // A record set 10 days ago isn't counted until it is beaten this week.
    await record(SAM, BENCH, 100, ago(10));
    expect(await clientPrsThisWeek(COACH_A, NOW)).toBe(2);
    await record(SAM, BENCH, 105, ago(2));
    expect(await clientPrsThisWeek(COACH_A, NOW)).toBe(3);
  });

  it("is on GET /trainers/me/today for the caller only", async () => {
    const now = new Date();
    await record(SAM, SQUAT, 140, ago(1, now));
    await record(PRIYA, SQUAT, 80, ago(1, now));
    await sharing(REL.bSam, COACH_B, SAM, { workouts: false });

    const a = await http("/trainers/me/today", COACH_A);
    expect(a.json.data.clientPrsThisWeek).toBe(2);
    const b = await http("/trainers/me/today", COACH_B);
    expect(b.json.data.clientPrsThisWeek).toBe(0);
  });

  it("leaves the count out, and still loads Today, when it can't be read", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await pg.exec("drop table personal_records;");

    const res = await http("/trainers/me/today", COACH_A);
    expect(res.status).toBe(200);
    expect("clientPrsThisWeek" in res.json.data).toBe(false);
    expect(res.json.data.thisWeek).toBeDefined();
    expect(errors).toHaveBeenCalledWith(
      "[coach-today] Client PRs this week failed",
      expect.objectContaining({ trainerId: COACH_A }),
    );
    errors.mockRestore();
  });
});
