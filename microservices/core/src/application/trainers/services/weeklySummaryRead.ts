import {
  answerLanguageFor,
  type AnswerLanguage,
} from "../../ai/answerLanguage";
import { AiUsageMeter } from "../../ai/provider/aiUsageMeter";
import { eq } from "drizzle-orm";
import { profiles } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { AI_BUDGET_EXHAUSTED_BODY, hasAiBudget } from "../../ai/aiBudget";
import {
  addDays,
  localDateIn,
  safeTimeZone,
  type LocalDate,
} from "../../adherence/computeAdherence";
import {
  assertEntitlement,
  EntitlementError,
} from "../../entitlement/assertEntitlement";
import type { WeekOfProgramme } from "../../programs/scheduling";
import { auditClientDataRead } from "../../relationships/auditClientDataRead";
import { resolveCoachScope } from "../../relationships/resolveCoachScope";
import {
  lockRelationshipShared,
  sharingForRelationship,
} from "../../relationships/sharingAreas";
import { AiUsageLogRepository } from "../../repositories/aiUsageLogRepository";
import {
  AI_COACH_SUMMARY_DAILY_LIMIT,
  AI_COACH_SUMMARY_ENDPOINT,
  ClientAiSummaryRepository,
  type ClientAiSummaryRow,
} from "../../repositories/clientAiSummaryRepository";
import type { AiSummaryModule } from "../../repositories/clientDetail";
import {
  ClientSummaryUnavailableError,
  generateClientSummary,
  resolveSummaryModelId,
} from "./clientSummaryAi";
import {
  availableAreas,
  firstSummaryOn,
  isFirstWeek,
  legacySummaryText,
  type SummaryAreaLine,
  type SummaryArea,
  type WeeklySummaryEvidence,
} from "./weeklySummary";
import {
  cachedStep,
  evidenceKey,
  generatedToday,
  regenerateCouldRun,
} from "./weeklySummaryCache";
import { loadWeeklySummaryEvidence } from "./weeklySummaryEvidenceRepository";

/**
 * The AI weekly summary route's `data` (design B D3/D4, PER-156). Additive
 * over the 1.2.0 `AiSummaryModule`: `summary` is filled whenever a summary
 * exists, so old bundles keep showing a paragraph, and is null in the first
 * week, while generating and with no evidence, which they render as their
 * empty state.
 */
export interface WeeklySummaryModule extends AiSummaryModule {
  /**
   * 'firstWeek' — too early, see `firstSummaryOn`. 'generating' — another
   * request is making the first summary right now; read again shortly.
   */
  state: "ready" | "firstWeek" | "generating";
  /** Client-local date of the first summary; only in the first week. */
  firstSummaryOn?: string;
  /** null on rows cached before PER-115 and when there's no summary. */
  headline: string | null;
  areas: SummaryAreaLine[];
  ask: string | null;
  weekOfProgramme: WeekOfProgramme | null;
  /**
   * PER-156: true when this is the cached summary and a newer one is being
   * made from new evidence. Reading again later returns the new one.
   */
  refreshing: boolean;
}

export type SummaryReadResult =
  | { status: 200; body: { data: WeeklySummaryModule } }
  | { status: number; body: unknown };

/** How long the read waits, and how long a generation lease lasts. */
export interface SummaryReadTiming {
  /** Generation lease. Longer than a whole generation (2 × 12s attempts). */
  leaseMs: number;
  /** With a cached summary to fall back on, wait this long for a new one. */
  inlineWaitMs: number;
  /** No cached summary and another request is generating: wait this long. */
  peerWaitMs: number;
  /** Poll interval while waiting for another request's summary. */
  pollMs: number;
}

/** Fits the 29s coreAPI Lambda and the 30s API Gateway ceiling. */
export const SUMMARY_READ_TIMING: SummaryReadTiming = {
  leaseMs: 60_000,
  inlineWaitMs: 8_000,
  peerWaitMs: 15_000,
  pollMs: 500,
};

