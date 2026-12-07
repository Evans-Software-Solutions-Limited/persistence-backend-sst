import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

/**
 * PER-191: the two open-tracking migrations on a real database. Each table
 * starts as it was before; the migration runs twice (idempotent), the
 * resource backfill sets opened rows to 1, and each rollback drops its
 * column (also idempotent).
 */

const RESOURCES = "20261206120000_coach_resource_open_count.sql";
const PLANS = "20261206120100_meal_plan_assignment_opened_at.sql";
const read = (dir: string, file: string) =>
  readFile(
    new URL(`../../../../../../../supabase/${dir}/${file}`, import.meta.url),
    "utf8",
  );

async function before(): Promise<PGlite> {
  const pg = new PGlite();
  await pg.exec(`
    create table coach_resource_assignments (id text primary key, opened_at timestamptz);
    create table nutrition_plan_assignments (id text primary key, status text);
    insert into coach_resource_assignments values ('opened', now()), ('never', null);
    insert into nutrition_plan_assignments values ('sent', 'sent');
  `);
  return pg;
}

async function columns(pg: PGlite, table: string): Promise<string[]> {
  const r = await pg.query<{ column_name: string }>(
    `select column_name from information_schema.columns where table_name = $1 order by column_name`,
    [table],
  );
  return r.rows.map((c) => c.column_name);
}

describe(`migration ${RESOURCES}`, () => {
  it("adds open_count, opened rows start at 1, and a re-run keeps counts that moved on", async () => {
    const pg = await before();
    const sql = await read("migrations", RESOURCES);
    await pg.exec(sql);
    const first = await pg.query<{ id: string; open_count: number }>(
      `select id, open_count from coach_resource_assignments order by id`,
    );
    expect(first.rows).toEqual([
      { id: "never", open_count: 0 },
      { id: "opened", open_count: 1 },
    ]);
    await pg.exec(
      `update coach_resource_assignments set open_count = 3 where id = 'opened'`,
    );
    await pg.exec(sql);
    const again = await pg.query<{ open_count: number }>(
      `select open_count from coach_resource_assignments where id = 'opened'`,
    );
    expect(again.rows[0]!.open_count).toBe(3);
    expect(await columns(pg, "coach_resource_assignments")).toEqual([
      "id",
      "last_open_key",
      "open_count",
      "opened_at",
    ]);
    await pg.close();
  });

  it("rolls back to the earlier columns, idempotently", async () => {
    const pg = await before();
    await pg.exec(await read("migrations", RESOURCES));
    const rollback = await read("rollbacks", RESOURCES);
    await pg.exec(rollback);
    await pg.exec(rollback);
    expect(await columns(pg, "coach_resource_assignments")).toEqual([
      "id",
      "opened_at",
    ]);
    await pg.close();
  });
});

describe(`migration ${PLANS}`, () => {
  it("adds opened_at (null for every send so far), idempotently, and rolls back", async () => {
    const pg = await before();
    const sql = await read("migrations", PLANS);
    await pg.exec(sql);
    await pg.exec(sql);
    const rows = await pg.query<{ opened_at: string | null }>(
      `select opened_at from nutrition_plan_assignments`,
    );
    expect(rows.rows).toEqual([{ opened_at: null }]);
    const rollback = await read("rollbacks", PLANS);
    await pg.exec(rollback);
    await pg.exec(rollback);
    expect(await columns(pg, "nutrition_plan_assignments")).toEqual([
      "id",
      "status",
    ]);
    await pg.close();
  });
});
