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
 * PER-222 (C10f / C10m): the This week band's other areas, on PGlite through
 * the real queries. Tables come from the Drizzle mirror (no foreign keys, so
 * rows can be seeded directly). Coach B co-coaches Sam, so every area proves
 * it reads only the caller's own rows on the client's current relationship.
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

import type { CoachScope } from "../../relationships/resolveCoachScope";
import { settingsDto } from "../../coaching/clientSettings";
import { LEGACY_SHARING_AREAS } from "../../relationships/sharingAreas";
import type { AdherenceReport } from "../computeAdherence";
import {
  loadClientWeek,
  pickWeekCheckIn,
  pickWeekForms,
  safeClientWeek,
  type WeekFormRow,
} from "../clientWeek";

const dialect = new PgDialect();

const TABLES = [
  schema.profiles,
  schema.ptClientRelationships,
  schema.coachClientSettings,
  schema.coachForms,
  schema.coachFormRequests,
  schema.coachFormResponses,
  schema.chatChannels,
  schema.coachEvents,
  schema.workouts,
  schema.programAssignments,
  schema.workoutAssignments,
  schema.workoutSessions,
  schema.nutritionEntries,
  schema.nutritionTargets,
  schema.userGoals,
  schema.habitConfigs,
  schema.habitCompletions,
  schema.coachDataSharingAreas,
];

/** Columns, defaults and plain primary keys (the other PGlite suites' helper). */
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
const HOUR = 3_600_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const COACHED_SINCE = new Date("2026-01-01T00:00:00Z");

const COACH_A = randomUUID();
const COACH_B = randomUUID();
const SAM = randomUUID();
const REL_A = randomUUID();
const REL_B = randomUUID();
/** Sam's earlier, ended relationship with coach A. */
const REL_OLD = randomUUID();

const scope = (
  trainerId = COACH_A,
  relationshipId = REL_A,
  over: Partial<ReturnType<typeof settingsDto>> = {},
): CoachScope => ({
  trainerId,
  clientId: SAM,
  relationshipId,
  activatedAt: COACHED_SINCE.toISOString(),
  settings: { ...settingsDto(null, relationshipId, SAM), ...over },
  sharing: { ...LEGACY_SHARING_AREAS },
});

/** A 7-day report with calories tracked (the values don't matter here). */
const TRACKED: AdherenceReport = {
  asOf: NOW.toISOString(),
  windowDays: 7,
  calories: {
    from: "2026-11-13",
    to: "2026-11-19",
    daysOnTarget: 5,
    daysCounted: 7,
    daysNotLogged: 0,
    daysOver: 1,
    daysUnder: 1,
    perDay: [],
  },
};
const UNTRACKED: AdherenceReport = { asOf: NOW.toISOString(), windowDays: 7 };

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;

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
  await db.insert(schema.profiles).values([
    { id: COACH_A, email: "a@x.test", role: "personal_trainer" },
    { id: COACH_B, email: "b@x.test", role: "personal_trainer" },
    { id: SAM, email: "sam@x.test", role: "user", timezone: "Europe/London" },
  ] as (typeof schema.profiles.$inferInsert)[]);
  await db.insert(schema.ptClientRelationships).values([
    {
      id: REL_A,
      trainerId: COACH_A,
      clientId: SAM,
      status: "active",
      activatedAt: COACHED_SINCE,
    },
    {
      id: REL_B,
      trainerId: COACH_B,
      clientId: SAM,
      status: "active",
      activatedAt: COACHED_SINCE,
    },
    {
      id: REL_OLD,
      trainerId: COACH_A,
      clientId: SAM,
      status: "terminated",
      activatedAt: new Date("2025-01-01T00:00:00Z"),
    },
  ] as (typeof schema.ptClientRelationships.$inferInsert)[]);
});

// ─── Seeding ────────────────────────────────────────────────────────────────

