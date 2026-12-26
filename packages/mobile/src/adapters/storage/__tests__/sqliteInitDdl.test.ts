/**
 * Runs the SQLite adapter's real `initialize()` and `clearAll()` against a
 * real SQLite engine (Node's built-in `node:sqlite`), behind a thin stand-in
 * for the expo-sqlite calls the adapter makes.
 *
 * Why: `sqlite.adapter.ts` is excluded from coverage and every other suite
 * uses the in-memory adapter, so a broken statement in the init DDL (PER-144:
 * a hand merge dropped the `);` closing one CREATE TABLE) passed CI and would
 * have thrown `near "CREATE": syntax error` on every launch. This suite parses
 * and executes every init statement, then the DELETE list in `clearAll()`.
 */
import { SQLiteStorageAdapter } from "../sqlite.adapter";
import { agreedOn } from "@/ui/containers/__tests__/translationConsentKit";
import { makePractice } from "@/domain/services/__tests__/coachPractice.fixture";

// Hoisted above the import by babel-jest.
jest.mock("expo-sqlite", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require("node:sqlite");
  const toParams = (params: unknown[]): unknown[] =>
    params.length === 1 && Array.isArray(params[0])
      ? (params[0] as unknown[])
      : params;
  return {
    openDatabaseSync: () => {
      const raw = new DatabaseSync(":memory:");
      let depth = 0;
      return {
        execSync: (sql: string) => raw.exec(sql),
        getFirstSync: (sql: string, ...params: unknown[]) =>
          raw.prepare(sql).get(...toParams(params)) ?? null,
        getAllSync: (sql: string, ...params: unknown[]) =>
          raw.prepare(sql).all(...toParams(params)),
        runSync: (sql: string, ...params: unknown[]) => {
          const result = raw.prepare(sql).run(...toParams(params));
          return {
            changes: Number(result.changes),
            lastInsertRowId: Number(result.lastInsertRowid),
          };
        },
        withTransactionSync: (fn: () => void) => {
          const savepoint = `sp_${depth++}`;
          raw.exec(`SAVEPOINT ${savepoint}`);
          try {
            fn();
            raw.exec(`RELEASE ${savepoint}`);
          } catch (err) {
            raw.exec(`ROLLBACK TO ${savepoint}`);
            raw.exec(`RELEASE ${savepoint}`);
            throw err;
          } finally {
            depth--;
          }
        },
        tableNames: () =>
          (
            raw
              .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
              .all() as { name: string }[]
          ).map((row) => row.name),
      };
    },
    addDatabaseChangeListener: () => ({ remove: () => {} }),
  };
});

type TestDb = { tableNames: () => string[] };

function openedDb(adapter: SQLiteStorageAdapter): TestDb {
  return (adapter as unknown as { getDb: () => TestDb }).getDb();
}

describe("SQLite init DDL", () => {
  it("creates every table on a fresh install without a syntax error", async () => {
    const adapter = new SQLiteStorageAdapter();
    await expect(adapter.initialize("fingerprint-a")).resolves.toBeUndefined();
    const tables = openedDb(adapter).tableNames();
    // The tables declared just before and after the PER-144 merge seam.
    for (const table of [
      "cached_coach_client_training",
      "cached_coach_calendar",
      "cached_my_coach_sessions",
      "sync_queue",
      "meta",
    ]) {
      expect({ table, present: tables.includes(table) }).toEqual({
        table,
        present: true,
      });
    }
  });

  it("re-runs on an existing install (every statement is idempotent)", async () => {
    const adapter = new SQLiteStorageAdapter();
    await adapter.initialize("fingerprint-a");
    await expect(adapter.initialize("fingerprint-a")).resolves.toBeUndefined();
    expect(adapter.backendChanged()).toBe(false);
  });

  it("clears every table clearAll names, so each one exists", async () => {
    const adapter = new SQLiteStorageAdapter();
    await adapter.initialize("fingerprint-a");
    expect(() => adapter.clearAll()).not.toThrow();
  });

  it("keeps where translation stands per account until sign-out (PER-246)", async () => {
    const adapter = new SQLiteStorageAdapter();
    await adapter.initialize("fingerprint-a");
    expect(adapter.getCachedTranslationConsents("user-1")).toBeNull();
    adapter.cacheTranslationConsents("user-1", [agreedOn()]);
    expect(adapter.getCachedTranslationConsents("user-1")).toEqual([
      agreedOn(),
    ]);
    expect(adapter.getCachedTranslationConsents("user-2")).toBeNull();
    adapter.clearAll();
    expect(adapter.getCachedTranslationConsents("user-1")).toBeNull();
  });

  it("keeps the coach's practice read per coach until sign-out (PER-216)", async () => {
    const adapter = new SQLiteStorageAdapter();
    await adapter.initialize("fingerprint-a");
    expect(adapter.getCachedCoachPractice("coach-1")).toBeNull();
    const practice = makePractice();
    adapter.cacheCoachPractice("coach-1", practice);
    expect(adapter.getCachedCoachPractice("coach-1")).toEqual(practice);
    expect(adapter.getCachedCoachPractice("coach-2")).toBeNull();
    adapter.clearAll();
    expect(adapter.getCachedCoachPractice("coach-1")).toBeNull();
  });
});
