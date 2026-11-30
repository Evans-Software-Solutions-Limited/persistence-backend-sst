import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@persistence/db/schema";
import {
  USER_A,
  USER_B,
  migrationSql,
} from "../../nutrition/__tests__/nutritionTestDb";

/**
 * PER-157 — the Mealprint result cache against the REAL migration on PGlite,
 * through the real `MealprintResultCacheRepository`: forward twice, down/up,
 * a hit, a miss on other inputs, an expired entry, user isolation, the
 * newest-wins upsert and the prune.
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => holder.db,
  createDb: () => holder.db,
}));

import { MealprintResultCacheRepository } from "../mealprintResultCacheRepository";
import { MEALPRINT_CACHE_TTL_MS } from "../../nutrition/mealprint/ai/resultCache";

const MIGRATION = "20261130101500_mealprint_result_cache.sql";
const FORWARD = migrationSql("migrations", MIGRATION);
const ROLLBACK = migrationSql("rollbacks", MIGRATION);

const HASH_1 = "a".repeat(64);
const HASH_2 = "b".repeat(64);
const STATE = "c".repeat(64);
const DAY = "2026-11-30";
const T0 = new Date("2026-11-30T09:00:00.000Z");

let pg: PGlite;
const repo = new MealprintResultCacheRepository();

const entry = (over: Partial<Parameters<typeof repo.store>[1]> = {}) => ({
  kind: "meal_suggest" as const,
  inputHash: HASH_1,
  stateHash: STATE,
  localDate: DAY,
  request: { shape: "meal", steer: "warm" },
  result: { suggestions: [{ name: "Soup" }], emptyReason: null },
  ...over,
});

const later = (ms: number) => new Date(T0.getTime() + ms);

async function rowCount(): Promise<number> {
  const res = await pg.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM mealprint_result_cache",
  );
  return res.rows[0]!.n;
}

beforeAll(async () => {
  pg = await PGlite.create();
  holder.db = drizzle(pg, { schema });
});
afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await pg.exec(`
    CREATE TABLE profiles (id uuid PRIMARY KEY, timezone text, full_name text);
    INSERT INTO profiles (id) VALUES ('${USER_A}'), ('${USER_B}');
  `);
  await pg.exec(FORWARD);
});

describe("20261130101500_mealprint_result_cache.sql", () => {
  it("is idempotent: applying it twice is a no-op", async () => {
    await repo.store(USER_A, entry(), T0);
    await pg.exec(FORWARD);
    expect(await rowCount()).toBe(1);
  });

  it("rolls back and re-applies cleanly, touching nothing else", async () => {
    await pg.exec(ROLLBACK);
    const gone = await pg.query(
      "SELECT 1 FROM information_schema.tables WHERE table_name = 'mealprint_result_cache'",
    );
    expect(gone.rows).toHaveLength(0);
    const profiles = await pg.query("SELECT id FROM profiles");
    expect(profiles.rows).toHaveLength(2);
    await pg.exec(ROLLBACK); // also idempotent
    await pg.exec(FORWARD);
    await repo.store(USER_A, entry(), T0);
    expect(await rowCount()).toBe(1);
  });

  it("rejects an unknown kind and a malformed hash", async () => {
    await expect(
      pg.exec(`INSERT INTO mealprint_result_cache (user_id, kind, input_hash, state_hash, local_date, request, result)
        VALUES ('${USER_A}', 'other', '${HASH_1}', '${STATE}', '${DAY}', '{}', '{}')`),
    ).rejects.toThrow();
    await expect(
      pg.exec(`INSERT INTO mealprint_result_cache (user_id, kind, input_hash, state_hash, local_date, request, result)
        VALUES ('${USER_A}', 'meal_suggest', 'short', '${STATE}', '${DAY}', '{}', '{}')`),
    ).rejects.toThrow();
  });

  it("removes a person's results when their profile is deleted", async () => {
    await repo.store(USER_A, entry(), T0);
    await pg.exec(`DELETE FROM profiles WHERE id = '${USER_A}'`);
    expect(await rowCount()).toBe(0);
  });
});

describe("MealprintResultCacheRepository (PGlite)", () => {
  it("cache hit: the same inputs on the same day within 3 hours", async () => {
    await repo.store(USER_A, entry(), T0);
    const hit = await repo.findFresh(
      USER_A,
      "meal_suggest",
      HASH_1,
      DAY,
      later(60_000),
    );
    expect(hit).toEqual({
      kind: "meal_suggest",
      stateHash: STATE,
      localDate: DAY,
      request: { shape: "meal", steer: "warm" },
      result: { suggestions: [{ name: "Soup" }], emptyReason: null },
      createdAt: T0.toISOString(),
    });
  });

  it("cache miss on other inputs, another kind or another day", async () => {
    await repo.store(USER_A, entry(), T0);
    const now = later(60_000);
    expect(
      await repo.findFresh(USER_A, "meal_suggest", HASH_2, DAY, now),
    ).toBeNull();
    expect(
      await repo.findFresh(USER_A, "plan_generate", HASH_1, DAY, now),
    ).toBeNull();
    expect(
      await repo.findFresh(USER_A, "meal_suggest", HASH_1, "2026-12-01", now),
    ).toBeNull();
  });

  it("an expired entry is a miss, and is pruned on the next write", async () => {
    await repo.store(USER_A, entry(), T0);
    const expired = later(MEALPRINT_CACHE_TTL_MS + 1);
    expect(
      await repo.findFresh(USER_A, "meal_suggest", HASH_1, DAY, expired),
    ).toBeNull();
    expect(
      await repo.findLatest(USER_A, "meal_suggest", DAY, expired),
    ).toBeNull();
    // Still within the window just before 3 hours.
    expect(
      await repo.findFresh(
        USER_A,
        "meal_suggest",
        HASH_1,
        DAY,
        later(MEALPRINT_CACHE_TTL_MS - 1000),
      ),
    ).not.toBeNull();

    await repo.store(USER_A, entry({ inputHash: HASH_2 }), expired);
    const left = await pg.query<{ input_hash: string }>(
      "SELECT input_hash FROM mealprint_result_cache",
    );
    expect(left.rows.map((r) => r.input_hash)).toEqual([HASH_2]);
  });

  it("user isolation: identical inputs never cross between people", async () => {
    await repo.store(USER_B, entry(), T0);
    const now = later(60_000);
    expect(
      await repo.findFresh(USER_A, "meal_suggest", HASH_1, DAY, now),
    ).toBeNull();
    expect(await repo.findLatest(USER_A, "meal_suggest", DAY, now)).toBeNull();

    // Each person gets their own row for the same hash.
    await repo.store(USER_A, entry({ result: { mine: true } }), T0);
    expect(await rowCount()).toBe(2);
    expect(
      (await repo.findFresh(USER_A, "meal_suggest", HASH_1, DAY, now))?.result,
    ).toEqual({ mine: true });
    expect(
      (await repo.findFresh(USER_B, "meal_suggest", HASH_1, DAY, now))?.result,
    ).toEqual(entry().result);
  });

  it("the prune only removes the writer's own expired rows", async () => {
    await repo.store(USER_B, entry(), T0);
    await repo.store(
      USER_A,
      entry({ inputHash: HASH_2 }),
      later(MEALPRINT_CACHE_TTL_MS + 1),
    );
    expect(await rowCount()).toBe(2);
  });

  it("a newer result for the same inputs replaces the older one and restarts its window", async () => {
    await repo.store(USER_A, entry(), T0);
    const t1 = later(2 * 60 * 60 * 1000);
    await repo.store(USER_A, entry({ result: { second: true } }), t1);
    expect(await rowCount()).toBe(1);
    const hit = await repo.findFresh(
      USER_A,
      "meal_suggest",
      HASH_1,
      DAY,
      later(MEALPRINT_CACHE_TTL_MS + 60_000),
    );
    expect(hit?.result).toEqual({ second: true });
    expect(hit?.createdAt).toBe(t1.toISOString());
  });

  it("findLatest returns the newest result of the kind for the day", async () => {
    await repo.store(USER_A, entry(), T0);
    await repo.store(
      USER_A,
      entry({ inputHash: HASH_2, request: { shape: "snack" } }),
      later(60_000),
    );
    await repo.store(
      USER_A,
      entry({ kind: "plan_generate", inputHash: HASH_1 }),
      later(120_000),
    );
    const latest = await repo.findLatest(
      USER_A,
      "meal_suggest",
      DAY,
      later(180_000),
    );
    expect(latest?.request).toEqual({ shape: "snack" });
  });

  it("defaults `now` to the current time", async () => {
    await repo.store(USER_A, entry());
    expect(
      await repo.findFresh(USER_A, "meal_suggest", HASH_1, DAY),
    ).not.toBeNull();
    expect(await repo.findLatest(USER_A, "meal_suggest", DAY)).not.toBeNull();
  });
});