function ok(data: WeeklySummaryModule): SummaryReadResult {
  return { status: 200, body: { data } };
}

function readyModule(
  row: ClientAiSummaryRow,
  canManualRefresh: boolean,
  refreshing = false,
): WeeklySummaryModule {
  return {
    state: "ready",
    summary: row.summary,
    coversDate: row.coversDate,
    generatedAt: row.generatedAt,
    canManualRefresh,
    headline: row.headline,
    areas: row.areas ?? [],
    ask: row.ask,
    weekOfProgramme: row.weekOfProgramme,
    refreshing,
  };
}

function emptyModule(
  state: WeeklySummaryModule["state"],
  coversDate: LocalDate,
  weekOfProgramme: WeekOfProgramme | null,
): WeeklySummaryModule {
  return {
    state,
    summary: null,
    coversDate,
    generatedAt: null,
    canManualRefresh: false,
    headline: null,
    areas: [],
    ask: null,
    weekOfProgramme,
    refreshing: false,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Read the coach's AI weekly summary for one client, generating it when one
 * is due (PER-156, Brad 29 Nov: "its about the ease of which to show the
 * user"). Shared by `GET` and the 1.2.0 `POST …/ai-summary`.
 *
 * Gate order: role + active relationship (403) → coach `ai_access` (402) →
 * first week (no AI call, no data read) → read-audit → the shared cache.
 *
 * The cache (see `weeklySummaryCache.ts` for the rule): one summary per
 * coach–client relationship, so every device sees the same one. When the rule
 * says a new one is due, the cost gates run (per-coach daily ceiling, AI
 * budget), then a lease is claimed so that only one request calls the AI
 * (the holder reads the cache again first, in case a peer just stored one):
 *
 *  - no cached summary: generate inline and wait for it. Concurrent readers
 *    without the lease wait for the holder's row, then answer 'generating'.
 *  - a cached summary: wait up to `inlineWaitMs` for the new one, otherwise
 *    serve the cached one with `refreshing: true`. Readers without the lease
 *    serve the cached one with `refreshing: true` straight away. An AI
 *    failure, a spent budget or the daily ceiling also serve the cached one.
 *
 * Lambda can't be relied on to finish work after the response, so there is no
 * background refresh: a generation that outlives `inlineWaitMs` finishes only
 * if the container stays warm; otherwise its lease expires and a later read
 * tries again (that day's generation is not spent until a row is written).
 *
 * No evidence means no AI call and no summary (PER-115). Never photos, notes
 * or food rows (design B D4).
 */
export async function readWeeklySummary(input: {
  trainerId: string;
  clientId: string;
  manual: boolean;
  now?: Date;
  timing?: SummaryReadTiming;
}): Promise<SummaryReadResult> {
  const { trainerId, clientId, manual } = input;
  const now = input.now ?? new Date();
  const timing = input.timing ?? SUMMARY_READ_TIMING;

  // Role + active relationship (role FIRST), and this coach's own
  // relationship + settings (several coaches).
  const gate = await resolveCoachScope(trainerId, clientId);
  if (!gate.allowed) return { status: gate.status, body: gate.body };
  const scope = gate.scope;

  // The COACH's ai_access (trainer tiers carry it, M9.5) → 402 via the
  // core error handler.
  const entitlement = await assertEntitlement(trainerId, "ai_access");
  if (!entitlement.allowed) {
    throw new EntitlementError(entitlement, "ai_access");
  }

  // coversDate = the CONCLUDED (previous) client-local day.
  const tz = await resolveClientTz(clientId);
  const today = localDateIn(now, tz);
  const coversDate = addDays(today, -1);

  // First week (Brad, 29 Nov): no summary until 7 days after the client
  // started with this coach. No AI call, no quota, no data read.
  const due = firstSummaryOn(
    scope.activatedAt ? localDateIn(new Date(scope.activatedAt), tz) : null,
  );
  if (isFirstWeek(today, due)) {
    return ok({
      ...emptyModule("firstWeek", coversDate, null),
      firstSummaryOn: due!,
    });
  }

  // Coach read-audit (specs/27): every path from here returns a summary of the
  // client's data or reads their evidence.
  await auditClientDataRead({
    trainerId,
    clientId,
    dataCategory: "ai_summary",
    route: AI_COACH_SUMMARY_ENDPOINT,
  }).catch(() => {});

  const summaries = new ClientAiSummaryRepository();
  const usage = new AiUsageLogRepository();
  const usedToday = () =>
    usage.countForUserToday(trainerId, AI_COACH_SUMMARY_ENDPOINT);

  /** The cached summary, offering the 1.2.0 Regenerate button if it could run. */
  const serve = async (row: ClientAiSummaryRow): Promise<SummaryReadResult> => {
    // Offered only if a tap could reach the AI: not past the per-coach
    // ceiling or the #525 budget (both would just serve this row again).
    const canManualRefresh =
      regenerateCouldRun(row, coversDate) &&
      (await usedToday()) < AI_COACH_SUMMARY_DAILY_LIMIT &&
      (await hasAiBudget(trainerId, AI_COACH_SUMMARY_ENDPOINT));
    return ok(readyModule(row, canManualRefresh));
  };

  /**
   * The read answers with the cached summary after deciding not to replace
   * it now. Record that, so the client-detail aggregate shows it for the rest
   * of today: 1.2.0 phones ignore the POST response, re-read the aggregate and
   * POST again whenever it shows none.
   */
  const confirmShown = async (
    row: ClientAiSummaryRow,
  ): Promise<ClientAiSummaryRow> => {
    await summaries
      .confirm(trainerId, clientId, row.id, coversDate)
      .catch(() => undefined);
    return { ...row, confirmedCoversDate: coversDate };
  };

  /**
   * Today's evidence check kept the cached summary. Regenerate stays offered:
   * evidence can still arrive today (a check-in, a late-synced log), and a
   * tap with unchanged evidence keeps the row and spends nothing.
   */
  const keep = async (row: ClientAiSummaryRow): Promise<SummaryReadResult> =>
    serve(await confirmShown(row));

  /**
   * A refresh is due but can't finish now (ceiling, budget, another request's
   * lease, the inline wait): the cached summary, shown today, no Regenerate.
   */
  const fallback = async (
    row: ClientAiSummaryRow,
    refreshing = false,
  ): Promise<SummaryReadResult> =>
    ok(readyModule(await confirmShown(row), false, refreshing));

  const cached = await summaries.getLatest(trainerId, clientId);
  if (
    cached &&
    cachedStep({
      cachedCoversDate: cached.coversDate,
      cachedGeneratedAt: cached.generatedAt,
      coversDate,
      now,
      manual,
    }) === "serve"
  ) {
    return serve(cached);
  }

  // The evidence decides whether the cached summary still matches, and is
  // what a new one is made from. Switched-off areas are never loaded.
  const evidence = await loadWeeklySummaryEvidence(scope, tz, now);
  const allowed = availableAreas(evidence);
  // The coach reads the summary, so it is in the coach's language.
  const answerLanguage = await answerLanguageFor(trainerId);
  const key = evidenceKey(evidence, answerLanguage.language);
  if (cached && (cached.evidenceKey === key || allowed.length === 0)) {
    // Same evidence window: reuse. No evidence: nothing to regenerate from,
    // so keep the cached summary rather than blank it.
    return keep(cached);
  }
  if (allowed.length === 0) {
    // Nothing tracked and nothing logged: no AI call and no summary.
    return ok(emptyModule("ready", coversDate, evidence.programme ?? null));
  }

  // A new summary is due. Cost gates first; each falls back to the cache.
  if ((await usedToday()) >= AI_COACH_SUMMARY_DAILY_LIMIT) {
    return cached
      ? fallback(cached)
      : { status: 429, body: { error: "ai_daily_limit" } };
  }
  if (!(await hasAiBudget(trainerId, AI_COACH_SUMMARY_ENDPOINT))) {
    return cached
      ? fallback(cached)
      : { status: 429, body: AI_BUDGET_EXHAUSTED_BODY };
  }

  // One AI call per relationship at a time, across every device and Lambda.
  const token = await summaries.claim(trainerId, clientId, timing.leaseMs);
  if (!token) {
    if (cached) return fallback(cached, true);
    const winner = await waitForPeer(summaries, trainerId, clientId, timing);
    return winner
      ? serve(winner)
      : ok(emptyModule("generating", coversDate, evidence.programme ?? null));
  }

  // PER-212 (Inspector Brad #636): the client may have switched off
  // Workouts or Food after the evidence was read but before this claim. That
  // save deleted any lease it could see (none, then), so check again now the
  // lease is ours: a save after this point deletes our lease instead, and the
  // insert drops the result. Nothing was spent yet, so no AI call is made.
  // The row lock first: a save that already deleted the leases but hasn't
  // committed holds `FOR UPDATE` on this row, so this waits for it and then
  // reads its choice. Autocommit is enough: our lease is already committed,
  // so any later save deletes it (Inspector Brad #636).
  await lockRelationshipShared(getDb(), scope.relationshipId);
  const nowSharing = await sharingForRelationship(
    getDb(),
    scope.relationshipId,
  );
  if (
    (scope.sharing.workouts && !nowSharing.workouts) ||
    (scope.sharing.food && !nowSharing.food)
  ) {
    await summaries.release(trainerId, clientId, token).catch(() => undefined);
    return ok(
      emptyModule("generating", coversDate, evidence.programme ?? null),
    );
  }

  // Re-check the cache now the lease is ours: another request may have
  // stored a summary and released the lease between our first read and the
  // claim. Generating again would be a second AI call (and a second usage
  // charge) whose insert then loses the once-a-day conflict.
  const latest = await summaries.getLatest(trainerId, clientId);
  if (latest) {
    const spent = generatedToday(latest.coversDate, coversDate);
    if (spent || latest.evidenceKey === key) {
      await summaries
        .release(trainerId, clientId, token)
        .catch(() => undefined);
      return spent ? serve(latest) : keep(latest);
    }
  }

  const run = generateAndStore({
    summaries,
    usage,
    trainerId,
    clientId,
    coversDate,
    evidence,
    allowed,
    answerLanguage,
    key,
    token,
  });

  if (!cached) {
    try {
      return ok(await run);
    } catch (error) {
      if (error instanceof ClientSummaryUnavailableError) {
        // Graceful degrade: the facts the summary would have used, never
        // invented text. `error` is unchanged for 1.2.0 bundles.
        return {
          status: 503,
          body: { error: "ai_unavailable", facts: evidence },
        };
      }
      throw error;
    }
  }

  const outcome = await within(run, timing.inlineWaitMs);
  if (outcome.kind === "done") return ok(outcome.value);
  if (outcome.kind === "timeout") return fallback(cached, true);
  if (outcome.error instanceof ClientSummaryUnavailableError) {
    // The AI failed: today's generation is unspent, so Regenerate (or the GET
    // client's next read) retries. The 1.2.0 aggregate shows the cached row.
    return serve(await confirmShown(cached));
  }
  throw outcome.error;
}

/**
 * Call the AI, write the new row, record usage and release the lease. Usage
 * is recorded for every call that reached the model, success or not.
 */
async function generateAndStore(input: {
  summaries: ClientAiSummaryRepository;
  usage: AiUsageLogRepository;
  trainerId: string;
  clientId: string;
  coversDate: LocalDate;
  evidence: WeeklySummaryEvidence;
  allowed: SummaryArea[];
  answerLanguage: AnswerLanguage;
  key: string;
  token: string;
}): Promise<WeeklySummaryModule> {
  const { summaries, trainerId, clientId, coversDate, evidence } = input;
  const startedAt = Date.now();
  const meter = new AiUsageMeter();
  const requestSizeBytes = Buffer.byteLength(JSON.stringify(evidence));
  let responseSizeBytes: number | null = null;
  try {
    const result = await meter.run(() =>
      generateClientSummary(evidence, input.allowed, input.answerLanguage),
    );
    const content = {
      summary: legacySummaryText(result),
      model: resolveSummaryModelId(),
      headline: result.headline,
      areas: result.areas,
      ask: result.ask,
      weekOfProgramme: evidence.programme ?? null,
      evidenceKey: input.key,
    };
    const outcome = await summaries.insertGenerated(
      { trainerId, clientId, coversDate, ...content },
      input.token,
    );
    if (outcome === "withdrawn") {
      // The client switched off an area this summary may describe while it
      // was generated (PER-212): nothing was stored and the text is never
      // shown. The next read makes a new one from the areas still shared.
      const module = emptyModule(
        "generating",
        coversDate,
        evidence.programme ?? null,
      );
      responseSizeBytes = Buffer.byteLength(JSON.stringify({ data: module }));
      return module;
    }
    const winner =
      outcome === "inserted"
        ? null
        : await summaries.getLatest(trainerId, clientId);
    // Today's one generation is now spent, so no Regenerate button.
    const module: WeeklySummaryModule = winner
      ? readyModule(winner, false)
      : {
          state: "ready",
          summary: content.summary,
          coversDate,
          generatedAt: new Date().toISOString(),
          canManualRefresh: false,
          headline: content.headline,
          areas: content.areas,
          ask: content.ask,
          weekOfProgramme: content.weekOfProgramme,
          refreshing: false,
        };
    responseSizeBytes = Buffer.byteLength(JSON.stringify({ data: module }));
    return module;
  } finally {
    // A usage-log or release failure never fails the response (cross-cuts
    // § 4.2); an unreleased lease expires on its own.
    try {
      await input.usage.record({
        userId: trainerId,
        endpoint: AI_COACH_SUMMARY_ENDPOINT,
        requestSizeBytes,
        responseSizeBytes,
        ms: Date.now() - startedAt,
        usage: meter.total(),
      });
    } catch (logError) {
      console.error(
        `[ai-usage-log] failed to record ${AI_COACH_SUMMARY_ENDPOINT}: ${
          logError instanceof Error ? logError.message : String(logError)
        }`,
      );
    }
    await summaries
      .release(trainerId, clientId, input.token)
      .catch(() => undefined);
  }
}

type Outcome<T> =
  | { kind: "done"; value: T }
  | { kind: "failed"; error: unknown }
  | { kind: "timeout" };

/** Settle `promise` within `ms`, without leaving it to reject unhandled. */
async function within<T>(promise: Promise<T>, ms: number): Promise<Outcome<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Outcome<T>>((resolve) => {
    timer = setTimeout(() => resolve({ kind: "timeout" }), ms);
  });
  const settled = promise.then(
    (value): Outcome<T> => ({ kind: "done", value }),
    (error: unknown): Outcome<T> => ({ kind: "failed", error }),
  );
  try {
    return await Promise.race([settled, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Wait for the lease holder's summary, polling the cache. */
async function waitForPeer(
  summaries: ClientAiSummaryRepository,
  trainerId: string,
  clientId: string,
  timing: SummaryReadTiming,
): Promise<ClientAiSummaryRow | null> {
  for (let waited = 0; waited < timing.peerWaitMs; waited += timing.pollMs) {
    await sleep(timing.pollMs);
    const row = await summaries.getLatest(trainerId, clientId);
    if (row) return row;
  }
  return null;
}

async function resolveClientTz(clientId: string): Promise<string> {
  const rows = await getDb()
    .select({ tz: profiles.timezone })
    .from(profiles)
    .where(eq(profiles.id, clientId))
    .limit(1);
  return safeTimeZone(rows[0]?.tz);
}
