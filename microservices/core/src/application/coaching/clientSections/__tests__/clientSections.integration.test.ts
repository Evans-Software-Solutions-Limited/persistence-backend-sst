import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { eq, is, SQL } from "drizzle-orm";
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
 * PER-159 — the coach client Overview / Training section reads through the
 * real HTTP handlers on PGlite: shapes, the Habits switch, and two-user and
 * two-coach isolation. Only the JWT is stubbed (bearer token = user id).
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
import { weekMet } from "../../../streaks/collection";

const TABLES = [
  schema.profiles,
  schema.ptClientRelationships,
  schema.coachDataSharingAreas,
  schema.coachClientSettings,
  schema.clientDataAccessLog,
  schema.muscleGroups,
  schema.exercises,
  schema.workoutSessions,
  schema.sessionExercises,
  schema.exerciseSets,
  schema.personalRecords,
  schema.goalTypes,
  schema.userGoals,
  schema.habitConfigs,
  schema.habitCompletions,
  schema.workoutPrograms,
  schema.programAssignments,
  schema.workoutAssignments,
  schema.workouts,
  schema.trainerActionsAudit,
  schema.trainerClientNotes,
  schema.coachSessions,
  schema.coachSessionAttendees,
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

const app = new Elysia().use(coreErrorHandler).use(clientSectionsRoutes);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function get(
  path: string,
  actor: string | null,
): Promise<{ status: number; json: Json }> {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      headers: actor ? { authorization: `Bearer ${actor}` } : {},
    }),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

const NOW = "2026-11-22T12:00:00Z";
const ATHLETE_A = randomUUID();
const ATHLETE_B = randomUUID();
const COACH_A = randomUUID();
const COACH_B = randomUUID();
const PLAIN_USER = randomUUID();
const SQUAT = randomUUID();

const path = (clientId: string, section: string) =>
  `/trainers/me/clients/${clientId}/${section}`;

