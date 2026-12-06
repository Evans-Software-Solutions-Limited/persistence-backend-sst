import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, isNull, lt, or } from "drizzle-orm";
import {
  clientAiSummaries,
  clientAiSummaryClaims,
  ptClientRelationships,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { WeekOfProgramme } from "../programs/scheduling";
import type { DbOrTx } from "./personalRecordsRepository";
import type { SummaryAreaLine } from "../trainers/services/weeklySummary";

/**
 * The endpoint key the per-coach daily ceiling counts against
 * (design.md § Module g). Shared between the summary read (which
 * records/counts) and the aggregate read (which counts to decide
 * `canManualRefresh`). Kept next to the repo so both import the SAME literal —
 * a drift here would silently split the counter from the ceiling.
 */
export const AI_COACH_SUMMARY_ENDPOINT =
  "/trainers/me/clients/:clientId/ai-summary";

/**
 * Per-COACH daily inference ceiling (design.md § Module g "Per-coach daily
 * backstop", #156 pattern). A cost backstop on top of the per-relationship
 * once-a-day cap (UNIQUE(trainer, client, covers_date)). Counted against
 * ACTUAL inferences only — a call that reached the model writes `ai_usage_log`
 * whether it succeeded or the provider then failed (both incurred cost);
 * cached reads and pre-model rejections (403/402/429) do not.
 *
 * Fail-safe parse (mirrors AI_PHOTO_DAILY_LIMIT in
 * `nutritionAiEstimateHandler.ts`): a mis-set env var (garbage → NaN, "" → 0)
 * must NOT silently disable the guard — anything non-finite / non-positive
 * falls back to the default.
 */
const parsedSummaryLimit = Number(process.env.AI_COACH_SUMMARY_DAILY_LIMIT);
export const AI_COACH_SUMMARY_DAILY_LIMIT =
  Number.isFinite(parsedSummaryLimit) && parsedSummaryLimit > 0
    ? parsedSummaryLimit
    : 40;

export type ClientAiSummaryRow = {
  id: string;
  /** The concluded client-local day the row was generated for. */
  coversDate: string;
  summary: string;
  model: string;
  refreshCount: number;
  generatedAt: string; // ISO
  /** PER-115 summary by area; all null on rows written before it. */
  headline: string | null;
  areas: SummaryAreaLine[] | null;
  ask: string | null;
  weekOfProgramme: WeekOfProgramme | null;
  /** PER-156 evidence hash; null on rows written before it. */
  evidenceKey: string | null;
  /**
   * PER-156: the concluded day a read last checked the evidence and kept this
   * row; null until it has been kept once.
   */
  confirmedCoversDate: string | null;
};

/**
 * What `insertGenerated` did: stored the row, lost the once-a-day conflict,
 * or dropped it because the lease was withdrawn (PER-212).
 */
export type SummaryInsertOutcome = "inserted" | "conflict" | "withdrawn";

/** The columns a generation writes (PER-115 + PER-156). */
export type ClientAiSummaryContent = {
  summary: string;
  model: string;
  headline: string;
  areas: SummaryAreaLine[];
  ask: string;
  weekOfProgramme: WeekOfProgramme | null;
  evidenceKey: string;
};

/**
 * The shared server cache for the coach AI weekly summary (PER-156, on the
 * design.md § Module g table). One row per (trainer, client, concluded
 * client-local day) on which a summary was generated; the LATEST row in the
 * current coaching cycle is the summary every device sees. Reads here never
 * trigger inference. The DB's UNIQUE(trainer, client, covers_date) is the
 * structural once-a-day cap.
 *
 * Constructed directly by the read service / aggregate repo (not
 * DI-decorated), the same rationale as `ClientDetailRepository` — keeps the
 * Elysia root type instantiation under TS's depth ceiling (TS2589).
 */
export class ClientAiSummaryRepository {
  static readonly key = "ClientAiSummaryRepository";

  /**
   * The cached summary for this coach and client: the latest row generated in
   * the CURRENT coaching cycle (since the active relationship last became
   * active). Joining the active relationship means an ended coach never reads
   * a summary, and a re-started relationship never shows the old cycle's.
   */
  async getLatest(
    trainerId: string,
    clientId: string,
  ): Promise<ClientAiSummaryRow | null> {
    const rows = await getDb()
      .select({
        id: clientAiSummaries.id,
        coversDate: clientAiSummaries.coversDate,
        summary: clientAiSummaries.summary,
        model: clientAiSummaries.model,
        refreshCount: clientAiSummaries.refreshCount,
        generatedAt: clientAiSummaries.generatedAt,
        headline: clientAiSummaries.headline,
        areas: clientAiSummaries.areas,
        ask: clientAiSummaries.ask,
        weekOfProgramme: clientAiSummaries.weekOfProgramme,
        evidenceKey: clientAiSummaries.evidenceKey,
        confirmedCoversDate: clientAiSummaries.confirmedCoversDate,
      })
      .from(clientAiSummaries)
      .innerJoin(
        ptClientRelationships,
        and(
          eq(ptClientRelationships.trainerId, clientAiSummaries.trainerId),
          eq(ptClientRelationships.clientId, clientAiSummaries.clientId),
          eq(ptClientRelationships.status, "active"),
        ),
      )
      .where(
        and(
          eq(clientAiSummaries.trainerId, trainerId),
          eq(clientAiSummaries.clientId, clientId),
          or(
            isNull(ptClientRelationships.activatedAt),
            gte(
              clientAiSummaries.generatedAt,
              ptClientRelationships.activatedAt,
            ),
          ),
        ),
      )
      .orderBy(
        desc(clientAiSummaries.coversDate),
        desc(clientAiSummaries.generatedAt),
      )
      .limit(1);
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      coversDate: r.coversDate,
      summary: r.summary,
      model: r.model,
      refreshCount: r.refreshCount,
      generatedAt:
        r.generatedAt instanceof Date
          ? r.generatedAt.toISOString()
          : String(r.generatedAt),
      headline: r.headline ?? null,
      areas: (r.areas as SummaryAreaLine[] | null) ?? null,
      ask: r.ask ?? null,
      weekOfProgramme: r.weekOfProgramme ?? null,
      evidenceKey: r.evidenceKey ?? null,
      confirmedCoversDate: r.confirmedCoversDate ?? null,
    };
  }

  /**
   * Record that a read checked the evidence for `coversDate` and kept this
   * row (PER-156). Scoped to the coach and client as well as the row id, so a
   * stray id can never touch another relationship's summary.
   */
  async confirm(
    trainerId: string,
    clientId: string,
    id: string,
    coversDate: string,
  ): Promise<void> {
    await getDb()
      .update(clientAiSummaries)
      .set({ confirmedCoversDate: coversDate })
      .where(
        and(
          eq(clientAiSummaries.id, id),
          eq(clientAiSummaries.trainerId, trainerId),
          eq(clientAiSummaries.clientId, clientId),
        ),
      );
  }

  /**
   * Write a new generation for `coversDate`. Conflict-tolerant on the
   * once-a-day key: if a row for that day already exists (a legacy row, or a
   * writer whose lease expired), this no-ops and returns `"conflict"`; the
   * caller then serves the cached row.
   *
   * With `claimToken`, the write only happens while this caller still holds
   * the generation lease, checked under a share lock on the lease row
   * (PER-212, Inspector Brad #636). Switching off a summary area deletes the
   * lease in the same transaction that deletes the cached summary, so a
   * generation still in flight returns `"withdrawn"` instead of storing text
   * that may describe the area. The lock orders the two: whichever commits
   * second sees the other's work.
   */
  async insertGenerated(
    input: {
      trainerId: string;
      clientId: string;
      coversDate: string;
    } & ClientAiSummaryContent,
    claimToken?: string,
  ): Promise<SummaryInsertOutcome> {
    const write = async (db: DbOrTx): Promise<SummaryInsertOutcome> => {
      const inserted = await db
        .insert(clientAiSummaries)
        .values({
          trainerId: input.trainerId,
          clientId: input.clientId,
          coversDate: input.coversDate,
          summary: input.summary,
          model: input.model,
          headline: input.headline,
          areas: input.areas,
          ask: input.ask,
          weekOfProgramme: input.weekOfProgramme,
          evidenceKey: input.evidenceKey,
          refreshCount: 0,
        })
        .onConflictDoNothing({
          target: [
            clientAiSummaries.trainerId,
            clientAiSummaries.clientId,
            clientAiSummaries.coversDate,
          ],
        })
        .returning({ id: clientAiSummaries.id });
      return inserted.length > 0 ? "inserted" : "conflict";
    };
    if (claimToken === undefined) return write(getDb());
    return getDb().transaction(async (tx) => {
      const held = await tx
        .select({ token: clientAiSummaryClaims.claimToken })
        .from(clientAiSummaryClaims)
        .where(
          and(
            eq(clientAiSummaryClaims.trainerId, input.trainerId),
            eq(clientAiSummaryClaims.clientId, input.clientId),
            eq(clientAiSummaryClaims.claimToken, claimToken),
          ),
        )
        .for("share");
      return held.length > 0 ? write(tx) : "withdrawn";
    });
  }

  /**
   * Claim the generation lease for (trainer, client). One statement: insert a
   * lease, or take over one that has expired. Returns the claim token when
   * this caller now holds the lease, or null while another request holds it.
   * Postgres serialises the conflicting statements, so exactly one of several
   * concurrent callers gets a token.
   */
  async claim(
    trainerId: string,
    clientId: string,
    leaseMs: number,
    now: Date = new Date(),
  ): Promise<string | null> {
    const token = randomUUID();
    const claimedUntil = new Date(now.getTime() + leaseMs);
    const rows = await getDb()
      .insert(clientAiSummaryClaims)
      .values({ trainerId, clientId, claimToken: token, claimedUntil })
      .onConflictDoUpdate({
        target: [
          clientAiSummaryClaims.trainerId,
          clientAiSummaryClaims.clientId,
        ],
        set: { claimToken: token, claimedUntil },
        setWhere: lt(clientAiSummaryClaims.claimedUntil, now),
      })
      .returning({ claimToken: clientAiSummaryClaims.claimToken });
    return rows[0]?.claimToken === token ? token : null;
  }

  /** Release this caller's lease. A lease taken over by another is untouched. */
  async release(
    trainerId: string,
    clientId: string,
    token: string,
  ): Promise<void> {
    await getDb()
      .delete(clientAiSummaryClaims)
      .where(
        and(
          eq(clientAiSummaryClaims.trainerId, trainerId),
          eq(clientAiSummaryClaims.clientId, clientId),
          eq(clientAiSummaryClaims.claimToken, token),
        ),
      );
  }
}