async function form(
  title: string,
  trainerId: string = COACH_A,
): Promise<string> {
  const id = randomUUID();
  await db.insert(schema.coachForms).values({ id, trainerId, title });
  return id;
}

async function request(opts: {
  formId: string;
  trigger: string;
  sentAt: Date;
  dueAt?: Date | null;
  status?: string;
  late?: boolean;
  trainerId?: string;
  relationshipId?: string;
  submittedAt?: Date;
  reviewedAt?: Date;
}): Promise<string> {
  const id = randomUUID();
  await db.insert(schema.coachFormRequests).values({
    id,
    trainerId: opts.trainerId ?? COACH_A,
    clientId: SAM,
    relationshipId: opts.relationshipId ?? REL_A,
    formId: opts.formId,
    formVersionId: randomUUID(),
    trigger: opts.trigger,
    periodKey: id,
    sentAt: opts.sentAt,
    dueAt: opts.dueAt ?? null,
    status: opts.status ?? (opts.submittedAt ? "completed" : "pending"),
    completedAt: opts.submittedAt ?? null,
    late: opts.late ?? false,
  });
  if (opts.submittedAt) {
    await db.insert(schema.coachFormResponses).values({
      requestId: id,
      clientId: SAM,
      answers: {},
      submittedAt: opts.submittedAt,
      reviewedAt: opts.reviewedAt ?? null,
    });
  }
  return id;
}

async function channel(
  relationshipId: string,
  trainerId: string,
  coachRepliedAt: Date | null = null,
) {
  await db.insert(schema.chatChannels).values({
    relationshipId,
    streamChannelId: `coach-${relationshipId}`,
    trainerId,
    clientId: SAM,
    state: "active",
    coachRepliedAt,
  });
}

async function clientMessage(
  at: Date,
  opts: {
    trainerId?: string;
    relationshipId?: string;
    actioned?: boolean;
  } = {},
) {
  await db.insert(schema.coachEvents).values({
    trainerId: opts.trainerId ?? COACH_A,
    clientId: SAM,
    relationshipId: opts.relationshipId ?? REL_A,
    kind: "message_received",
    occurredAt: at,
    actionedAt: opts.actioned ? NOW : null,
    dedupeKey: `message_received:${randomUUID()}`,
  });
}

async function programme(opts: {
  assignedBy: string;
  mode: "sequence" | "dated";
  startDate: string;
  workouts: { name: string; status: string }[];
  status?: string;
}) {
  const assignmentId = randomUUID();
  await db.insert(schema.programAssignments).values({
    id: assignmentId,
    programId: randomUUID(),
    clientId: SAM,
    assignedBy: opts.assignedBy,
    startDate: opts.startDate,
    status: opts.status ?? "started",
    scheduleMode: opts.mode,
  } as typeof schema.programAssignments.$inferInsert);
  for (const [i, w] of opts.workouts.entries()) {
    const workoutId = randomUUID();
    await db.insert(schema.workouts).values({ id: workoutId, name: w.name });
    await db.insert(schema.workoutAssignments).values({
      trainerId: opts.assignedBy,
      clientId: SAM,
      workoutId,
      assignedDate: opts.startDate,
      status: w.status,
      programAssignmentId: assignmentId,
      sequenceIndex: opts.mode === "sequence" ? i : null,
    } as typeof schema.workoutAssignments.$inferInsert);
  }
}

async function settings(trainerId: string, relationshipId: string) {
  await db.insert(schema.coachClientSettings).values({
    relationshipId,
    trainerId,
    clientId: SAM,
    trackCalories: true,
  });
}

async function calorieHabit(assignedBy: string, daysPerWeek: number) {
  const goalId = randomUUID();
  await db.insert(schema.userGoals).values({
    id: goalId,
    userId: SAM,
    goalTypeId: randomUUID(),
    isActive: true,
    assignedByUserId: assignedBy,
  });
  await db.insert(schema.habitConfigs).values({
    userId: SAM,
    goalId,
    category: "calories",
    targetValue: "2000",
    unit: "kcal",
    period: "daily",
    completionRule: "within_tolerance",
    daysPerWeek,
    tolerancePct: "10",
    effectiveFrom: "2026-10-01",
  } as typeof schema.habitConfigs.$inferInsert);
}

