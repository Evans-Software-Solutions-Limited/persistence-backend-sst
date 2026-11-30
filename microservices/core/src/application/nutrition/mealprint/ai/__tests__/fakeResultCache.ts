import { vi } from "vitest";
import type { MealprintCacheKind } from "@persistence/db";
import { MEALPRINT_CACHE_TTL_MS } from "../resultCache";

/**
 * PER-157 — an in-memory stand-in for `MealprintResultCacheRepository` with
 * the same rules (per user, per kind, per input hash, same day, 3-hour
 * window), so handler suites can prove hit / miss / expiry end to end. The
 * real SQL is proven against PGlite in `mealprintResultCache.integration.test.ts`.
 */
type Row = {
  userId: string;
  kind: MealprintCacheKind;
  inputHash: string;
  stateHash: string;
  localDate: string;
  request: Record<string, unknown>;
  result: Record<string, unknown>;
  createdAt: Date;
};

const clock = { now: () => new Date() };
const rows: Row[] = [];

const fresh = (row: Row) =>
  row.createdAt.getTime() > clock.now().getTime() - MEALPRINT_CACHE_TTL_MS;
const out = (row: Row) => ({
  kind: row.kind,
  stateHash: row.stateHash,
  localDate: row.localDate,
  request: row.request,
  result: row.result,
  createdAt: row.createdAt.toISOString(),
});

export const fakeResultCache = {
  rows,
  /** Move the fake's clock: `advance(ms)` makes stored rows that much older. */
  advance(ms: number) {
    const base = clock.now();
    clock.now = () => new Date(base.getTime() + ms);
  },
  reset() {
    rows.length = 0;
    clock.now = () => new Date();
    fakeResultCache.findFresh.mockClear();
    fakeResultCache.findLatest.mockClear();
    fakeResultCache.store.mockClear();
  },
  findFresh: vi.fn(
    async (
      userId: string,
      kind: MealprintCacheKind,
      inputHash: string,
      localDate: string,
    ) => {
      const row = rows.find(
        (r) =>
          r.userId === userId &&
          r.kind === kind &&
          r.inputHash === inputHash &&
          r.localDate === localDate &&
          fresh(r),
      );
      return row ? out(row) : null;
    },
  ),
  findLatest: vi.fn(
    async (userId: string, kind: MealprintCacheKind, localDate: string) => {
      const row = rows
        .filter(
          (r) =>
            r.userId === userId &&
            r.kind === kind &&
            r.localDate === localDate &&
            fresh(r),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      return row ? out(row) : null;
    },
  ),
  store: vi.fn(
    async (userId: string, input: Omit<Row, "userId" | "createdAt">) => {
      const at = rows.findIndex(
        (r) =>
          r.userId === userId &&
          r.kind === input.kind &&
          r.inputHash === input.inputHash,
      );
      const row = { ...input, userId, createdAt: clock.now() };
      if (at >= 0) rows[at] = row;
      else rows.push(row);
    },
  ),
};
