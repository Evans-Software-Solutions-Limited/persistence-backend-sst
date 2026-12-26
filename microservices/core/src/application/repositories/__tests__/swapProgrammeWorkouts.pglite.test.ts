import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { asc, eq, is, SQL } from "drizzle-orm";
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
 * PER-214 review: "Rest of the programme" on a real database. Each test runs
 * the real `swapProgrammeWorkouts` (and `swapAssignment` for "This session
 * only") and then reads back which workout every row of the programme ends
 * up on, so a row on a different version is proved untouched, not just a
 * query shape.
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => holder.db,
  createDb: () => holder.db,
}));

import { ProgramAssignmentRepository } from "../programAssignmentRepository";

const dialect = new PgDialect();

/** The table's columns as Drizzle declares them (no NOT NULL, no FKs). */
function ddl(table: PgTable): string {
  const cfg = getTableConfig(table);
  const columns = cfg.columns.map((c) => {
    let type = c.getSQLType();
    if (c.enumValues?.length) type = "text";
    let def = "";
    if (c.default !== undefined && is(c.default, SQL))
      def = ` default ${dialect.sqlToQuery(c.default).sql}`;
    return `"${c.name}" ${type}${c.primary ? " primary key" : ""}${def}`;
  });
  return `create table "${cfg.name}" (${columns.join(",")});`;
}

const COACH = randomUUID();
const CLIENT = randomUUID();
const PA = randomUUID();
const W = randomUUID(); // the programme's workout at this slot
const OTHER_SLOT = randomUUID(); // another slot's workout
const LIB = randomUUID(); // a Library workout the coach swapped one row onto

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;
const repo = new ProgramAssignmentRepository();

/** Row ids in programme order: Next, then the later rows of the same slot. */
let rows: { next: string; later: string[]; otherSlot: string };

async function workout(id = randomUUID()): Promise<string> {
  await pg.query(
    `insert into workouts (id, name, created_by, visibility) values ($1, 'w', $2, 'private')`,
    [id, COACH],
  );
  return id;
}

async function row(workoutId: string, index: number): Promise<string> {
  const id = randomUUID();
  await pg.query(
    `insert into workout_assignments (id, workout_id, client_id, trainer_id, program_assignment_id, occurrence_index, status)
     values ($1, $2, $3, $4, $5, $6, 'assigned')`,
    [id, workoutId, CLIENT, COACH, PA, index],
  );
  return id;
}

/** Each row's workout, by id. */
async function on(): Promise<Record<string, string>> {
  const all = await db
    .select({
      id: schema.workoutAssignments.id,
      workoutId: schema.workoutAssignments.workoutId,
    })
    .from(schema.workoutAssignments)
    .orderBy(asc(schema.workoutAssignments.occurrenceIndex));
  return Object.fromEntries(all.map((r) => [r.id, r.workoutId]));
}

const rest = (to: string) =>
  repo.swapProgrammeWorkouts(COACH, CLIENT, PA, rows.next, to);

beforeAll(async () => {
  pg = await PGlite.create();
  for (const t of [
    schema.workouts,
    schema.programAssignments,
    schema.workoutAssignments,
    schema.programWorkouts,
    schema.clientWorkouts,
  ])
    await pg.exec(ddl(t));
  db = drizzle(pg, { schema });
  holder.db = db;
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec(
    "delete from workout_assignments; delete from program_assignments; delete from workouts;",
  );
  await workout(W);
  await workout(OTHER_SLOT);
  await workout(LIB);
  await pg.query(
    `insert into program_assignments (id, client_id, assigned_by, status) values ($1, $2, $3, 'started')`,
    [PA, CLIENT, COACH],
  );
  // Next and two later turns of the same slot, plus a row of another slot.
  rows = {
    next: await row(W, 22),
    later: [await row(W, 26), await row(W, 30)],
    otherSlot: await row(OTHER_SLOT, 23),
  };
});

