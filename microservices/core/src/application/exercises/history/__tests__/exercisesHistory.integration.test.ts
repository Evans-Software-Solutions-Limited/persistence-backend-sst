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
 * PER-247: one exercise's history through the real HTTP handler on PGlite.
 * Only the JWT is stubbed (bearer token = user id).
 */
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));

import { experiencePolishRoutes } from "../../../experiencePolishRoutes";

const dialect = new PgDialect();
function ddl(table: PgTable) {
  const cfg = getTableConfig(table);
  const cols = cfg.columns.map((c) => {
    const type = c.enumValues?.length ? "text" : c.getSQLType();
    const def =
      c.hasDefault && is(c.default, SQL)
        ? ` default ${dialect.sqlToQuery(c.default).sql}`
        : "";
    return `"${c.name}" ${type}${c.primary ? " primary key" : ""}${def}`;
  });
  return `create table "${cfg.name}" (${cols.join(",")});`;
}

let pg: PGlite;
let db: ReturnType<typeof drizzle>;
const queries: string[] = [];

const ME = randomUUID();
const OTHER = randomUUID();
const BENCH = randomUUID();
const ASSISTED = randomUUID();
const RUN = randomUUID();

const now = Date.now();
/** Noon, `days` ago. */
const ago = (days: number) => {
  const d = new Date(now - days * 86_400_000);
  d.setUTCHours(12, 0, 0, 0);
  return d;
};

type SetInput = Partial<typeof schema.exerciseSets.$inferInsert>;
async function workout(
  userId: string,
  startedAt: Date,
  sets: SetInput[],
  over: { exerciseId?: string; status?: string; name?: string } = {},
) {
  const id = randomUUID();
  await db.insert(schema.workoutSessions).values({
    id,
    userId,
    name: over.name ?? "Push",
    status: over.status ?? "completed",
    startedAt,
    completedAt: new Date(startedAt.getTime() + 3_600_000),
  } as typeof schema.workoutSessions.$inferInsert);
  const sessionExerciseId = randomUUID();
  await db.insert(schema.sessionExercises).values({
    id: sessionExerciseId,
    sessionId: id,
    exerciseId: over.exerciseId ?? BENCH,
    sortOrder: 0,
    isSubstituted: false,
  });
  if (sets.length)
    await db.insert(schema.exerciseSets).values(
      sets.map((s, i) => ({
        sessionExerciseId,
        setNumber: i + 1,
        isCompleted: true,
        ...s,
      })),
    );
  return id;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
async function get(path: string, actor: string | null = ME) {
  const res = await experiencePolishRoutes.handle(
    new Request(`http://localhost/exercises/${path}`, {
      headers: actor ? { authorization: `Bearer ${actor}` } : {},
    }),
  );
  const text = await res.text();
  let json: Json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // A plain-text error.
  }
  return { status: res.status, data: json?.data as Json, json };
}
const ids = (r: { data: Json }) => r.data.workouts.map((w: Json) => w.id);

beforeAll(async () => {
  pg = await PGlite.create();
  for (const table of [
    schema.profiles,
    schema.exercises,
    schema.workoutSessions,
    schema.sessionExercises,
    schema.exerciseSets,
  ])
    await pg.exec(ddl(table));
  db = drizzle(pg, {
    logger: { logQuery: (query) => queries.push(query) },
  });
  holder.db = db;
  await pg.exec(
    `insert into profiles (id, timezone) values ('${ME}', 'Pacific/Auckland'), ('${OTHER}', 'Europe/London');
     insert into exercises (id, name) values ('${BENCH}', 'Bench press'), ('${ASSISTED}', 'Assisted pull-up'), ('${RUN}', 'Run');`,
  );
});
beforeEach(() =>
  pg.exec(
    "delete from exercise_sets; delete from session_exercises; delete from workout_sessions;",
  ),
);
afterAll(() => pg.close());