/** PER-212: this relationship's areas (the legacy set, changed by `over`). */
async function shareAreas(
  relationshipId: string,
  trainerId: string,
  clientId: string,
  over: Partial<
    Record<
      "workouts" | "food" | "body" | "habits" | "photos" | "sleep",
      boolean
    >
  >,
): Promise<void> {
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

async function relate(
  trainerId: string,
  clientId: string,
  status = "active",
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

async function settings(
  relationshipId: string,
  trainerId: string,
  clientId: string,
  values: { sessionsPerWeek?: number; features?: Record<string, boolean> },
) {
  await db.insert(schema.coachClientSettings).values({
    relationshipId,
    trainerId,
    clientId,
    sessionsPerWeek: values.sessionsPerWeek ?? null,
    features: values.features ?? {},
  });
}

/** One completed workout for `userId` with a single squat set. */
async function workout(
  userId: string,
  name: string,
  startedAt: string,
  weightKg: number,
  reps: number,
  workoutId: string | null = null,
): Promise<{ sessionId: string; setId: string }> {
  const sessionId = randomUUID();
  const seId = randomUUID();
  const setId = randomUUID();
  await db.insert(schema.workoutSessions).values({
    id: sessionId,
    userId,
    workoutId,
    name,
    status: "completed",
    startedAt: new Date(startedAt),
    completedAt: new Date(Date.parse(startedAt) + 3_000_000),
    totalDurationSeconds: 3000,
  });
  await db.insert(schema.sessionExercises).values({
    id: seId,
    sessionId,
    exerciseId: SQUAT,
    sortOrder: 0,
    isSubstituted: false,
  });
  await db.insert(schema.exerciseSets).values({
    id: setId,
    sessionExerciseId: seId,
    setNumber: 1,
    reps,
    weightKg: String(weightKg),
    isCompleted: true,
  });
  return { sessionId, setId };
}

async function habit(
  userId: string,
  category: string,
  label: string,
  target: string,
  doneOn: string[],
  assignedByUserId: string | null = null,
) {
  const typeId = randomUUID();
  const goalId = randomUUID();
  await db.insert(schema.goalTypes).values({ id: typeId, name: label });
  await db.insert(schema.userGoals).values({
    id: goalId,
    userId,
    goalTypeId: typeId,
    isActive: true,
    assignedByUserId,
  });
  await db.insert(schema.habitConfigs).values({
    userId,
    goalId,
    category,
    targetValue: target,
    unit: category,
    period: "daily",
    completionRule: "value_gte",
    effectiveFrom: "2026-11-01",
  } as typeof schema.habitConfigs.$inferInsert);
  for (const day of doneOn)
    await db.insert(schema.habitCompletions).values({
      userId,
      goalId,
      completedAt: new Date(`${day}T20:00:00Z`),
      localCompletedDate: day,
    } as typeof schema.habitCompletions.$inferInsert);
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
  await db.insert(schema.profiles).values([
    { id: ATHLETE_A, fullName: "Sam Patel", timezone: "Europe/London" },
    { id: ATHLETE_B, fullName: "Lena Okafor", timezone: "Europe/London" },
    { id: COACH_A, fullName: "Ellie", role: "personal_trainer" },
    { id: COACH_B, fullName: "Marcus", role: "personal_trainer" },
    { id: PLAIN_USER, fullName: "Not a coach", role: "user" },
  ]);
  await db.insert(schema.exercises).values({ id: SQUAT, name: "Squat" });
});

afterEach(async () => {
  vi.useRealTimers();
  for (const table of TABLES)
    await pg.exec(`truncate "${getTableConfig(table).name}"`);
});

describe("GET /trainers/me/clients/:clientId/training-week", () => {
  it("returns the client's last 7 days with records and this coach's target", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await settings(rel, COACH_A, ATHLETE_A, { sessionsPerWeek: 4 });
    const lowerWorkout = randomUUID();
    const lower = await workout(
      ATHLETE_A,
      "Lower A",
      "2026-11-17T07:00:00Z",
      142.5,
      3,
      lowerWorkout,
    );
    await workout(ATHLETE_A, "Upper A", "2026-11-20T07:00:00Z", 60, 10);
    // Outside the window: 8 days ago.
    await workout(ATHLETE_A, "Old", "2026-11-14T07:00:00Z", 50, 5);
    await workout(ATHLETE_B, "B only", "2026-11-18T07:00:00Z", 200, 5);
    await db.insert(schema.personalRecords).values({
      userId: ATHLETE_A,
      exerciseId: SQUAT,
      recordType: "3rm",
      value: "142.5",
      achievedAt: new Date("2026-11-17T07:40:00Z"),
      setId: lower.setId,
    });

    const res = await get(path(ATHLETE_A, "training-week"), COACH_A);
    expect(res.status).toBe(200);
    const d = res.json.data;
    expect(d).toMatchObject({
      from: "2026-11-16",
      to: "2026-11-22",
      timezone: "Europe/London",
      sessionsTarget: 4,
      prs: 1,
    });
    expect(d.totals).toEqual({
      workouts: 2,
      durationSeconds: 6000,
      volumeKg: 1027.5,
      sets: 2,
    });
    expect(d.sessions.map((s: Json) => [s.name, s.record])).toEqual([
      ["Upper A", false],
      ["Lower A", true],
    ]);
    // PER-191: each session names the workout it ran (null for none).
    expect(d.sessions.map((s: Json) => s.workoutId)).toEqual([
      null,
      lowerWorkout,
    ]);
    expect(d.days[1]).toMatchObject({
      date: "2026-11-17",
      sessions: [{ name: "Lower A" }],
      record: { exerciseName: "Squat", value: 142.5, recordType: "3rm" },
    });
    // The read is logged to the coach read-audit.
    const log = await db.select().from(schema.clientDataAccessLog);
    expect(log.map((l) => l.dataCategory)).toEqual(["training_week"]);
  });

  it("PER-191: each session names the programme slot of this coach's it completed", async () => {
    await relate(COACH_A, ATHLETE_A);
    await relate(COACH_B, ATHLETE_A);
    const upper = randomUUID();
    const mine = randomUUID();
    const theirs = randomUUID();
    await db.insert(schema.programAssignments).values([
      {
        id: mine,
        programId: randomUUID(),
        clientId: ATHLETE_A,
        assignedBy: COACH_A,
        startDate: "2026-11-01",
        scheduleMode: "sequence",
      },
      {
        id: theirs,
        programId: randomUUID(),
        clientId: ATHLETE_A,
        assignedBy: COACH_B,
        startDate: "2026-11-01",
        scheduleMode: "sequence",
      },
    ]);
    const a = await workout(
      ATHLETE_A,
      "Upper A",
      "2026-11-17T07:00:00Z",
      60,
      5,
      upper,
    );
    const b = await workout(
      ATHLETE_A,
      "Upper A",
      "2026-11-20T07:00:00Z",
      60,
      5,
      upper,
    );
    const c = await workout(
      ATHLETE_A,
      "Free",
      "2026-11-21T07:00:00Z",
      60,
      5,
      upper,
    );
    const occurrence = (
      programAssignmentId: string,
      trainerId: string,
      sequenceIndex: number | null,
      completedSessionId: string,
    ) => ({
      trainerId,
      clientId: ATHLETE_A,
      workoutId: upper,
      assignedDate: "2026-11-01",
      status: "completed" as const,
      programAssignmentId,
      sequenceIndex,
      completedSessionId,
    });
    await db.insert(schema.workoutAssignments).values([
      occurrence(mine, COACH_A, 0, a.sessionId),
      occurrence(mine, COACH_A, 4, b.sessionId),
      // One session that completed two slots names the earlier one.
      occurrence(mine, COACH_A, 8, a.sessionId),
      // A dated (non-sequence) occurrence has no slot.
      occurrence(mine, COACH_A, null, c.sessionId),
      // Another coach's programme: never shown to this coach.
      occurrence(theirs, COACH_B, 2, c.sessionId),
    ]);

    const res = await get(path(ATHLETE_A, "training-week"), COACH_A);
    expect(res.status).toBe(200);
    expect(
      res.json.data.sessions.map((s: Json) => [s.id, s.programmeSlot]),
    ).toEqual([
      [c.sessionId, null],
      [b.sessionId, { assignmentId: mine, sequenceIndex: 4 }],
      [a.sessionId, { assignmentId: mine, sequenceIndex: 0 }],
    ]);
    const other = await get(path(ATHLETE_A, "training-week"), COACH_B);
    expect(other.json.data.sessions.map((s: Json) => s.programmeSlot)).toEqual([
      { assignmentId: theirs, sequenceIndex: 2 },
      null,
      null,
    ]);
  });

  it("has no target when the coach set none", async () => {
    await relate(COACH_A, ATHLETE_A);
    const res = await get(path(ATHLETE_A, "training-week"), COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data.sessionsTarget).toBeNull();
    expect(res.json.data.sessions).toEqual([]);
  });

  it("two coaches: each reads only their own client, and gets 403 for the other's", async () => {
    await relate(COACH_A, ATHLETE_A);
    await relate(COACH_B, ATHLETE_B);
    await workout(ATHLETE_B, "B only", "2026-11-18T07:00:00Z", 200, 5);
    const own = await get(path(ATHLETE_B, "training-week"), COACH_B);
    expect(own.json.data.totals.workouts).toBe(1);
    for (const [coach, client] of [
      [COACH_A, ATHLETE_B],
      [COACH_B, ATHLETE_A],
    ] as const) {
      const res = await get(path(client, "training-week"), coach);
      expect(res.status).toBe(403);
      expect(res.json.code).toBe("not_your_client");
      expect(res.json.data).toBeUndefined();
    }
  });

  it("refuses an ended relationship, a non-coach, no token and a bad id", async () => {
    await relate(COACH_A, ATHLETE_A, "ended");
    expect((await get(path(ATHLETE_A, "training-week"), COACH_A)).status).toBe(
      403,
    );
    const plain = await get(path(ATHLETE_A, "training-week"), PLAIN_USER);
    expect(plain.status).toBe(403);
    expect(plain.json.code).toBe("not_a_trainer");
    expect((await get(path(ATHLETE_A, "training-week"), null)).status).toBe(
      401,
    );
    expect((await get(path("nope", "training-week"), COACH_A)).status).toBe(
      422,
    );
  });
});