describe("swapProgrammeWorkouts on a real database (PER-214)", () => {
  it("plain case: Next and every later row on the original move; other slots don't", async () => {
    const c1 = await workout();
    expect(await rest(c1)).toMatchObject({
      result: "swapped",
      nextKept: false,
      keptDifferent: 0,
    });
    expect(await on()).toEqual({
      [rows.next]: c1,
      [rows.later[0]!]: c1,
      [rows.later[1]!]: c1,
      [rows.otherSlot]: OTHER_SLOT,
    });
    // The true original is kept on each moved row.
    const sf = await db
      .select({ s: schema.workoutAssignments.swappedFromWorkoutId })
      .from(schema.workoutAssignments)
      .where(eq(schema.workoutAssignments.id, rows.later[0]!));
    expect(sf[0]!.s).toBe(W);
  });

  it("a started Next, Rest twice: the first edit's rows (C1) are kept and counted", async () => {
    await pg.query(
      `update workout_assignments set status = 'started' where id = $1`,
      [rows.next],
    );
    const c1 = await workout();
    expect(await rest(c1)).toMatchObject({
      result: "swapped",
      nextKept: true,
      keptDifferent: 0,
    });
    // The second edit is built from Next's version (W), not C1: C1 stays.
    const c2 = await workout();
    expect(await rest(c2)).toEqual({
      result: "nothing_to_swap",
      keptDifferent: 2,
    });
    expect(await on()).toEqual({
      [rows.next]: W,
      [rows.later[0]!]: c1,
      [rows.later[1]!]: c1,
      [rows.otherSlot]: OTHER_SLOT,
    });
  });

  it("Rest, This session only, Rest: the one-off isn't spread over the C1 rows", async () => {
    const c1 = await workout();
    await rest(c1);
    const c2 = await workout();
    expect(
      await repo.swapAssignment(COACH, CLIENT, rows.next, c2),
    ).toMatchObject({ result: "swapped" });
    // Rest again, from Next's version (C2): only Next moves to C3.
    const c3 = await workout();
    expect(await rest(c3)).toMatchObject({
      result: "swapped",
      assignmentIds: [rows.next],
      fromWorkoutId: c2,
      slotWorkoutId: W,
      nextKept: false,
      keptDifferent: 2,
    });
    expect(await on()).toEqual({
      [rows.next]: c3,
      [rows.later[0]!]: c1,
      [rows.later[1]!]: c1,
      [rows.otherSlot]: OTHER_SLOT,
    });
  });

  it("This session only, then Rest (no Rest before): only Next moves; W rows are kept and counted", async () => {
    const c2 = await workout();
    expect(
      await repo.swapAssignment(COACH, CLIENT, rows.next, c2),
    ).toMatchObject({ result: "swapped" });
    // The copy (C3) is built from C2, not from W: the untouched W rows stay.
    const c3 = await workout();
    expect(await rest(c3)).toMatchObject({
      result: "swapped",
      assignmentIds: [rows.next],
      fromWorkoutId: c2,
      slotWorkoutId: W,
      nextKept: false,
      keptDifferent: 2,
    });
    expect(await on()).toEqual({
      [rows.next]: c3,
      [rows.later[0]!]: W,
      [rows.later[1]!]: W,
      [rows.otherSlot]: OTHER_SLOT,
    });
  });

  it("a Library swap on Next, then Rest: only Next moves; W rows are kept and counted", async () => {
    expect(
      await repo.swapAssignment(COACH, CLIENT, rows.next, LIB),
    ).toMatchObject({ result: "swapped" });
    const c1 = await workout();
    expect(await rest(c1)).toMatchObject({
      result: "swapped",
      assignmentIds: [rows.next],
      fromWorkoutId: LIB,
      slotWorkoutId: W,
      nextKept: false,
      keptDifferent: 2,
    });
    expect(await on()).toEqual({
      [rows.next]: c1,
      [rows.later[0]!]: W,
      [rows.later[1]!]: W,
      [rows.otherSlot]: OTHER_SLOT,
    });
  });

  it("a row the coach swapped onto a Library workout is kept and counted", async () => {
    expect(
      await repo.swapAssignment(COACH, CLIENT, rows.later[1]!, LIB),
    ).toMatchObject({ result: "swapped" });
    const c1 = await workout();
    expect(await rest(c1)).toMatchObject({
      result: "swapped",
      keptDifferent: 1,
    });
    expect(await on()).toEqual({
      [rows.next]: c1,
      [rows.later[0]!]: c1,
      [rows.later[1]!]: LIB,
      [rows.otherSlot]: OTHER_SLOT,
    });
  });

  it("Rest twice in a row: the second moves everything on the first copy", async () => {
    const c1 = await workout();
    await rest(c1);
    const c2 = await workout();
    expect(await rest(c2)).toMatchObject({
      result: "swapped",
      fromWorkoutId: c1,
      keptDifferent: 0,
    });
    expect(await on()).toEqual({
      [rows.next]: c2,
      [rows.later[0]!]: c2,
      [rows.later[1]!]: c2,
      [rows.otherSlot]: OTHER_SLOT,
    });
  });

  it("completed rows never move", async () => {
    await pg.query(
      `update workout_assignments set status = 'completed' where id = $1`,
      [rows.later[0]],
    );
    const c1 = await workout();
    await rest(c1);
    expect((await on())[rows.later[0]!]).toBe(W);
  });
});
