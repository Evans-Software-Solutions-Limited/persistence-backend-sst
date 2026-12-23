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
 * PER-247: the Gym bar's count against the streak's, through the real queries
 * on PGlite. Both must give the same week the same number.
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => holder.db,
  createDb: () => holder.db,
}));

import { habitsGridWindow } from "../../habits/habitsView";
import { weekMet } from "../../streaks/collection";
import { periodEndISO, periodStartFromEndISO } from "../../streaks/period";
import type { UserStreak } from "@persistence/db/schema";
import { StreakRepository } from "../streakRepository";

const dialect = new PgDialect();
const TABLES = [
  schema.workoutSessions,
  schema.userGoals,
  schema.habitConfigs,
  schema.nutritionTargets,
  schema.nutritionEntries,
];

/** Columns, defaults and plain primary keys (the other PGlite suites' helper). */
function ddl(table: PgTable): string {
  const cfg = getTableConfig(table);
  const columns = cfg.columns.map((c) => {
    const type = c.enumValues?.length ? "text" : c.getSQLType();
    let def = "";
    if (c.default !== undefined) {
      def =
        " default " +
        (is(c.default, SQL)
          ? dialect.sqlToQuery(c.default).sql
          : typeof c.default === "string"
            ? `'${c.default.replaceAll("'", "''")}'`
            : typeof c.default === "object"
              ? `'${JSON.stringify(c.default)}'`
              : String(c.default as number | boolean | bigint));
    }
    return `"${c.name}" ${type}${c.notNull ? " not null" : ""}${c.primary ? " primary key" : ""}${def}`;
  });
  return `create table "${cfg.name}" (${columns.join(",")});`;
}

const SAM = randomUUID();
const ALEX = randomUUID();
const GOALS = { [SAM]: randomUUID(), [ALEX]: randomUUID() };
const repo = new StreakRepository();

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;

beforeAll(async () => {
  pg = await PGlite.create();
  db = drizzle(pg, { schema });
  // postgres.js answers `execute` with the rows themselves; PGlite wraps them.
  const execute = db.execute.bind(db);
  holder.db = Object.assign(db, {
    execute: async (query: SQL) => (await execute(query)).rows,
  });
});
afterAll(async () => {
  await pg.close();
});
beforeEach(async () => {
  await pg.exec("drop schema if exists public cascade; create schema public;");
  for (const t of TABLES) await pg.exec(ddl(t));
  for (const userId of [SAM, ALEX]) {
    await db.insert(schema.userGoals).values({
      id: GOALS[userId],
      userId,
      goalTypeId: randomUUID(),
      isActive: true,
    } as unknown as typeof schema.userGoals.$inferInsert);
    await db.insert(schema.habitConfigs).values({
      id: randomUUID(),
      userId,
      goalId: GOALS[userId],
      category: "gym",
      completionRule: "count",
      period: "weekly",
      unit: "x",
      targetValue: "3",
      effectiveFrom: "2026-01-05",
    } as unknown as typeof schema.habitConfigs.$inferInsert);
  }
});

const trained = (userId: string, completedAt: string, status = "completed") =>
  db.insert(schema.workoutSessions).values({
    id: randomUUID(),
    userId,
    name: "Push",
    status,
    startedAt: new Date(completedAt),
    completedAt: new Date(completedAt),
  } as unknown as typeof schema.workoutSessions.$inferInsert);

/** The week's count as the app adds it up, and as the streak does. */
async function week(userId: string, now: string, tz = "Europe/London") {
  const at = new Date(now);
  const end = periodEndISO(at, "weekly", tz);
  const start = periodStartFromEndISO(end, "weekly");
  const rows = await repo.getDerivedHabitCompletions(
    userId,
    habitsGridWindow(at, tz),
    tz,
  );
  const inWeek = rows.filter(
    (r) => r.localCompletedDate >= start && r.localCompletedDate <= end,
  );
  const [streak] = await repo.getCollectionHabitAggregates(
    userId,
    start,
    end,
    tz,
  );
  return {
    bar: inWeek.reduce((n, r) => n + Number(r.value), 0),
    days: inWeek.map((r) => r.localCompletedDate).sort(),
    streak: streak!.sessionCount,
    met: weekMet(streak!),
  };
}

// The week of Monday 16 Nov 2026.
const FRIDAY = "2026-11-20T10:00:00Z";