describe("GET /exercises/:id/history", () => {
  it("needs a signed-in user, a real id, a known cursor and a sane limit", async () => {
    expect((await get(`${BENCH}/history`, null)).status).toBe(401);
    expect((await get("nope/history")).status).toBe(422);
    expect((await get(`${BENCH}/history?limit=0`)).status).toBe(422);
    expect((await get(`${BENCH}/history?limit=51`)).status).toBe(422);
    for (const cursor of ["x", `2026-13-45T99:00:00.000Z_${BENCH}`]) {
      const bad = await get(`${BENCH}/history?cursor=${cursor}`);
      expect([bad.status, bad.json.code]).toEqual([400, "invalid_query"]);
    }
  });

  it("is empty for an exercise never done", async () => {
    const { status, data } = await get(`${BENCH}/history`);
    expect(status).toBe(200);
    expect(data).toEqual({
      overview: {
        workouts: 0,
        longestDistanceMeters: null,
        longestDurationSeconds: null,
        performance: null,
        points: [],
      },
      workouts: [],
      nextCursor: null,
    });
  });

  it("gives each workout newest first, its sets in order, on the owner's own day", async () => {
    const older = await workout(ME, ago(9), [{ reps: 12, weightKg: "60" }]);
    // 12:00 UTC is already tomorrow in Auckland (UTC+12 or +13).
    const at = ago(2);
    const newer = await workout(
      ME,
      at,
      [
        { setNumber: 2, reps: 5, weightKg: "100" },
        { setNumber: 1, reps: 1, weightKg: "110" },
      ],
      { name: "Heavy day" },
    );
    const { data } = await get(`${BENCH}/history`);
    expect(ids({ data })).toEqual([newer, older]);
    expect(data.workouts[0]).toMatchObject({
      name: "Heavy day",
      startedAt: at.toISOString(),
      day: new Date(at.getTime() + 86_400_000).toISOString().slice(0, 10),
    });
    expect(
      data.workouts[0].sets.map((s: Json) => [
        s.weightKg,
        s.reps,
        s.estimatedOneRepMaxKg,
        s.volumeKg,
      ]),
    ).toEqual([
      [110, 1, 110, 110],
      [100, 5, 100 * (1 + 5 / 30), 500],
    ]);
    // Over 10 reps there is no estimate, as in performance-summary.
    expect(data.workouts[1].sets[0].estimatedOneRepMaxKg).toBeNull();
    expect(data.workouts[1].sets[0].volumeKg).toBe(720);
  });

  it("never shows one user another's workouts, sets or figures", async () => {
    const mine = await workout(ME, ago(3), [{ reps: 5, weightKg: "50" }]);
    const theirs = await workout(OTHER, ago(1), [{ reps: 3, weightKg: "200" }]);
    const a = await get(`${BENCH}/history`, ME);
    const b = await get(`${BENCH}/history`, OTHER);
    expect(ids(a)).toEqual([mine]);
    expect(ids(b)).toEqual([theirs]);
    expect(a.data.overview).toMatchObject({
      workouts: 1,
      performance: { heaviestSet: { weightKg: 50 } },
    });
    expect(a.data.overview.points.map((p: Json) => p.weightKg)).toEqual([50]);
    expect(b.data.overview.points.map((p: Json) => p.weightKg)).toEqual([200]);
    expect(JSON.stringify(a.data)).not.toContain("200");
    // Someone else's cursor reaches only your own workouts.
    const cursor = `${ago(0).toISOString()}_${theirs}`;
    expect(ids(await get(`${BENCH}/history?cursor=${cursor}`, ME))).toEqual([
      mine,
    ]);
  });

  it("leaves out unfinished workouts, undone sets, empty sets and other exercises", async () => {
    await workout(ME, ago(1), [{ reps: 5, weightKg: "50" }], {
      status: "in_progress",
    });
    await workout(ME, ago(2), [{ reps: 5, weightKg: "50" }], {
      status: "cancelled",
    });
    await workout(ME, ago(3), [
      { reps: 5, weightKg: "50", isCompleted: false },
    ]);
    await workout(ME, ago(4), [{ weightKg: "50" }]);
    await workout(ME, ago(5), []);
    await workout(ME, ago(6), [{ reps: 5, weightKg: "50" }], {
      exerciseId: RUN,
    });
    const kept = await workout(ME, ago(7), [
      { reps: 8, weightKg: "40" },
      { reps: 8, weightKg: "90", isCompleted: false },
    ]);
    const { data } = await get(`${BENCH}/history`);
    expect(ids({ data })).toEqual([kept]);
    expect(data.workouts[0].sets).toHaveLength(1);
    expect(data.overview.workouts).toBe(1);
    expect(data.overview.points).toHaveLength(1);
    expect(data.overview.points[0].weightKg).toBe(40);
  });

  it("pages without missing or repeating a workout, even two at one instant", async () => {
    const same = ago(5);
    const all = [
      await workout(ME, ago(1), [{ reps: 5, weightKg: "50" }]),
      ...[
        await workout(ME, same, [{ reps: 5, weightKg: "50" }]),
        await workout(ME, same, [{ reps: 5, weightKg: "50" }]),
        await workout(ME, same, [{ reps: 5, weightKg: "50" }]),
      ]
        .sort()
        .reverse(),
      await workout(ME, ago(9), [{ reps: 5, weightKg: "50" }]),
    ];
    // Stored to the microsecond; a cursor only holds milliseconds.
    await pg.exec(
      "update workout_sessions set started_at = started_at + interval '7 microseconds'",
    );
    const seen: string[] = [];
    let path = `${BENCH}/history?limit=2`;
    for (let page = 0; page < 3; page++) {
      const { data } = await get(path);
      seen.push(...ids({ data }));
      // Only the first page needs what stands above the list.
      expect(data.overview === null).toBe(page > 0);
      if (page === 2) expect(data.nextCursor).toBeNull();
      path = `${BENCH}/history?limit=2&cursor=${data.nextCursor}`;
    }
    expect(seen).toEqual(all);
  });

  it("asks the database the same number of times for one workout or many", async () => {
    await workout(ME, ago(1), [{ reps: 5, weightKg: "50" }]);
    queries.length = 0;
    await get(`${BENCH}/history`);
    const one = queries.length;
    for (let i = 2; i < 15; i++)
      await workout(ME, ago(i), [{ reps: 5, weightKg: "50" }]);
    queries.length = 0;
    await get(`${BENCH}/history`);
    expect(queries).toHaveLength(one);
    expect(one).toBeLessThanOrEqual(6);
  });

  it("agrees with performance-summary on what counts", async () => {
    await workout(ME, ago(1), [
      { reps: 6, weightKg: "120" },
      { reps: 15, weightKg: "130" },
      { reps: 10, weightKg: "0" },
    ]);
    const { data } = await get(`${BENCH}/history`);
    const summary = (await get(`${BENCH}/performance-summary`)).data;
    expect(data.overview.performance).toEqual(summary);
    expect(data.overview.points[0]).toMatchObject({
      weightKg: summary.heaviestSet.weightKg,
      estimatedOneRepMaxKg: summary.estimatedOneRepMax.estimateKg,
      volumeKg: summary.lifetimeVolumeKg,
      reps: 15,
    });
  });

  it("counts an assisted movement's reps, never its help as weight lifted", async () => {
    await workout(ME, ago(1), [{ reps: 8, weightKg: "30" }], {
      exerciseId: ASSISTED,
    });
    const { data } = await get(`${ASSISTED}/history`);
    expect(data.workouts[0].sets[0]).toMatchObject({
      weightKg: 30,
      reps: 8,
      estimatedOneRepMaxKg: null,
      volumeKg: null,
    });
    expect(data.overview.performance).toBeNull();
    expect(data.overview.points[0]).toMatchObject({
      weightKg: null,
      volumeKg: null,
      estimatedOneRepMaxKg: null,
      reps: 8,
    });
  });

  it("gives cardio its distance and time", async () => {
    await workout(
      ME,
      ago(1),
      [
        { distanceMeters: "5000", durationSeconds: 1500 },
        { distanceMeters: "1000", durationSeconds: 240 },
      ],
      { exerciseId: RUN },
    );
    const { data } = await get(`${RUN}/history`);
    expect(data.overview).toMatchObject({
      longestDistanceMeters: 5000,
      longestDurationSeconds: 1500,
      performance: null,
    });
    expect(data.overview.points[0]).toMatchObject({
      bestDistanceMeters: 5000,
      distanceMeters: 6000,
      durationSeconds: 1740,
      weightKg: null,
      reps: null,
    });
    expect(data.workouts[0].sets[1]).toMatchObject({
      distanceMeters: 1000,
      durationSeconds: 240,
    });
  });

  it("charts 12 months, while the facts and the list go all the way back", async () => {
    await workout(ME, ago(500), [{ reps: 1, weightKg: "150" }]);
    await workout(ME, ago(100), [{ reps: 1, weightKg: "100" }]);
    const { data } = await get(`${BENCH}/history`);
    expect(data.workouts).toHaveLength(2);
    expect(data.overview.workouts).toBe(2);
    expect(data.overview.performance.heaviestSet.weightKg).toBe(150);
    expect(data.overview.points.map((p: Json) => p.weightKg)).toEqual([100]);
  });
});