/** Seven completed days, `on` of them at 2,000 kcal, the rest at 3,000. */
async function calorieWeek(on: number) {
  await db.insert(schema.nutritionTargets).values({
    userId: SAM,
    dailyKcal: "2000",
    proteinG: "150",
    carbsG: "200",
    fatG: "60",
  } as typeof schema.nutritionTargets.$inferInsert);
  for (let d = 1; d <= 7; d++) {
    await db.insert(schema.nutritionEntries).values({
      userId: SAM,
      loggedAt: ago(d),
      mealSlot: "lunch",
      servings: "1",
      kcal: d <= on ? "2000" : "3000",
      proteinG: "0",
      carbsG: "0",
      fatG: "0",
    } as typeof schema.nutritionEntries.$inferInsert);
  }
}

// ─── Weekly check-in ────────────────────────────────────────────────────────

describe("checkIn", () => {
  it("is null when no weekly check-in went out in the last 7 days", async () => {
    const weekly = await form("Weekly check-in");
    await request({
      formId: weekly,
      trigger: "weekly",
      sentAt: ago(7.5),
      submittedAt: ago(7),
    });
    const week = await loadClientWeek(scope(), TRACKED, NOW);
    expect(week.checkIn).toBeNull();
  });

  it("is the newest one: done on time, to review", async () => {
    const weekly = await form("Weekly check-in");
    await request({
      formId: weekly,
      trigger: "weekly",
      sentAt: ago(6),
      submittedAt: ago(5.9),
      reviewedAt: ago(5),
    });
    await request({
      formId: weekly,
      trigger: "weekly",
      sentAt: ago(5),
      dueAt: ago(4),
      submittedAt: ago(4.9),
    });
    const week = await loadClientWeek(scope(), TRACKED, NOW);
    expect(week.checkIn).toEqual({
      state: "done",
      formTitle: "Weekly check-in",
      sentAt: ago(5).toISOString(),
      dueAt: ago(4).toISOString(),
      submittedAt: ago(4.9).toISOString(),
      late: false,
      reviewed: false,
    });
  });

  it("says late and reviewed when the answer came after the due time and was reviewed", async () => {
    const weekly = await form("Sunday check-in");
    await request({
      formId: weekly,
      trigger: "weekly",
      sentAt: ago(3),
      dueAt: ago(2),
      submittedAt: ago(1),
      late: true,
      reviewedAt: ago(0.5),
    });
    const week = await loadClientWeek(scope(), TRACKED, NOW);
    expect(week.checkIn).toMatchObject({
      state: "done",
      formTitle: "Sunday check-in",
      late: true,
      reviewed: true,
    });
  });

  it("is waiting before its due time and missed after it", async () => {
    const weekly = await form("Weekly check-in");
    const id = await request({
      formId: weekly,
      trigger: "weekly",
      sentAt: ago(1),
      dueAt: new Date(NOW.getTime() + HOUR),
    });
    expect((await loadClientWeek(scope(), TRACKED, NOW)).checkIn).toMatchObject(
      { state: "waiting", submittedAt: null, late: false },
    );
    const later = new Date(NOW.getTime() + 2 * HOUR);
    expect(
      (await loadClientWeek(scope(), TRACKED, later)).checkIn,
    ).toMatchObject({ state: "missed" });
    // The scheduler's stored `missed` says the same.
    await pg.query(
      "update coach_form_requests set status = 'missed' where id = $1",
      [id],
    );
    expect((await loadClientWeek(scope(), TRACKED, NOW)).checkIn).toMatchObject(
      { state: "missed" },
    );
  });

  it("ignores daily, one-off and exit forms, cancelled requests, a co-coach's and an earlier relationship's", async () => {
    const f = await form("Weekly check-in");
    const b = await form("B's check-in", COACH_B);
    await request({ formId: f, trigger: "daily", sentAt: ago(1) });
    await request({ formId: f, trigger: "once", sentAt: ago(1) });
    await request({ formId: f, trigger: "on_end", sentAt: ago(1) });
    await request({
      formId: f,
      trigger: "weekly",
      sentAt: ago(1),
      status: "cancelled",
    });
    await request({
      formId: b,
      trigger: "weekly",
      sentAt: ago(1),
      trainerId: COACH_B,
      relationshipId: REL_B,
    });
    await request({
      formId: f,
      trigger: "weekly",
      sentAt: ago(1),
      relationshipId: REL_OLD,
    });
    expect((await loadClientWeek(scope(), TRACKED, NOW)).checkIn).toBeNull();
    // Coach B sees their own.
    expect(
      (await loadClientWeek(scope(COACH_B, REL_B), TRACKED, NOW)).checkIn,
    ).toMatchObject({ formTitle: "B's check-in", state: "waiting" });
  });
});