describe("GET /trainers/me/clients/:clientId/habits-week", () => {
  it("returns each habit's days done in the last 7, without calories", async () => {
    await relate(COACH_A, ATHLETE_A);
    await habit(ATHLETE_A, "steps", "Steps", "8000", [
      "2026-11-16",
      "2026-11-18",
      "2026-11-22",
      "2026-11-10",
    ]);
    await habit(ATHLETE_A, "calories", "Calories", "2500", ["2026-11-18"]);
    await habit(ATHLETE_B, "water", "Water", "3", ["2026-11-18"]);

    const res = await get(path(ATHLETE_A, "habits-week"), COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data.habits).toEqual([
      {
        goalId: expect.any(String),
        category: "steps",
        label: "Steps",
        targetValue: 8000,
        unit: "steps",
        period: "daily",
        setByYou: false,
        daysDone: 3,
        days: [true, false, true, false, false, false, true],
      },
    ]);
  });

  it("PER-218: ?days=28 returns the last 4 weeks, and says which habits this coach set", async () => {
    await relate(COACH_A, ATHLETE_A);
    await habit(
      ATHLETE_A,
      "steps",
      "Steps",
      "8000",
      ["2026-10-25", "2026-10-26", "2026-11-10", "2026-11-22"],
      COACH_A,
    );
    await habit(ATHLETE_A, "water", "Water", "3", ["2026-11-01"], COACH_B);
    await habit(ATHLETE_A, "sleep", "Sleep", "7", []);

    const res = await get(`${path(ATHLETE_A, "habits-week")}?days=28`, COACH_A);
    expect(res.status).toBe(200);
    const d = res.json.data;
    expect(d).toMatchObject({ from: "2026-10-26", to: "2026-11-22" });
    const [steps, water, sleep] = d.habits;
    expect(steps.days).toHaveLength(28);
    // 25 Oct is outside the 28 days.
    expect(steps.daysDone).toBe(3);
    expect(steps.days[0]).toBe(true);
    expect(steps.days[27]).toBe(true);
    expect(steps.setByYou).toBe(true);
    // Set by another coach of the same athlete, or by the athlete.
    expect(water.setByYou).toBe(false);
    expect(water.daysDone).toBe(1);
    expect(sleep.setByYou).toBe(false);

    // The default stays 7 days.
    const week = await get(path(ATHLETE_A, "habits-week"), COACH_A);
    expect(week.json.data.habits[0].days).toHaveLength(7);
    // Only 7 or 28.
    const bad = await get(`${path(ATHLETE_A, "habits-week")}?days=90`, COACH_A);
    expect(bad.status).toBe(422);
  });

  it("PER-218: a Gym habit's days come from the client's completed workouts, in their time zone", async () => {
    await relate(COACH_A, ATHLETE_A);
    // New York is UTC-5 in November: today there is 22 Nov.
    await db
      .update(schema.profiles)
      .set({ timezone: "America/New_York" })
      .where(eq(schema.profiles.id, ATHLETE_A));
    try {
      const typeId = randomUUID();
      const goalId = randomUUID();
      await db.insert(schema.goalTypes).values({ id: typeId, name: "Gym" });
      await db.insert(schema.userGoals).values({
        id: goalId,
        userId: ATHLETE_A,
        goalTypeId: typeId,
        isActive: true,
        assignedByUserId: COACH_A,
      });
      await db.insert(schema.habitConfigs).values({
        userId: ATHLETE_A,
        goalId,
        category: "gym",
        targetValue: "4",
        unit: "sessions",
        period: "weekly",
        completionRule: "count",
        effectiveFrom: "2026-10-01",
      } as typeof schema.habitConfigs.$inferInsert);
      const session = async (
        userId: string,
        completedAt: string,
        status = "completed",
      ) =>
        db.insert(schema.workoutSessions).values({
          id: randomUUID(),
          userId,
          name: "Session",
          status,
          startedAt: new Date(Date.parse(completedAt) - 3_000_000),
          completedAt: status === "completed" ? new Date(completedAt) : null,
          totalDurationSeconds: 3000,
        } as typeof schema.workoutSessions.$inferInsert);
      await session(ATHLETE_A, "2026-11-22T03:00:00Z"); // 21 Nov, 22:00 local
      await session(ATHLETE_A, "2026-11-20T15:00:00Z");
      await session(ATHLETE_A, "2026-11-18T15:00:00Z");
      await session(ATHLETE_A, "2026-11-18T18:00:00Z"); // same day, once
      await session(ATHLETE_A, "2026-10-26T15:00:00Z"); // first day
      // Left out: 25 Oct local (before the 28 days), a session still in
      // progress, and another athlete's workout.
      await session(ATHLETE_A, "2026-10-26T03:00:00Z");
      await session(ATHLETE_A, "2026-11-19T15:00:00Z", "in_progress");
      await session(ATHLETE_B, "2026-11-19T15:00:00Z");

      const res = await get(
        `${path(ATHLETE_A, "habits-week")}?days=28`,
        COACH_A,
      );
      expect(res.status).toBe(200);
      const [gym] = res.json.data.habits;
      expect(gym).toMatchObject({
        category: "gym",
        period: "weekly",
        targetValue: 4,
        setByYou: true,
        daysDone: 4,
      });
      expect(gym.sessions).toHaveLength(28);
      expect(gym.sessions[23]).toBe(2);
      expect(
        gym.days.flatMap((done: boolean, i: number) => (done ? [i] : [])),
      ).toEqual([0, 23, 25, 26]);

      // The 7-day read (16–22 Nov): 18 (twice), 20 and 21 Nov. Three days
      // but four sessions, so "4x a week" is met, as the server's weekMet
      // decides it.
      const week = await get(path(ATHLETE_A, "habits-week"), COACH_A);
      const w = week.json.data.habits[0];
      expect(w.days).toEqual([false, false, true, false, true, true, false]);
      expect(w.sessions).toEqual([0, 0, 2, 0, 1, 1, 0]);
      const sessionCount = w.sessions.reduce(
        (sum: number, n: number) => sum + n,
        0,
      );
      expect(
        weekMet({
          goalId: w.goalId,
          completionRule: "count",
          targetValue: w.targetValue,
          daysPerWeek: null,
          tolerancePct: null,
          qualifyingDays: 0,
          sessionCount,
        }),
      ).toBe(true);
      // A daily habit carries no sessions.
      expect(res.json.data.habits.length).toBe(1);
    } finally {
      await db
        .update(schema.profiles)
        .set({ timezone: "Europe/London" })
        .where(eq(schema.profiles.id, ATHLETE_A));
    }
  });

  it("PER-218: ?days=28 is still 403 habits_off with the switch off, and for another coach's client", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await settings(rel, COACH_A, ATHLETE_A, { features: { habits: false } });
    await habit(ATHLETE_A, "steps", "Steps", "8000", ["2026-11-18"]);
    const off = await get(`${path(ATHLETE_A, "habits-week")}?days=28`, COACH_A);
    expect(off.status).toBe(403);
    expect(off.json.code).toBe("habits_off");
    expect(off.json.data).toBeUndefined();

    await relate(COACH_B, ATHLETE_B);
    const denied = await get(
      `${path(ATHLETE_B, "habits-week")}?days=28`,
      COACH_A,
    );
    expect(denied.status).toBe(403);
    expect(denied.json.code).toBe("not_your_client");
  });

  it("is 403 habits_off when this coach switched Habits off", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await settings(rel, COACH_A, ATHLETE_A, { features: { habits: false } });
    await habit(ATHLETE_A, "steps", "Steps", "8000", ["2026-11-18"]);
    const res = await get(path(ATHLETE_A, "habits-week"), COACH_A);
    expect(res.status).toBe(403);
    expect(res.json.code).toBe("habits_off");
    expect(res.json.data).toBeUndefined();

    // Another coach of the same athlete keeps their own switch.
    await relate(COACH_B, ATHLETE_A);
    const other = await get(path(ATHLETE_A, "habits-week"), COACH_B);
    expect(other.status).toBe(200);
    expect(other.json.data.habits).toHaveLength(1);
  });

  it("refuses another coach's client", async () => {
    await relate(COACH_B, ATHLETE_B);
    await habit(ATHLETE_B, "water", "Water", "3", ["2026-11-18"]);
    const res = await get(path(ATHLETE_B, "habits-week"), COACH_A);
    expect(res.status).toBe(403);
    expect(res.json.data).toBeUndefined();
  });
});

