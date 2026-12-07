import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { is, SQL } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@persistence/db/schema";

/**
 * PER-191 (C3.1b "6 exercises · ~50 min"): the coach's programme detail
 * counts each workout's exercises on a real database.
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => holder.db,
  createDb: () => holder.db,
}));

import { ProgramRepository } from "../programRepository";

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
const PROGRAM = randomUUID();
const UPPER = randomUUID();
const EMPTY = randomUUID();
const OTHER = randomUUID();

let pg: PGlite;

beforeAll(async () => {
  pg = await PGlite.create();
  for (const t of [
    schema.profiles,
    schema.workouts,
    schema.workoutExercises,
    schema.workoutPrograms,
    schema.programWorkouts,
    schema.programAssignments,
  ])
    await pg.exec(ddl(t));
  holder.db = drizzle(pg, { schema });
  await pg.query(
    `insert into workout_programs (id, name, created_by, days_per_week, duration_weeks) values ($1, 'Lean bulk', $2, 4, 12)`,
    [PROGRAM, COACH],
  );
  for (const [id, name] of [
    [UPPER, "Upper A"],
    [EMPTY, "Empty"],
    [OTHER, "Not in the programme"],
  ])
    await pg.query(
      `insert into workouts (id, name, created_by, visibility) values ($1, $2, $3, 'private')`,
      [id, name, COACH],
    );
  for (const [workoutId, n] of [
    [UPPER, 6],
    [OTHER, 3],
  ] as const)
    for (let i = 0; i < n; i++)
      await pg.query(
        `insert into workout_exercises (id, workout_id, exercise_id, sort_order) values ($1, $2, $3, $4)`,
        [randomUUID(), workoutId, randomUUID(), i],
      );
  await pg.query(
    `insert into program_workouts (id, program_id, workout_id, position) values ($1, $2, $3, 0), ($4, $2, $5, 1)`,
    [randomUUID(), PROGRAM, UPPER, randomUUID(), EMPTY],
  );
});

afterAll(async () => {
  await pg.close();
});

describe("ProgramRepository.get exerciseCount (PER-191)", () => {
  it("counts each programme workout's own exercises, 0 for none", async () => {
    const detail = await new ProgramRepository().get(
      COACH,
      PROGRAM,
      "2026-12-06",
    );
    expect(detail!.workouts.map((w) => [w.name, w.exerciseCount])).toEqual([
      ["Upper A", 6],
      ["Empty", 0],
    ]);
  });
});
