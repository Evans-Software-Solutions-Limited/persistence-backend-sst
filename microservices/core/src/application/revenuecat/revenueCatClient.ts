import { getEnv } from "@persistence/api-utils/env";
import {
  billingCycleFromPeriodMs,
  rcEntitlementToTier,
  TIER_RANK,
  type NormalizedSubscription,
} from "./entitlements";
import type { SubscriptionTierName } from "../entitlement/assertEntitlement";

/**
 * RevenueCat REST v2 client (M12). Server-only — uses the secret API key
 * (`sk_…`), never shipped to the client. Native `fetch` (Lambda Node runtime),
 * no SDK dependency, matching the codebase's outbound-HTTP convention.
 *
 * Field names on the `active_entitlements` response are parsed defensively
 * (RevenueCat's v2 shapes evolve); unknown entitlement ids are dropped so a
 * new RevenueCat entitlement can't crash the sync. Confirm exact field names
 * against the RevenueCat v2 docs at integration time (FRONTEND/BACKEND_BRIEF
 * source caveat).
 */

const RC_API_BASE = "https://api.revenuecat.com/v2";
export const RC_FETCH_TIMEOUT_MS = 5_000;

export function getRevenueCatApiKey(): string {
  return getEnv("REVENUECAT_API_KEY");
}

export function getRevenueCatProjectId(): string {
  return getEnv("REVENUECAT_PROJECT_ID");
}

export function getRevenueCatWebhookSecret(): string {
  return getEnv("REVENUECAT_WEBHOOK_SECRET");
}

/**
 * Raw shape of one `GET /customers/{id}/subscriptions` list item (parsed
 * defensively — confirmed against a real v2 sandbox response 2026-07-22). The
 * human entitlement id we map to a tier is nested at
 * `entitlements.items[].lookup_key`; the top-level `product_id` is a RevenueCat
 * OBJECT id (`prod…`, not the store product id).
 */
interface RawSubscriptionEntitlement {
  lookup_key?: unknown;
}
interface RawCustomerSubscription {
  gives_access?: unknown;
  auto_renewal_status?: unknown;
  current_period_starts_at?: unknown;
  current_period_ends_at?: unknown;
  ends_at?: unknown;
  // Set by RevenueCat while the store is retrying a failed renewal and access
  // is still granted. Read defensively (every field here is `unknown`), so an
  // API shape without it simply yields null.
  grace_period_expires_at?: unknown;
  product_id?: unknown;
  store?: unknown;
  // Where the customer manages this subscription (the store's page, or
  // RevenueCat's for Web Billing). Read for the coach web's Manage link.
  management_url?: unknown;
  entitlements?: { items?: RawSubscriptionEntitlement[] };
}

interface CustomerSubscriptionsResponse {
  items?: RawCustomerSubscription[];
}

/**
 * Epoch-ms for a RevenueCat timestamp. v2 returns period timestamps as ms
 * numbers, but we reuse `parseRcTimestamp` so an ISO string (should the shape
 * ever change) is tolerated rather than silently dropped to null.
 */
function asEpochMs(raw: unknown): number | null {
  return parseRcTimestamp(raw)?.getTime() ?? null;
}

/**
 * Parse a RevenueCat timestamp. v2 returns epoch milliseconds (number); we also
 * tolerate an ISO string. Returns `null` for missing / unparseable values
 * (treated as "no expiry known" — an active entitlement with no expiry stays
 * active until a later event says otherwise).
 */
