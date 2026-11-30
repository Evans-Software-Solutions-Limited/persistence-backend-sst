import { and, desc, eq, gt, lt } from "drizzle-orm";
import { mealprintResultCache, type MealprintCacheKind } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { MEALPRINT_CACHE_TTL_MS } from "../nutrition/mealprint/ai/resultCache";

/** A stored Mealprint result, as handed back to a handler. */
export type MealprintCachedResult = {
  kind: MealprintCacheKind;
  stateHash: string;
  localDate: string;
  request: Record<string, unknown>;
  result: Record<string, unknown>;
  /** ISO time the result was made. */
  createdAt: string;
};

export type StoreMealprintResultInput = {
  kind: MealprintCacheKind;
  inputHash: string;
  stateHash: string;
  localDate: string;
  request: Record<string, unknown>;
  result: Record<string, unknown>;
};

const SELECTION = {
  kind: mealprintResultCache.kind,
  stateHash: mealprintResultCache.stateHash,
  localDate: mealprintResultCache.localDate,
  request: mealprintResultCache.request,
  result: mealprintResultCache.result,
  createdAt: mealprintResultCache.createdAt,
};

type Row = {
  kind: MealprintCacheKind;
  stateHash: string;
  localDate: string;
  request: Record<string, unknown>;
  result: Record<string, unknown>;
  createdAt: Date;
};

const toResult = (row: Row): MealprintCachedResult => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});

/**
 * PER-157 — per-user store of finished Mealprint results (`mealprint_result_cache`).
 *
 * Every method takes the caller's `userId` first and filters on it, so one
 * person can never read another's result even with an identical input hash.
 * A row counts only while it is on the requested day and younger than
 * {@link MEALPRINT_CACHE_TTL_MS}.
 */
export class MealprintResultCacheRepository {
  static readonly key = "MealprintResultCacheRepository";

  /** The stored result for exactly these inputs, if it's still in the window. */
  async findFresh(
    userId: string,
    kind: MealprintCacheKind,
    inputHash: string,
    localDate: string,
    now: Date = new Date(),
  ): Promise<MealprintCachedResult | null> {
    const cutoff = new Date(now.getTime() - MEALPRINT_CACHE_TTL_MS);
    const rows = await getDb()
      .select(SELECTION)
      .from(mealprintResultCache)
      .where(
        and(
          eq(mealprintResultCache.userId, userId),
          eq(mealprintResultCache.kind, kind),
          eq(mealprintResultCache.inputHash, inputHash),
          eq(mealprintResultCache.localDate, localDate),
          gt(mealprintResultCache.createdAt, cutoff),
        ),
      )
      .limit(1);
    const row = rows[0];
    return row ? toResult(row) : null;
  }

  /** The newest result of this kind for the day, if it's still in the window. */
  async findLatest(
    userId: string,
    kind: MealprintCacheKind,
    localDate: string,
    now: Date = new Date(),
  ): Promise<MealprintCachedResult | null> {
    const cutoff = new Date(now.getTime() - MEALPRINT_CACHE_TTL_MS);
    const rows = await getDb()
      .select(SELECTION)
      .from(mealprintResultCache)
      .where(
        and(
          eq(mealprintResultCache.userId, userId),
          eq(mealprintResultCache.kind, kind),
          eq(mealprintResultCache.localDate, localDate),
          gt(mealprintResultCache.createdAt, cutoff),
        ),
      )
      .orderBy(desc(mealprintResultCache.createdAt))
      .limit(1);
    const row = rows[0];
    return row ? toResult(row) : null;
  }

  /**
   * Keep a finished result. A newer result for the same inputs replaces the
   * older one (and restarts its window). The caller's rows of this kind that
   * are past the window are removed in the same go, so the table stays small.
   */
  async store(
    userId: string,
    input: StoreMealprintResultInput,
    now: Date = new Date(),
  ): Promise<void> {
    const db = getDb();
    await db
      .insert(mealprintResultCache)
      .values({
        userId,
        kind: input.kind,
        inputHash: input.inputHash,
        stateHash: input.stateHash,
        localDate: input.localDate,
        request: input.request,
        result: input.result,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: [
          mealprintResultCache.userId,
          mealprintResultCache.kind,
          mealprintResultCache.inputHash,
        ],
        set: {
          stateHash: input.stateHash,
          localDate: input.localDate,
          request: input.request,
          result: input.result,
          createdAt: now,
        },
      });
    const cutoff = new Date(now.getTime() - MEALPRINT_CACHE_TTL_MS);
    await db
      .delete(mealprintResultCache)
      .where(
        and(
          eq(mealprintResultCache.userId, userId),
          eq(mealprintResultCache.kind, input.kind),
          lt(mealprintResultCache.createdAt, cutoff),
        ),
      );
  }
}
