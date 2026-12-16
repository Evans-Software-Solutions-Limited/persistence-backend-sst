import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { eq, is, SQL } from "drizzle-orm";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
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

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));

import { PersonalRecordsRepository } from "../personalRecordsRepository";
import {
  SessionRepository,
  type RecordSessionInput,
} from "../sessionRepository";

/**
 * Sentry PERSISTENCE-BACKEND-C: weight × reps overflowed
 * `personal_records.value` numeric(10,2) and rolled the whole workout back.
 * Runs against a real Postgres (PGlite) because only the column type raises it.
 */
let pg: PGlite;
let db: ReturnType<typeof drizzle>;
const userId = randomUUID();
const lift = randomUUID();
const run = randomUUID();
const dialect = new PgDialect();
const tables = [
  schema.profiles,
  schema.exercises,
  schema.workoutSessions,
  schema.sessionExercises,
  schema.exerciseSets,
  schema.personalRecords,
  schema.togetherActors,
  schema.togetherJobs,
  schema.togetherReviewedResults,
];

function ddl(table: PgTable) {
  const cfg = getTableConfig(table);
  const cols = cfg.columns.map((c) => {
    const type = c.enumValues?.length ? "text" : c.getSQLType();
    const def =
      c.hasDefault && is(c.default, SQL)
        ? ` default ${dialect.sqlToQuery(c.default).sql}`
        : "";
    // Only the recorded tables need their constraints; seeds stay minimal.
    return `"${c.name}" ${type}${c.primary ? " primary key" : ""}${def}`;
  });
  return `create table "${cfg.name}" (${cols.join(",")});`;
}

beforeAll(async () => {
  pg = await PGlite.create();
  for (const table of tables) await pg.exec(ddl(table));
  await pg.exec(
    `create type record_type as enum ('1rm','3rm','5rm','10rm','max_reps','max_weight','max_volume','best_time','longest_distance');
     create unique index on personal_records (user_id, exercise_id, record_type);
     create unique index on workout_sessions (user_id, client_session_id);
     insert into profiles (id) values ('${userId}');
     insert into exercises (id, name) values ('${lift}', 'Bench'), ('${run}', 'Run');`,
  );
  db = drizzle(pg, { schema });
  holder.db = db;
});
beforeEach(() =>
  pg.exec(
    "delete from personal_records; delete from exercise_sets; delete from session_exercises; delete from workout_sessions;",
  ),
);
afterAll(() => pg.close());

const prs = new PersonalRecordsRepository();
const record = (exercises: RecordSessionInput["exercises"]) =>
  new SessionRepository().recordSession(
    userId,
    {
      clientSessionId: randomUUID(),
      name: "Workout",
      startedAt: "2026-12-16T15:00:00.000Z",
      completedAt: "2026-12-16T16:00:00.000Z",
      status: "completed",
      exercises,
    },
    (uid, sid, tx) => prs.recordPRsForSession(uid, sid, tx),
  );
const storedRecords = async () =>
  Object.fromEntries(
    (await db.select().from(schema.personalRecords)).map((r) => [
      r.recordType,
      r.value,
    ]),
  );

describe("recording a workout with an impossible count", () => {
  it("saves the workout, blanks the reps and keeps the other set's records", async () => {
    await record([
      {
        exerciseId: lift,
        category: "strength",
        sortOrder: 0,
        sets: [
          { setNumber: 1, reps: 8, weightKg: 60, isCompleted: true },
          { setNumber: 2, reps: 100_000_000, weightKg: 60, isCompleted: true },
        ],
      },
    ]);

    const sets = await db
      .select()
      .from(schema.exerciseSets)
      .orderBy(schema.exerciseSets.setNumber);
    expect(sets.map((s) => [s.reps, s.weightKg])).toEqual([
      [8, "60.00"],
      [null, "60.00"],
    ]);
    expect(await storedRecords()).toEqual({
      max_weight: "60.00",
      max_volume: "480.00",
    });
  });

  it("saves a cardio workout with an impossible duration", async () => {
    await record([
      {
        exerciseId: run,
        category: "cardio",
        sortOrder: 0,
        sets: [
          {
            setNumber: 1,
            durationSeconds: 100_000_000,
            distanceMeters: 5000,
            isCompleted: true,
          },
        ],
      },
    ]);
    expect(await storedRecords()).toEqual({ longest_distance: "5000.00" });
  });

  it("stores the largest volume the bounds allow", async () => {
    await record([
      {
        exerciseId: lift,
        category: "strength",
        sortOrder: 0,
        sets: [
          { setNumber: 1, reps: 10_000, weightKg: 9999.99, isCompleted: true },
        ],
      },
    ]);
    expect(await storedRecords()).toMatchObject({ max_volume: "99999900.00" });
  });

  it("skips an oversized record from a set stored before the bounds", async () => {
    const recorded = await record([
      {
        exerciseId: lift,
        category: "strength",
        sortOrder: 0,
        sets: [{ setNumber: 1, reps: 8, weightKg: 60, isCompleted: true }],
      },
    ]);
    await db.delete(schema.personalRecords);
    await db
      .update(schema.exerciseSets)
      .set({ reps: 100_000_000 })
      .where(eq(schema.exerciseSets.setNumber, 1));

    await prs.recordPRsForSession(userId, recorded.id);
    expect(await storedRecords()).toEqual({ max_weight: "60.00" });
  });
});