// ─── Forms ──────────────────────────────────────────────────────────────────

describe("forms", () => {
  it("counts one-off and intake forms still owed, newest first", async () => {
    const review = await form("Progress review");
    const intake = await form("Intake");
    await request({ formId: intake, trigger: "on_join", sentAt: ago(20) });
    await request({ formId: review, trigger: "once", sentAt: ago(6) });
    const week = await loadClientWeek(scope(), TRACKED, NOW);
    expect(week.forms).toEqual({
      outstanding: 2,
      newest: { title: "Progress review", sentAt: ago(6).toISOString() },
    });
  });

  it("leaves out answered, cancelled, closed and repeating forms, and other coaches'", async () => {
    const f = await form("Progress review");
    const b = await form("B's form", COACH_B);
    // Answered.
    await request({
      formId: f,
      trigger: "once",
      sentAt: ago(3),
      submittedAt: ago(2),
    });
    // Cancelled.
    await request({
      formId: f,
      trigger: "once",
      sentAt: ago(3),
      status: "cancelled",
    });
    // Missed and past the 7-day late window.
    await request({
      formId: f,
      trigger: "once",
      sentAt: ago(12),
      dueAt: ago(10),
      status: "missed",
    });
    // Repeating and exit forms aren't "Forms".
    await request({ formId: f, trigger: "weekly", sentAt: ago(1) });
    await request({ formId: f, trigger: "on_end", sentAt: ago(1) });
    // Co-coach and earlier relationship.
    await request({
      formId: b,
      trigger: "once",
      sentAt: ago(1),
      trainerId: COACH_B,
      relationshipId: REL_B,
    });
    await request({
      formId: f,
      trigger: "once",
      sentAt: ago(1),
      relationshipId: REL_OLD,
    });
    expect((await loadClientWeek(scope(), TRACKED, NOW)).forms).toEqual({
      outstanding: 0,
      newest: null,
    });
  });

  it("still counts a missed form inside the late window, stored or not", async () => {
    const f = await form("Progress review");
    await request({
      formId: f,
      trigger: "once",
      sentAt: ago(4),
      dueAt: ago(3),
      status: "missed",
    });
    await request({
      formId: f,
      trigger: "on_join",
      sentAt: ago(3),
      dueAt: ago(2),
    });
    expect(
      (await loadClientWeek(scope(), TRACKED, NOW)).forms.outstanding,
    ).toBe(2);
  });
});

// ─── Messages ───────────────────────────────────────────────────────────────