describe("GET /trainers/me/clients/:clientId/coach-changes", () => {
  async function seedChanges() {
    const programmeId = randomUUID();
    const lunges = randomUUID();
    const splitSquats = randomUUID();
    const core = randomUUID();
    await db.insert(schema.workoutPrograms).values({
      id: programmeId,
      name: "Mobility",
      createdBy: COACH_A,
    });
    await db.insert(schema.workouts).values([
      { id: lunges, name: "Lunges" },
      { id: splitSquats, name: "Split squats" },
      { id: core, name: "Core finisher" },
    ]);
    await db.insert(schema.programAssignments).values({
      programId: programmeId,
      clientId: ATHLETE_A,
      assignedBy: COACH_A,
      startDate: "2026-11-20",
      createdAt: new Date("2026-11-20T09:00:00Z"),
    });
    // Coach B's programme for the same athlete is not coach A's change.
    await db.insert(schema.programAssignments).values({
      programId: programmeId,
      clientId: ATHLETE_A,
      assignedBy: COACH_B,
      startDate: "2026-11-21",
      createdAt: new Date("2026-11-21T09:00:00Z"),
    });
    const audit = (
      trainerId: string,
      clientId: string,
      actionType: string,
      payload: Record<string, unknown>,
      at: string,
    ) =>
      db.insert(schema.trainerActionsAudit).values({
        trainerId,
        clientId,
        actionType,
        targetTable: "workout_assignments",
        targetRowId: randomUUID(),
        payload,
        createdAt: new Date(at),
      } as typeof schema.trainerActionsAudit.$inferInsert);
    await audit(
      COACH_A,
      ATHLETE_A,
      "workout_swapped",
      { fromWorkoutId: lunges, toWorkoutId: splitSquats },
      "2026-11-12T09:00:00Z",
    );
    await audit(
      COACH_A,
      ATHLETE_A,
      "workout_assigned",
      { workoutId: core },
      "2026-11-14T09:00:00Z",
    );
    await audit(
      COACH_A,
      ATHLETE_A,
      "workout_unassigned",
      { workoutId: randomUUID() },
      "2026-11-15T09:00:00Z",
    );
    // Not a training change, another coach's, and another client's.
    await audit(
      COACH_A,
      ATHLETE_A,
      "client_note_added",
      {},
      "2026-11-16T09:00:00Z",
    );
    await audit(
      COACH_B,
      ATHLETE_A,
      "workout_assigned",
      { workoutId: core },
      "2026-11-17T09:00:00Z",
    );
    await audit(
      COACH_A,
      ATHLETE_B,
      "workout_assigned",
      { workoutId: core },
      "2026-11-18T09:00:00Z",
    );
  }

  it("lists only this coach's training changes to this client, newest first", async () => {
    await relate(COACH_A, ATHLETE_A);
    await relate(COACH_A, ATHLETE_B);
    await seedChanges();
    const res = await get(path(ATHLETE_A, "coach-changes"), COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data.changes).toEqual([
      {
        kind: "programme_added",
        at: "2026-11-20T09:00:00.000Z",
        name: "Mobility",
        fromName: null,
      },
      {
        kind: "workout_removed",
        at: "2026-11-15T09:00:00.000Z",
        name: null,
        fromName: null,
      },
      {
        kind: "workout_added",
        at: "2026-11-14T09:00:00.000Z",
        name: "Core finisher",
        fromName: null,
      },
      {
        kind: "workout_swapped",
        at: "2026-11-12T09:00:00.000Z",
        name: "Split squats",
        fromName: "Lunges",
      },
    ]);
    // The read is logged to the coach read-audit, like the other two.
    const log = await db.select().from(schema.clientDataAccessLog);
    expect(log.map((l) => [l.dataCategory, l.route])).toEqual([
      ["coach_changes", "/trainers/me/clients/:clientId/coach-changes"],
    ]);
  });

  it("is empty for a client with no changes, and 403 for another coach's client", async () => {
    await relate(COACH_A, ATHLETE_A);
    const empty = await get(path(ATHLETE_A, "coach-changes"), COACH_A);
    expect(empty.json.data.changes).toEqual([]);

    await relate(COACH_B, ATHLETE_B);
    await seedChanges();
    const res = await get(path(ATHLETE_B, "coach-changes"), COACH_B);
    expect(res.status).toBe(200);
    expect(res.json.data.changes).toEqual([]);
    const denied = await get(path(ATHLETE_B, "coach-changes"), COACH_A);
    expect(denied.status).toBe(403);
    expect(denied.json.data).toBeUndefined();
  });
});

