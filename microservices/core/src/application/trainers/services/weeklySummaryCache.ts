import { DEFAULT_LANGUAGE, type Language } from "@persistence/i18n";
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
 *     and record that a read kept it today (`keptToday`). A different hash means
 *     new evidence (a session, a food log, a form answer or check-in, a
 *     switch change, or days rolling through the 7-day window): regenerate.
 *
 * The client-detail aggregate never loads evidence. It shows the cached
 * summary only while the read would serve it as it is (`aggregateShowsCached`:
 * steps 1–2, or kept by a read today) and `summary: null`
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
 * True when a read today already decided to keep the cached summary: its
 * evidence still matched, there was nothing to regenerate from, or a refresh
 * was due but couldn't run (the daily ceiling, the AI budget, another
 * request's lease, the inline wait, an AI failure). It only stops the 1.2.0
 * aggregate hiding the row (and so the phone POSTing on every open); it says
 * nothing about the evidence staying the same, because it doesn't: a
 * check-in submitted today or a late-synced log can change it. So it never
 * hides the Regenerate button (`regenerateCouldRun`).
 */
export function keptToday(
  confirmedCoversDate: LocalDate | null,
  coversDate: LocalDate,
): boolean {
  return !!confirmedCoversDate && confirmedCoversDate >= coversDate;
}

/**
 * Whether the 1.2.0 Regenerate button could do anything (before the cost
 * gates): only while today's one generation is unspent. It stays offered
 * after a read kept the summary today, because evidence can arrive later the
 * same day; a tap with unchanged evidence keeps the row and spends nothing.
 */
export function regenerateCouldRun(
  row: { coversDate: LocalDate },
  coversDate: LocalDate,
): boolean {
  return !generatedToday(row.coversDate, coversDate);
}

/**
 * Whether the client-detail aggregate shows the cached row (see the header):
 * an automatic read would serve it without evidence, or a read today already
 * kept it. Otherwise the aggregate shows no summary, so a 1.2.0 phone POSTs
 * and the read checks the evidence. Recording `keptToday` whenever the read
 * answers with the cached row is what stops that POST repeating on every
 * open, and what lets the 1.2.0 card (which ignores the POST response and
 * re-reads this aggregate) show the cached row on the read's fallbacks.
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

/**
 * The evidence fingerprint stored with each generation. It names the language
 * when that isn't English (PER-246), so a coach who switches gets the next
 * summary in the new one instead of keeping the old text.
 */
export function evidenceKey(
  evidence: WeeklySummaryEvidence,
  language: Language = DEFAULT_LANGUAGE,
): string {
  const hash = createHash("sha256")
    .update(JSON.stringify(stable(evidence)))
    .digest("hex");
  const key = `${KEY_VERSION}:${hash}`;
  return language === DEFAULT_LANGUAGE ? key : `${key}:${language}`;
}