describe("messages", () => {
  it("is null without a chat channel", async () => {
    await clientMessage(ago(1));
    expect((await loadClientWeek(scope(), TRACKED, NOW)).messages).toBeNull();
  });

  it("is zero, up to date, when nothing is waiting", async () => {
    await channel(REL_A, COACH_A);
    expect((await loadClientWeek(scope(), TRACKED, NOW)).messages).toEqual({
      waiting: 0,
      oldestAt: null,
    });
  });

  it("counts the client's messages in the window since the coach last replied, not actioned ones", async () => {
    await channel(REL_A, COACH_A, ago(3));
    await clientMessage(ago(4)); // before the reply
    await clientMessage(ago(2.5));
    await clientMessage(ago(1));
    await clientMessage(ago(0.5), { actioned: true }); // replied from Today
    const week = await loadClientWeek(scope(), TRACKED, NOW);
    expect(week.messages).toEqual({
      waiting: 2,
      oldestAt: ago(2.5).toISOString(),
    });
  });

  it("with no reply seen yet, counts only the last 7 days", async () => {
    await channel(REL_A, COACH_A);
    await clientMessage(ago(8));
    await clientMessage(ago(6));
    expect((await loadClientWeek(scope(), TRACKED, NOW)).messages).toEqual({
      waiting: 1,
      oldestAt: ago(6).toISOString(),
    });
  });

  it("never counts a co-coach's thread", async () => {
    await channel(REL_A, COACH_A);
    await channel(REL_B, COACH_B);
    await clientMessage(ago(1), { trainerId: COACH_B, relationshipId: REL_B });
    expect(
      (await loadClientWeek(scope(), TRACKED, NOW)).messages?.waiting,
    ).toBe(0);
    expect(
      (await loadClientWeek(scope(COACH_B, REL_B), TRACKED, NOW)).messages
        ?.waiting,
    ).toBe(1);
  });
});

// ─── Next ───────────────────────────────────────────────────────────────────

describe("nextWorkout", () => {
  it("is Next of the newest live sequence programme this coach assigned", async () => {
    await programme({
      assignedBy: COACH_A,
      mode: "sequence",
      startDate: "2026-10-01",
      workouts: [
        { name: "Upper A", status: "completed" },
        { name: "Lower A", status: "assigned" },
      ],
    });
    await programme({
      assignedBy: COACH_A,
      mode: "sequence",
      startDate: "2026-11-01",
      workouts: [
        { name: "Upper B", status: "assigned" },
        { name: "Lower B", status: "assigned" },
      ],
    });
    expect((await loadClientWeek(scope(), TRACKED, NOW)).nextWorkout).toBe(
      "Upper B",
    );
  });

  it("skips a finished programme and ignores dated ones and other coaches'", async () => {
    await programme({
      assignedBy: COACH_A,
      mode: "sequence",
      startDate: "2026-11-10",
      workouts: [{ name: "Done", status: "completed" }],
    });
    await programme({
      assignedBy: COACH_A,
      mode: "dated",
      startDate: "2026-11-12",
      workouts: [{ name: "Dated", status: "assigned" }],
    });
    await programme({
      assignedBy: COACH_B,
      mode: "sequence",
      startDate: "2026-11-15",
      workouts: [{ name: "B's", status: "assigned" }],
    });
    await programme({
      assignedBy: COACH_A,
      mode: "sequence",
      startDate: "2026-11-16",
      status: "cancelled",
      workouts: [{ name: "Cancelled", status: "assigned" }],
    });
    expect(
      (await loadClientWeek(scope(), TRACKED, NOW)).nextWorkout,
    ).toBeNull();
    await programme({
      assignedBy: COACH_A,
      mode: "sequence",
      startDate: "2026-09-01",
      workouts: [{ name: "Older", status: "started" }],
    });
    expect((await loadClientWeek(scope(), TRACKED, NOW)).nextWorkout).toBe(
      "Older",
    );
  });
});

// ─── Calories pill ──────────────────────────────────────────────────────────