describe("GET /trainers/me/clients/:clientId/notes-timeline (PER-218)", () => {
  async function note(
    trainerId: string,
    clientId: string,
    content: string,
    at: string,
  ) {
    await db.insert(schema.trainerClientNotes).values({
      trainerId,
      clientId,
      title: "",
      content,
      createdAt: new Date(at),
    } as typeof schema.trainerClientNotes.$inferInsert);
  }

  async function brief(
    trainerId: string,
    clientId: string,
    message: string,
    at: string,
  ) {
    await db.insert(schema.trainerActionsAudit).values({
      trainerId,
      clientId,
      actionType: "brief_sent",
      targetTable: "notifications",
      targetRowId: randomUUID(),
      payload: { message },
      createdAt: new Date(at),
    });
  }

  async function session(
    trainerId: string,
    clientId: string,
    relationshipId: string,
    startsAt: string,
    over: {
      notes?: string | null;
      location?: string | null;
      workoutName?: string;
      cancelled?: boolean;
      status?: "invited" | "accepted" | "declined" | "cancelled";
    } = {},
  ) {
    const id = randomUUID();
    let workoutId: string | null = null;
    if (over.workoutName) {
      workoutId = randomUUID();
      await db.insert(schema.workouts).values({
        id: workoutId,
        name: over.workoutName,
        createdBy: trainerId,
      } as typeof schema.workouts.$inferInsert);
    }
    await db.insert(schema.coachSessions).values({
      id,
      trainerId,
      kind: "in_person",
      startsAt: new Date(startsAt),
      durationMin: 60,
      location: over.location ?? null,
      workoutId,
      notes: over.notes === undefined ? "Good session." : over.notes,
      cancelledAt: over.cancelled ? new Date(startsAt) : null,
    });
    await db.insert(schema.coachSessionAttendees).values({
      sessionId: id,
      clientId,
      relationshipId,
      status: over.status ?? "accepted",
    });
  }

  it("lists this coach's private notes, briefs and past session notes, newest first", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await note(
      COACH_A,
      ATHLETE_A,
      "Left knee: no deep lunges.",
      "2026-10-14T09:00:00Z",
    );
    await note(
      COACH_A,
      ATHLETE_A,
      "Prefers 07:00 sessions.",
      "2026-08-04T09:00:00Z",
    );
    await brief(
      COACH_A,
      ATHLETE_A,
      "Week 6 focus: squat top set.",
      "2026-10-20T09:00:00Z",
    );
    await session(COACH_A, ATHLETE_A, rel, "2026-10-21T07:00:00Z", {
      location: "Studio A",
      workoutName: "Lower A",
      notes: "great depth, cue knees out on set 3.",
    });
    // Left out: a future session, a cancelled one, one with blank notes,
    // and other kinds of audit row.
    await session(COACH_A, ATHLETE_A, rel, "2026-11-30T07:00:00Z");
    await session(COACH_A, ATHLETE_A, rel, "2026-10-01T07:00:00Z", {
      cancelled: true,
    });
    await session(COACH_A, ATHLETE_A, rel, "2026-10-02T07:00:00Z", {
      notes: "  ",
    });
    await db.insert(schema.trainerActionsAudit).values({
      trainerId: COACH_A,
      clientId: ATHLETE_A,
      actionType: "workout_assigned",
      targetTable: "workout_assignments",
      targetRowId: randomUUID(),
      payload: { message: "not a brief" },
    });

    const res = await get(path(ATHLETE_A, "notes-timeline"), COACH_A);
    expect(res.status).toBe(200);
    expect(
      res.json.data.entries.map((e: Json) => [
        e.kind,
        e.text,
        e.at.slice(0, 10),
      ]),
    ).toEqual([
      [
        "session",
        "Studio A · Lower A · great depth, cue knees out on set 3.",
        "2026-10-21",
      ],
      ["brief", "Week 6 focus: squat top set.", "2026-10-20"],
      ["private", "Left knee: no deep lunges.", "2026-10-14"],
      ["private", "Prefers 07:00 sessions.", "2026-08-04"],
    ]);
    const log = await db.select().from(schema.clientDataAccessLog);
    expect(log.map((l) => l.dataCategory)).toEqual(["notes_timeline"]);
  });

  it("lists sessions the client is booked on (invited or accepted), not ones they declined or were removed from", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await session(COACH_A, ATHLETE_A, rel, "2026-10-21T07:00:00Z", {
      notes: "accepted",
      status: "accepted",
    });
    await session(COACH_A, ATHLETE_A, rel, "2026-10-20T07:00:00Z", {
      notes: "invited",
      status: "invited",
    });
    await session(COACH_A, ATHLETE_A, rel, "2026-10-19T07:00:00Z", {
      notes: "declined",
      status: "declined",
    });
    // Removed from a group session: the attendee row is cancelled.
    await session(COACH_A, ATHLETE_A, rel, "2026-10-18T07:00:00Z", {
      notes: "removed",
      status: "cancelled",
    });

    const res = await get(path(ATHLETE_A, "notes-timeline"), COACH_A);
    expect(res.status).toBe(200);
    expect(res.json.data.entries.map((e: Json) => e.text)).toEqual([
      "accepted",
      "invited",
    ]);
  });

  it("two coaches of the same athlete never see each other's notes, briefs or sessions", async () => {
    await relate(COACH_A, ATHLETE_A);
    const relB = await relate(COACH_B, ATHLETE_A);
    await note(COACH_B, ATHLETE_A, "Coach B private.", "2026-11-01T09:00:00Z");
    await brief(COACH_B, ATHLETE_A, "Coach B brief.", "2026-11-02T09:00:00Z");
    await session(COACH_B, ATHLETE_A, relB, "2026-11-03T07:00:00Z", {
      notes: "B session",
    });
    // Coach A's note on a different athlete.
    await note(COACH_A, ATHLETE_B, "About Lena.", "2026-11-04T09:00:00Z");

    const a = await get(path(ATHLETE_A, "notes-timeline"), COACH_A);
    expect(a.status).toBe(200);
    expect(a.json.data.entries).toEqual([]);
    const b = await get(path(ATHLETE_A, "notes-timeline"), COACH_B);
    expect(b.json.data.entries.map((e: Json) => e.kind)).toEqual([
      "session",
      "brief",
      "private",
    ]);
  });

  it("is 403 for the wrong coach, an ended relationship and a non-coach; 401 without a token", async () => {
    await relate(COACH_B, ATHLETE_B);
    await note(COACH_B, ATHLETE_B, "Private to B.", "2026-11-01T09:00:00Z");
    const wrong = await get(path(ATHLETE_B, "notes-timeline"), COACH_A);
    expect(wrong.status).toBe(403);
    expect(wrong.json.code).toBe("not_your_client");
    expect(wrong.json.data).toBeUndefined();

    await relate(COACH_A, ATHLETE_A, "ended");
    expect((await get(path(ATHLETE_A, "notes-timeline"), COACH_A)).status).toBe(
      403,
    );
    const plain = await get(path(ATHLETE_A, "notes-timeline"), PLAIN_USER);
    expect(plain.status).toBe(403);
    expect(plain.json.code).toBe("not_a_trainer");
    expect((await get(path(ATHLETE_A, "notes-timeline"), null)).status).toBe(
      401,
    );
    // A refused read is not logged.
    expect(await db.select().from(schema.clientDataAccessLog)).toEqual([]);
  });
});