export function parseRcTimestamp(raw: unknown): Date | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return new Date(raw);
  }
  if (typeof raw === "string" && raw.length > 0) {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * How far past a period end access may be extended when the store still grants
 * it but gives no explicit grace window.
 *
 * Apple retries a failed renewal for up to 60 days with access intact, so this
 * is the platform's own documented ceiling rather than a product decision of
 * ours. It exists to keep the fallback in `resolveAccessBoundaryMs` BOUNDED —
 * see the note there on why an unbounded (null) extension is unsafe.
 */
export const APPLE_BILLING_RETRY_CEILING_MS = 60 * 24 * 60 * 60 * 1000;

/**
 * The `expires_at` to mirror locally: the instant access should be considered
 * over, for a subscription RevenueCat has ALREADY told us grants access.
 *
 * ⚠ This is the whole reason the mirror is trustworthy. Every caller of this
 * helper has passed the `gives_access !== true` guard, so the store is saying
 * "this user has access right now" — and `user_subscriptions.expires_at` is
 * what the entire backend reads as the access boundary
 * (`liveSubscriptionFilter`, `get_user_subscription()`,
 * `classifySubscriptionStatus`, `computeIsFreeTier`). Copying a period end
 * that has ALREADY PASSED into that column therefore writes "lapsed" for a
 * paying customer, and the store's own verdict — the one field that could tell
 * the two apart — was being thrown away.
 *
 * It is not a rare shape. Apple retries a failed renewal for up to 60 days
 * with access intact; through all of it RevenueCat reports
 * `gives_access: true` with `current_period_ends_at` in the past. The same
 * shape appears, briefly, between any renewal instant and the webhook that
 * advances the period.
 *
 * So: a future period end is the boundary (the ordinary case, unchanged). A
 * past one is NOT — prefer RevenueCat's `grace_period_expires_at` when it gives
 * a real future boundary, and otherwise extend the period end by
 * `APPLE_BILLING_RETRY_CEILING_MS`. The row also stops being live the moment
 * RevenueCat says so — `gives_access: false` drops the subscription in
 * `normalizeSubscription` and the sync's no-desired-subscription branch cancels
 * the mirror — but the bounded boundary means it expires on its own even if
 * that event never arrives.
 *
 * Exported for direct testing: the interesting cases are all boundary
 * conditions around `now`.
 */
export function resolveAccessBoundaryMs(
  periodEndMs: number | null,
  gracePeriodEndMs: number | null,
  now: number = Date.now(),
): number | null {
  // The ordinary case: the period is still running and IS the boundary.
  if (periodEndMs !== null && periodEndMs > now) return periodEndMs;

  // The store told us when grace ends — believe it over anything derived.
  // Checked before the null-period short-circuit: a payload can carry a real
  // grace window without a parseable period end, and throwing the one boundary
  // we do have away in favour of "unknown" would be strictly worse.
  if (gracePeriodEndMs !== null && gracePeriodEndMs > now) {
    return gracePeriodEndMs;
  }

  // No period end at all — nothing to bound, and nothing to lapse. Unchanged
  // from before this helper existed.
  if (periodEndMs === null) return null;

  // Past period end, no grace window given, but `gives_access` is true. Bound
  // the extension rather than returning null.
  //
  // ⚠ Null would be the obvious answer and it is the wrong one: every reader
  // treats an absent `expires_at` as OPEN-ENDED, so nothing about the passage
  // of time would ever revoke it — only a later successful sync could. That
  // hands indefinite paid access to exactly the case
  // `liveSubscriptionFilter`'s docstring warns about, a terminal event that
  // never arrives: RevenueCat exhausting its retries against a 5xx, the
  // shared-project `userExists` skip swallowing the event as a no-op success,
  // or `RC_FETCH_TIMEOUT_MS` burning the budget. Before this helper the row
  // carried a past `expires_at` and self-lapsed; a null fallback would have
  // removed the last time-based backstop while fixing the grace bug.
  //
  // Anchored to the PERIOD END, not to `now`: `now + ceiling` would ratchet
  // forward on every sync and never expire either. This expires on its own a
  // fixed distance past the period the customer actually paid for, and if that
  // instant has already passed the readers lapse the row — correctly, since
  // the store is then claiming access beyond its own documented maximum.
  return periodEndMs + APPLE_BILLING_RETRY_CEILING_MS;
}

/**
 * Normalise one raw subscription; `null` when it grants no access or carries no
 * entitlement we model. Picks the highest-ranked modelled entitlement on the
 * subscription (a sub can list several; the tier is the best one).
 */
export function normalizeSubscription(
  raw: RawCustomerSubscription,
): NormalizedSubscription | null {
  // Guard the item itself, not just its fields: a null/non-object entry in the
  // v2 `items` array would otherwise throw here, bubble through the webhook's
  // catch → markFailed → 500, and RevenueCat would retry the same malformed
  // payload forever. Skip it instead (a payment path must always converge).
  if (typeof raw !== "object" || raw === null) return null;
  if (raw.gives_access !== true) return null;

  const entitlementItems = Array.isArray(raw.entitlements?.items)
    ? raw.entitlements.items
    : [];
  let tier: NormalizedSubscription["tier"] | null = null;
  for (const ent of entitlementItems) {
    if (typeof ent.lookup_key !== "string") continue;
    const mapped = rcEntitlementToTier(ent.lookup_key);
    if (mapped === null) continue;
    if (tier === null || TIER_RANK[mapped] > TIER_RANK[tier]) tier = mapped;
  }
  if (tier === null) return null;

  const startMs = asEpochMs(raw.current_period_starts_at);
  const endMs = asEpochMs(raw.current_period_ends_at) ?? asEpochMs(raw.ends_at);
  const accessUntilMs = resolveAccessBoundaryMs(
    endMs,
    asEpochMs(raw.grace_period_expires_at),
  );

  return {
    tier,
    expiresAt: accessUntilMs === null ? null : new Date(accessUntilMs),
    // Inferred from the REAL period, not the access boundary — the boundary may
    // have been widened for grace, which would misread as a longer plan.
    billingCycle: billingCycleFromPeriodMs(startMs, endMs),
    productId: typeof raw.product_id === "string" ? raw.product_id : null,
    store: typeof raw.store === "string" ? raw.store : null,
    autoRenewOff: raw.auto_renewal_status === "will_not_renew",
  };
}

/**
 * Fetch a customer's access-granting subscriptions from RevenueCat v2
 * (`GET /customers/{id}/subscriptions`) and normalise them — tier (from the
 * nested `entitlements.items[].lookup_key`), expiry, product, store and
 * auto-renew, all in one call.
 *
 * Sourced from `/subscriptions` rather than `/active_entitlements` because the
 * latter returns only the entitlement OBJECT id (`entl…`), which we can't map
 * to a tier, and no product/store — the root cause of subscriptions never
 * reaching `user_subscriptions`. It also folds in the former separate
 * `fetchAutoRenewOff` call.
 *
 * Throws on a non-2xx response so the webhook handler marks the event `failed`
 * and RevenueCat retries — a transient outage must NOT be silently treated as
 * "no subscriptions" (which would revoke a paying user's access).
 */
export async function fetchCustomerSubscriptions(
  appUserId: string,
): Promise<NormalizedSubscription[]> {
  const items = await fetchRawSubscriptions(appUserId);
  return items
    .map(normalizeSubscription)
    .filter((s): s is NormalizedSubscription => s !== null);
}

/** Where a customer manages their subscription, and which store bills it. */
export interface SubscriptionManagement {
  managementUrl: string;
  /** As v2 returns it: app_store, play_store, stripe, rc_billing, … */
  store: string | null;
}

/**
 * The customer's own management link for ONE plan (PER-217, coach web
 * "Manage subscription"): `management_url` and `store` of an access-granting
 * subscription that carries an entitlement mapping (`rcEntitlementToTier`)
 * to `tier`, the plan the page shows. A subscription for any other plan (an
 * athlete subscription beside a granted coach plan) is never offered. Null
 * when none matches or none has an https URL. Throws like
 * `fetchCustomerSubscriptions` on a failed call; the caller degrades.
 */
export async function fetchSubscriptionManagement(
  appUserId: string,
  tier: SubscriptionTierName,
): Promise<SubscriptionManagement | null> {
  const items = await fetchRawSubscriptions(appUserId);
  for (const raw of items) {
    const sub = normalizeSubscription(raw);
    if (sub === null) continue;
    const tiers = (raw.entitlements?.items ?? []).map((e) =>
      typeof e?.lookup_key === "string"
        ? rcEntitlementToTier(e.lookup_key)
        : null,
    );
    if (!tiers.includes(tier)) continue;
    const url = raw.management_url;
    if (typeof url !== "string" || !isHttpsUrl(url)) continue;
    return { managementUrl: url, store: sub.store };
  }
  return null;
}

function isHttpsUrl(raw: string): boolean {
  try {
    return new URL(raw).protocol === "https:";
  } catch {
    return false;
  }
}

/** One `GET /customers/{id}/subscriptions` call: the raw v2 items. */
async function fetchRawSubscriptions(
  appUserId: string,
): Promise<RawCustomerSubscription[]> {
  const key = getRevenueCatApiKey();
  const projectId = getRevenueCatProjectId();
  const url = `${RC_API_BASE}/projects/${projectId}/customers/${encodeURIComponent(
    appUserId,
  )}/subscriptions`;

  const res = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(RC_FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(
      `RevenueCat subscriptions failed: ${res.status} ${res.statusText}`,
    );
  }

  const json = (await res.json()) as CustomerSubscriptionsResponse;
  return Array.isArray(json.items) ? json.items : [];
}