describe("caloriesOnTrack", () => {
  it("is null when calories aren't tracked or the coach set no Calories habit", async () => {
    await settings(COACH_A, REL_A);
    await calorieWeek(6);
    expect(
      (await loadClientWeek(scope(), UNTRACKED, NOW)).caloriesOnTrack,
    ).toBeNull();
    expect(
      (await loadClientWeek(scope(), TRACKED, NOW)).caloriesOnTrack,
    ).toBeNull();
    // Another coach's habit is not this coach's target.
    await calorieHabit(COACH_B, 5);
    expect(
      (await loadClientWeek(scope(), TRACKED, NOW)).caloriesOnTrack,
    ).toBeNull();
  });

  it("follows the coach's Calories habit (Today's on-track rule)", async () => {
    await settings(COACH_A, REL_A);
    await calorieWeek(5);
    await calorieHabit(COACH_A, 5);
    expect((await loadClientWeek(scope(), TRACKED, NOW)).caloriesOnTrack).toBe(
      true,
    );
    await pg.query("update habit_configs set days_per_week = 6");
    expect((await loadClientWeek(scope(), TRACKED, NOW)).caloriesOnTrack).toBe(
      false,
    );
  });

  it("PER-212: is null when the client doesn't share Habits and steps with this coach", async () => {
    await settings(COACH_A, REL_A);
    await calorieWeek(5);
    await calorieHabit(COACH_A, 5);
    await pg.query(
      `insert into coach_data_sharing_areas (relationship_id, trainer_id, client_id, workouts, food, body, habits, photos, sleep, source)
       values ($1, $2, $3, true, true, true, false, false, false, 'client_update')`,
      [REL_A, COACH_A, SAM],
    );
    expect(
      (await loadClientWeek(scope(), TRACKED, NOW)).caloriesOnTrack,
    ).toBeNull();
  });
});

// ─── Failure ────────────────────────────────────────────────────────────────

describe("safeClientWeek", () => {
  it("returns the week, or null (logged) when a read fails", async () => {
    await channel(REL_A, COACH_A);
    expect(await safeClientWeek(scope(), UNTRACKED, NOW)).toEqual({
      nextWorkout: null,
      checkIn: null,
      forms: { outstanding: 0, newest: null },
      messages: { waiting: 0, oldestAt: null },
      caloriesOnTrack: null,
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await pg.exec("drop table coach_events");
    expect(await safeClientWeek(scope(), UNTRACKED, NOW)).toBeNull();
    expect(log).toHaveBeenCalledWith(
      "[client-week] This week band failed",
      expect.objectContaining({ trainerId: COACH_A, clientId: SAM }),
    );
    log.mockRestore();
  });
});

// ─── Pure pickers ───────────────────────────────────────────────────────────

describe("pickers", () => {
  const row = (over: Partial<WeekFormRow>): WeekFormRow => ({
    trigger: "weekly",
    title: "Weekly check-in",
    status: "pending",
    sentAt: ago(1),
    dueAt: null,
    completedAt: null,
    late: false,
    submittedAt: null,
    reviewedAt: null,
    ...over,
  });

  it("treats a completed request with no answer row as done, and ignores one sent in the future", () => {
    expect(
      pickWeekCheckIn(
        [row({ status: "completed", completedAt: ago(0.5), late: true })],
        NOW,
      ),
    ).toMatchObject({
      state: "done",
      submittedAt: ago(0.5).toISOString(),
      late: true,
    });
    expect(
      pickWeekCheckIn([row({ sentAt: new Date(NOW.getTime() + HOUR) })], NOW),
    ).toBeNull();
    // Late only means something once answered.
    expect(pickWeekCheckIn([row({ late: true })], NOW)).toMatchObject({
      state: "waiting",
      late: false,
    });
  });

  it("owes a missed one-off form with no due time, and never a completed or answered one", () => {
    expect(
      pickWeekForms(
        [
          row({ trigger: "once", status: "missed" }),
          row({ trigger: "once", status: "completed" }),
          row({ trigger: "on_join", submittedAt: ago(1) }),
        ],
        NOW,
      ).outstanding,
    ).toBe(1);
  });
});