// ─── PER-212 per-area sharing ────────────────────────────────────────────────

describe("PER-212: the sections follow what the client shares", () => {
  it("training-week answers Not shared without Workouts and records", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await shareAreas(rel, COACH_A, ATHLETE_A, { workouts: false });
    const res = await get(path(ATHLETE_A, "training-week"), COACH_A);
    expect(res.status).toBe(403);
    expect(res.json).toEqual({
      code: "not_shared",
      area: "workouts",
      message: "Not shared",
    });
  });

  it("habits-week answers Not shared without Habits and steps", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    await shareAreas(rel, COACH_A, ATHLETE_A, { habits: false });
    const res = await get(path(ATHLETE_A, "habits-week"), COACH_A);
    expect(res.status).toBe(403);
    expect(res.json.code).toBe("not_shared");
    expect(res.json.area).toBe("habits");
  });

  it("habits-week leaves out a habit whose other area is off; the sleep habit follows Habits and steps", async () => {
    const rel = await relate(COACH_A, ATHLETE_A);
    // Workouts off hides the gym habit. Sleep is off too, and the sleep habit
    // still shows (Brad, 5 Dec: it is a habit, not Health sleep data).
    await shareAreas(rel, COACH_A, ATHLETE_A, {
      workouts: false,
      sleep: false,
    });
    await habit(ATHLETE_A, "steps", "Steps", "8000", ["2026-11-20"]);
    await habit(ATHLETE_A, "gym", "Gym", "3", []);
    await habit(ATHLETE_A, "sleep", "Sleep", "7", []);
    const res = await get(path(ATHLETE_A, "habits-week"), COACH_A);
    expect(res.status).toBe(200);
    expect(
      res.json.data.habits.map((h: { category: string }) => h.category).sort(),
    ).toEqual(["sleep", "steps"]);
  });
});
