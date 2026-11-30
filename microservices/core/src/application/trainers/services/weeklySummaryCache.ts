import { createHash } from "node:crypto";
import type { LocalDate } from "../../adherence/computeAdherence";
import type { WeeklySummaryEvidence } from "./weeklySummary";

/**
 * The regeneration rule for the shared AI weekly summary cache (PER-156,
 * Brad 29 Nov). Pure: no database and no clock.
 *
 * One cached summary per coach–client relationship. A read:
 *
 *  1. Daily cap — if a summary was already generated for today's concluded
 *     client-local day, serve it. At most one generation per relationship per
 *     day (the UNIQUE(trainer, client, covers_date) row is the cap).
 *  2. Freshness — if the cached summary is under 24 hours old, serve it
 *     without reading any evidence. A manual refresh (the 1.2.0 Regenerate
 *     button) skips only this step.
 *  3. Evidence — otherwise, load the evidence and hash it. The same hash as
 *     the cached summary's means its evidence window still matches: serve it
 *     and record that it was kept today (`keptToday`). A different hash means
 *     new evidence (a session, a food log, a form answer or check-in, a
 *     switch change, or days rolling through the 7-day window): regenerate.
 *
 * The client-detail aggregate never loads evidence. It shows the cached
 * summary only while the read would serve it as it is (`aggregateShowsCached`:
 * steps 1–2, or kept by today's evidence check) and `summary: null`
 * otherwise, so the 1.2.0 phone's lazy POST (fired only on a null summary)
 * runs step 3.
 *
 * Evidence from areas the coach has switched off is never loaded, so it can
 * never trigger a regeneration (PER-115 switch gating).
 */

/** The minimum age before a cached summary may be replaced. */
export const REGENERATE_AFTER_MS = 24 * 60 * 60 * 1000;

export type CacheStep = "serve" | "checkEvidence";

/** Steps 1 and 2 of the rule: can the cached row be served without evidence? */
export function cachedStep(input: {
  cachedCoversDate: LocalDate;
  cachedGeneratedAt: string;
  coversDate: LocalDate;
  now: Date;
  manual: boolean;
}): CacheStep {
  if (generatedToday(input.cachedCoversDate, input.coversDate)) return "serve";
  const ageMs =
    input.now.getTime() - new Date(input.cachedGeneratedAt).getTime();
  if (!input.manual && ageMs < REGENERATE_AFTER_MS) return "serve";
  return "checkEvidence";
}

/**
 * True when a read already checked the evidence for today's concluded day and
 * kept the cached summary (its evidence still matched, or there was nothing
 * to regenerate from). The evidence window ends on the concluded day, so
 * this holds for the rest of the day unless a coach changes a switch.
 */
export function keptToday(
  confirmedCoversDate: LocalDate | null,
  coversDate: LocalDate,
): boolean {
  return !!confirmedCoversDate && confirmedCoversDate >= coversDate;
}

/**
 * Whether the 1.2.0 Regenerate button could do anything (before the cost
 * gates): not once today's generation is spent, and not once today's evidence
 * check kept the summary, because a manual refresh would only keep it again.
 */
export function regenerateCouldRun(
  row: { coversDate: LocalDate; confirmedCoversDate: LocalDate | null },
  coversDate: LocalDate,
): boolean {
  return (
    !generatedToday(row.coversDate, coversDate) &&
    !keptToday(row.confirmedCoversDate, coversDate)
  );
}

/**
 * Whether the client-detail aggregate shows the cached row (see the header):
 * an automatic read would serve it without evidence, or today's evidence
 * check already kept it. Otherwise the aggregate shows no summary, so a 1.2.0
 * phone POSTs and the read checks the evidence. Recording `keptToday` on
 * reuse is what stops that POST repeating on every open while the evidence
 * stays the same.
 */
export function aggregateShowsCached(
  row: {
    coversDate: LocalDate;
    generatedAt: string;
    confirmedCoversDate: LocalDate | null;
  },
  coversDate: LocalDate,
  now: Date,
): boolean {
  return (
    keptToday(row.confirmedCoversDate, coversDate) ||
    cachedStep({
      cachedCoversDate: row.coversDate,
      cachedGeneratedAt: row.generatedAt,
      coversDate,
      now,
      manual: false,
    }) === "serve"
  );
}

/** True when today's one generation for this relationship is spent. */
export function generatedToday(
  cachedCoversDate: LocalDate,
  coversDate: LocalDate,
): boolean {
  return cachedCoversDate >= coversDate;
}

/** Keys sorted at every level, so equal evidence always hashes the same. */
function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = stable(v);
    }
    return out;
  }
  return value;
}

/** Bump when the evidence shape changes, so old rows read as stale. */
const KEY_VERSION = "v1";

/** The evidence fingerprint stored with each generation. */
export function evidenceKey(evidence: WeeklySummaryEvidence): string {
  const hash = createHash("sha256")
    .update(JSON.stringify(stable(evidence)))
    .digest("hex");
  return `${KEY_VERSION}:${hash}`;
}