describe("Gym sessions this week: the bar agrees with the streak", () => {
  it("counts two sessions in one day as two, and ticks that day once", async () => {
    await trained(SAM, "2026-11-16T07:00:00Z");
    await trained(SAM, "2026-11-16T18:00:00Z");
    await trained(SAM, "2026-11-17T18:00:00Z");
    expect(await week(SAM, FRIDAY)).toEqual({
      bar: 3,
      days: ["2026-11-16", "2026-11-17"],
      streak: 3,
      met: true,
    });
  });

  it("counts only the user's own sessions", async () => {
    await trained(SAM, "2026-11-16T07:00:00Z");
    await trained(ALEX, "2026-11-16T07:00:00Z");
    await trained(ALEX, "2026-11-18T07:00:00Z");
    expect(await week(SAM, FRIDAY)).toMatchObject({ bar: 1, streak: 1 });
    expect(await week(ALEX, FRIDAY)).toMatchObject({ bar: 2, streak: 2 });
    const rows = await repo.getDerivedHabitCompletions(
      SAM,
      habitsGridWindow(new Date(FRIDAY), "Europe/London"),
      "Europe/London",
    );
    expect(rows.every((r) => r.userId === SAM && r.goalId === GOALS[SAM])).toBe(
      true,
    );
  });

  it("leaves out sessions that weren't finished", async () => {
    await trained(SAM, "2026-11-16T07:00:00Z", "in_progress");
    await trained(SAM, "2026-11-17T07:00:00Z", "cancelled");
    expect(await week(SAM, FRIDAY)).toEqual({
      bar: 0,
      days: [],
      streak: 0,
      met: false,
    });
  });

  it("starts the week at Monday midnight in the user's time zone", async () => {
    // Monday 03:00 UTC: Monday in London, still Sunday in New York.
    await trained(SAM, "2026-11-16T03:00:00Z");
    // Monday 06:00 UTC: Monday in both.
    await trained(SAM, "2026-11-16T06:00:00Z");
    expect(await week(SAM, FRIDAY, "Europe/London")).toMatchObject({
      bar: 2,
      streak: 2,
    });
    expect(await week(SAM, FRIDAY, "America/New_York")).toMatchObject({
      bar: 1,
      days: ["2026-11-16"],
      streak: 1,
    });
  });

  it("puts sessions either side of midnight on the days the grid ticks", async () => {
    // 23:30 Tuesday and 00:30 Wednesday in New York, both Wednesday in London.
    await trained(SAM, "2026-11-18T04:30:00Z");
    await trained(SAM, "2026-11-18T05:30:00Z");
    const perDay = async (tz: string) => {
      const window = habitsGridWindow(new Date(FRIDAY), tz);
      const rows = await repo.getDerivedHabitCompletions(SAM, window, tz);
      const [grid] = await repo.getDerivedHabitGridRows(SAM, window, tz);
      // A day has a count exactly when the grid ticks it.
      expect(rows.map((r) => r.localCompletedDate)).toEqual(
        window.filter((_, i) => grid!.days[i]),
      );
      return Object.fromEntries(
        rows.map((r) => [r.localCompletedDate, r.value]),
      );
    };
    expect(await perDay("America/New_York")).toEqual({
      "2026-11-17": "1",
      "2026-11-18": "1",
    });
    expect(await perDay("Europe/London")).toEqual({ "2026-11-18": "2" });
  });

  it("keeps the whole week on Sunday, and starts again on Monday", async () => {
    await trained(SAM, "2026-11-16T07:00:00Z");
    await trained(SAM, "2026-11-22T20:00:00Z");
    expect(await week(SAM, "2026-11-22T21:00:00Z")).toMatchObject({
      bar: 2,
      streak: 2,
    });
    expect(await week(SAM, "2026-11-23T07:00:00Z")).toMatchObject({
      bar: 0,
      streak: 0,
    });
  });
});

describe("StreakRepository on targets that are missing or can't be used", () => {
  const streak = (over: Partial<UserStreak>) =>
    ({ userId: SAM, sourceGoalId: null, ...over }) as UserStreak;
  const satisfied = (s: UserStreak, start: string, end = start) =>
    repo.isPeriodSatisfied(s, start, end, "Europe/London");

  it("a workout streak whose goal has no target, or is gone, needs one session", async () => {
    for (const sourceGoalId of [GOALS[SAM]!, randomUUID()]) {
      const s = streak({ streakType: "workout_streak", sourceGoalId });
      await pg.exec("delete from workout_sessions");
      expect(await satisfied(s, "2026-11-16", "2026-11-22")).toBe(false);
      await trained(SAM, "2026-11-17T07:00:00Z");
      expect(await satisfied(s, "2026-11-16", "2026-11-22")).toBe(true);
    }
  });

  it("a calorie target of 0 is never met, not even by eating nothing", async () => {
    await db.insert(schema.nutritionTargets).values({
      id: randomUUID(),
      userId: SAM,
      dailyKcal: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
    } as unknown as typeof schema.nutritionTargets.$inferInsert);
    const s = streak({ streakType: "nutrition_streak" });
    expect(await satisfied(s, "2026-11-17")).toBe(false);
  });

  it("a calorie habit without a leniency counts only days exactly on target", async () => {
    const goalId = randomUUID();
    await db.insert(schema.userGoals).values({
      id: goalId,
      userId: SAM,
      goalTypeId: randomUUID(),
      isActive: true,
    } as unknown as typeof schema.userGoals.$inferInsert);
    await db.insert(schema.habitConfigs).values({
      id: randomUUID(),
      userId: SAM,
      goalId,
      category: "calories",
      completionRule: "within_tolerance",
      period: "daily",
      unit: "kcal",
      targetValue: "2000",
      daysPerWeek: 6,
      tolerancePct: null,
      effectiveFrom: "2026-01-05",
    } as unknown as typeof schema.habitConfigs.$inferInsert);
    const ate = (kcal: number, loggedAt: string) =>
      db.insert(schema.nutritionEntries).values({
        id: randomUUID(),
        userId: SAM,
        kcal,
        loggedAt: new Date(loggedAt),
        mealSlot: "lunch",
        servings: "1",
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
      } as unknown as typeof schema.nutritionEntries.$inferInsert);
    await ate(2000, "2026-11-16T12:00:00Z");
    await ate(2001, "2026-11-17T12:00:00Z");
    const all = await repo.getCollectionHabitAggregates(
      SAM,
      "2026-11-16",
      "2026-11-22",
      "Europe/London",
    );
    expect(all.find((h) => h.goalId === goalId)).toMatchObject({
      qualifyingDays: 1,
      tolerancePct: null,
    });
  });
});
