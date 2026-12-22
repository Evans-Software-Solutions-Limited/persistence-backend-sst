/**
 * Per-subscriber cost model: what one user can cost us at their tier's ceilings,
 * against what they pay, plus the infrastructure per user alongside it.
 *
 * ## Why this is a script and not a document
 *
 * Brad asked for the worst case of each subscription level as a sense-check on
 * pricing. The last time this was answered (2026-07-05) the answer was written as
 * prose — "~£7.30/mo worst case vs the £12.99 premium sub" — and it silently went
 * stale twice: Recipes AI added three more model-backed endpoints, and Loadout
 * added two more. Nobody noticed, because a sentence in a spec has no way to be
 * wrong out loud. So the figures live here, derived from declared inputs, and the
 * repo's own lesson applies: if a doc quotes a measurement, ship the command that
 * regenerates it.
 *
 *   bun run scripts/ai-cost-model.ts
 *
 * ## ⚠ Which numbers are MEASURED and which are ESTIMATED
 *
 * Only two unit costs have been measured end-to-end, both in the spec-21 Phase E
 * eval against real Bedrock calls: the Loadout re-map ($0.0057) and the equipment
 * scan ($0.0272). **Every other endpoint's cost here is DERIVED** from a declared
 * token profile — an honest guess at input/output sizes multiplied by real list
 * prices. Each one is flagged `measured: false`, the summary reports how much of
 * the total rests on estimates, and `TokenProfile` documents where the guess came
 * from. Treat an estimated figure as an order of magnitude, not a number to quote.
 *
 * `--usage` replaces those estimates with what calls really cost: it averages
 * `ai_usage_log.cost_usd` per endpoint over the last 30 days (PER-104) and prices
 * every endpoint that has recorded calls from it. Read-only; it selects totals per
 * endpoint and model, never a user id:
 *
 *   DATABASE_URL=... bun run scripts/ai-cost-model.ts --usage
 */

import { and, avg, count, gte, isNotNull } from "drizzle-orm";
import {
  AI_COSTS,
  costPerCall,
  type AiCostKey,
  type TokenProfile,
} from "@persistence/subscription-catalog/ai-costs";

// ─── Inputs: model prices and per-call token shapes ─────────────────────────
//
// Shared with the per-user AI budget enforcement so the model and the
// enforcement cannot drift (spec-29 task 1.1). Edit them in
// `packages/subscription-catalog/src/aiCosts.ts`.

export { costPerCall };
export type { TokenProfile };

// ─── Inputs: what calls really cost ──────────────────────────────────────────

/** Recorded calls to one endpoint on one model. */
export type UsageActual = {
  readonly endpoint: string;
  readonly provider: string | null;
  readonly model: string | null;
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costUsd: number;
};

/** Averages per endpoint and model over the last `days`, from `ai_usage_log`. */
export async function readUsageActuals(
  days: number = 30,
): Promise<UsageActual[]> {
  // Imported here so the offline report needs no database client.
  const { getDb } = await import("@persistence/db/client");
  const { aiUsageLog } = await import("@persistence/db/schema");
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const rows = await getDb()
    .select({
      endpoint: aiUsageLog.endpoint,
      provider: aiUsageLog.provider,
      model: aiUsageLog.model,
      calls: count(),
      inputTokens: avg(aiUsageLog.inputTokens),
      outputTokens: avg(aiUsageLog.outputTokens),
      costUsd: avg(aiUsageLog.costUsd),
    })
    .from(aiUsageLog)
    .where(and(isNotNull(aiUsageLog.costUsd), gte(aiUsageLog.createdAt, since)))
    .groupBy(aiUsageLog.endpoint, aiUsageLog.provider, aiUsageLog.model);
  return rows.map((row) => ({
    ...row,
    calls: Number(row.calls),
    inputTokens: Number(row.inputTokens),
    outputTokens: Number(row.outputTokens),
    costUsd: Number(row.costUsd),
  }));
}

/** Mean recorded cost per call for a modelled endpoint; undefined if none. */
export function actualCostPerCall(
  key: string,
  actuals: readonly UsageActual[],
): number | undefined {
  const { usageEndpoint } = AI_COSTS[key as AiCostKey];
  const rows = actuals.filter((row) => row.endpoint === usageEndpoint);
  const calls = rows.reduce((sum, row) => sum + row.calls, 0);
  if (calls === 0) return undefined;
  return rows.reduce((sum, row) => sum + row.costUsd * row.calls, 0) / calls;
}

function unitCost(
  endpoint: AiEndpoint,
  actuals: readonly UsageActual[],
): { usd: number; measured: boolean } {
  const actual = actualCostPerCall(endpoint.key, actuals);
  return actual === undefined
    ? {
        usd: costPerCall(endpoint.profile),
        measured: endpoint.profile.measured,
      }
    : { usd: actual, measured: true };
}

// ─── Inputs: the endpoints ───────────────────────────────────────────────────

/** Which entitlement flag gates an endpoint. */
export type Gate = "ai_access" | "loadout" | "mealprint";

export type AiEndpoint = {
  readonly key: string;
  readonly label: string;
  readonly gate: Gate;
  /** Env var name, so a reader can find the live value. */
  readonly ceilingEnv: string;
  readonly dailyCeiling: number;
  readonly profile: TokenProfile;
  /**
   * True when the ceiling is per-COACH and bounded by the roster rather than by
   * the athlete's own use. `AI_COACH_SUMMARY_DAILY_LIMIT`'s real worst case is
   * `min(2 × opened clients, ceiling)`, so on a 2-client tier the ceiling is not
   * the binding constraint — the client cap is.
   */
  readonly perClientBounded?: boolean;
  /** Plausible daily use by an engaged real user, for the median column. */
  readonly typicalPerDay: number;
};

export const AI_ENDPOINTS: readonly AiEndpoint[] = [
  {
    key: "nutrition_photo",
    label: "Snap AI — photo estimate",
    gate: "ai_access",
    ceilingEnv: "AI_PHOTO_DAILY_LIMIT",
    dailyCeiling: 12,
    typicalPerDay: 2,
    profile: AI_COSTS.nutrition_photo.profile,
  },
  {
    key: "nutrition_text",
    label: "Snap AI — free-text estimate",
    gate: "ai_access",
    ceilingEnv: "AI_TEXT_DAILY_LIMIT",
    dailyCeiling: 30,
    typicalPerDay: 3,
    profile: AI_COSTS.nutrition_text.profile,
  },
  {
    key: "recipe_extract",
    label: "Recipes AI — photo extraction",
    gate: "ai_access",
    ceilingEnv: "AI_RECIPE_DAILY_LIMIT",
    dailyCeiling: 12,
    typicalPerDay: 0.2,
    profile: AI_COSTS.recipe_extract.profile,
  },
  {
    key: "recipe_estimate",
    label: "Recipes AI — whole-recipe macros",
    gate: "ai_access",
    // ⚠ NOT registered in `infra/api.ts` — the handler falls back to its code
    // default of 30. Harmless today, but invisible to anyone auditing cost from
    // the env block, which is where every other ceiling lives.
    ceilingEnv: "AI_RECIPE_ESTIMATE_DAILY_LIMIT (unset — code default)",
    dailyCeiling: 30,
    typicalPerDay: 0.5,
    profile: AI_COSTS.recipe_estimate.profile,
  },
  {
    key: "resolve_ingredient",
    label: "Recipes AI — ingredient resolve",
    gate: "ai_access",
    ceilingEnv: "AI_RESOLVE_DAILY_LIMIT",
    dailyCeiling: 60,
    typicalPerDay: 2,
    profile: AI_COSTS.resolve_ingredient.profile,
  },
  {
    key: "coach_summary",
    label: "Coach AI client summary",
    gate: "ai_access",
    ceilingEnv: "AI_COACH_SUMMARY_DAILY_LIMIT",
    dailyCeiling: 40,
    perClientBounded: true,
    typicalPerDay: 1,
    profile: AI_COSTS.coach_summary.profile,
  },
  {
    key: "loadout_remap",
    label: "Loadout — adapt a workout",
    gate: "loadout",
    ceilingEnv: "AI_LOADOUT_REMAP_DAILY_LIMIT",
    dailyCeiling: 30,
    typicalPerDay: 1,
    profile: AI_COSTS.loadout_remap.profile,
  },
  {
    key: "meal_suggest",
    label: "Mealprint — suggest a meal",
    gate: "mealprint",
    ceilingEnv: "AI_MEAL_SUGGEST_DAILY_LIMIT",
    dailyCeiling: 20,
    // Deciding what to eat is a per-MEAL action, so a few a day for an engaged
    // user — the same order as the Loadout re-map, not the once-per-gym scan.
    typicalPerDay: 2,
    profile: AI_COSTS.meal_suggest.profile,
  },
  {
    key: "equipment_scan",
    label: "Loadout — scan a gym",
    gate: "loadout",
    ceilingEnv: "AI_EQUIPMENT_SCAN_DAILY_LIMIT",
    dailyCeiling: 6,
    // A scan is once-per-GYM, not once-per-day: `saved_gyms` persists it. This is
    // the whole argument for 6 rather than 10.
    typicalPerDay: 0.1,
    profile: AI_COSTS.equipment_scan.profile,
  },
  {
    key: "recipe_import",
    label: "Recipes AI — import from a web page",
    gate: "ai_access",
    ceilingEnv: "AI_RECIPE_DAILY_LIMIT",
    dailyCeiling: 12,
    // Only pages without structured recipe data reach the model.
    typicalPerDay: 0.2,
    profile: AI_COSTS.recipe_import.profile,
  },
  {
    key: "meal_plan_generate",
    label: "Mealprint — generate a day plan",
    gate: "mealprint",
    ceilingEnv: "AI_MEAL_PLAN_DAILY_LIMIT",
    dailyCeiling: 5,
    typicalPerDay: 0.3,
    profile: AI_COSTS.meal_plan_generate.profile,
  },
  {
    key: "meal_plan_swap",
    label: "Mealprint — swap a planned meal",
    gate: "mealprint",
    ceilingEnv: "AI_MEAL_SWAP_DAILY_LIMIT",
    dailyCeiling: 10,
    typicalPerDay: 0.5,
    profile: AI_COSTS.meal_plan_swap.profile,
  },
] as const;

// ─── Inputs: the tier catalog ────────────────────────────────────────────────

export type Tier = {
  readonly name: string;
  readonly label: string;
  /** GBP/month, from `subscription_tiers.price_monthly`. */
  readonly priceMonthly: number;
  /** GBP/year, from `subscription_tiers.price_yearly`; null if not sold yearly. */
  readonly priceYearly: number | null;
  readonly aiAccess: boolean;
  readonly loadoutAccess: boolean;
  /** `subscription_tiers.mealprint_access` (migration 20260803120200). */
  readonly mealprintAccess: boolean;
  /** `trainer_client_limit`, or null for an athlete tier. */
  readonly clientLimit: number | null;
  readonly isActive: boolean;
};

/**
 * The live IAP catalogue: spec-29's coach ladder (`20260805120000`,
 * `20260805180000`, `20260808093010`) plus PER-103's athlete ladder
 * (`20261106120000_premium_without_ai`): Premium has no AI, Premium+ carries
 * all of it. Retired tiers (`small_business`, `medium_enterprise`) are gone.
 */
export const TIERS: readonly Tier[] = [
  {
    name: "free",
    label: "Free",
    priceMonthly: 0,
    priceYearly: null,
    aiAccess: false,
    loadoutAccess: false,
    mealprintAccess: false,
    clientLimit: null,
    isActive: true,
  },
  {
    name: "premium",
    label: "Premium",
    priceMonthly: 4.99,
    priceYearly: 39.99,
    aiAccess: false,
    loadoutAccess: false,
    mealprintAccess: false,
    clientLimit: null,
    isActive: true,
  },
  {
    name: "premium_plus",
    label: "Premium+",
    priceMonthly: 24.99,
    priceYearly: 199.99,
    aiAccess: true,
    loadoutAccess: true,
    mealprintAccess: true,
    clientLimit: null,
    isActive: true,
  },
  {
    name: "individual_trainer",
    label: "Start Up Coach",
    priceMonthly: 18.99,
    priceYearly: 159.99,
    aiAccess: true,
    loadoutAccess: false,
    mealprintAccess: false,
    clientLimit: 5,
    isActive: true,
  },
  {
    name: "start_up_coach_plus",
    label: "Start Up Coach +",
    priceMonthly: 34.99,
    priceYearly: 289.99,
    aiAccess: true,
    loadoutAccess: true,
    mealprintAccess: true,
    clientLimit: 5,
    isActive: true,
  },
  {
    name: "coach",
    label: "Coach",
    priceMonthly: 59.99,
    priceYearly: 499.99,
    aiAccess: true,
    loadoutAccess: true,
    mealprintAccess: true,
    clientLimit: 15,
    isActive: true,
  },
  {
    name: "coach_pro",
    label: "Coach Pro",
    priceMonthly: 99.99,
    priceYearly: 839.99,
    aiAccess: true,
    loadoutAccess: true,
    mealprintAccess: true,
    clientLimit: 30,
    isActive: true,
  },
] as const;

// ─── Inputs: revenue and infrastructure ──────────────────────────────────────

/**
 * GBP→USD. ⚠ A hardcoded rate, because the alternative is a network call in a
 * script that should run offline. Model costs are USD and prices are GBP, so every
 * ratio below moves with this.
 */
export const USD_PER_GBP = 1.27;

/**
 * Apple's commission. **30 % — the STANDARD rate, and the default deliberately.**
 *
 * ⚠ Changed 2026-08-04 (Brad): the Small Business Program application has NOT been
 * approved. Modelling 15 % was pricing against a discount we do not hold, and even
 * once granted it is temporary — crossing $1M/yr removes eligibility. So the model
 * defaults to the rate we can always be sure of, and every tier is sized to work
 * without the discount. If it is granted, the numbers get better rather than the
 * plan needing a rebuild.
 *
 * Pass `SMALL_BUSINESS_APPLE_COMMISSION` to see the upside.
 */
export const APPLE_COMMISSION = 0.3;

/** The Small Business Program rate — applied for, NOT approved as of 2026-08-04. */
export const SMALL_BUSINESS_APPLE_COMMISSION = 0.15;

/**
 * RevenueCat takes 1 % of tracked revenue above $2.5k/month. Modelled as a flat
 * 1 % because the model is meant to be pessimistic, and below that threshold it
 * simply overstates cost slightly.
 */
export const REVENUECAT_RATE = 0.01;

/**
 * UK VAT, and **it applies to the IAP rail whether or not we are VAT registered.**
 *
 * ⚠ Added 2026-08-04. Every net figure this script produced before that date was
 * ~17 % too HIGH, because there was no VAT term at all. That is the single largest
 * error the model has had.
 *
 * Apple is the **merchant of record** in the UK and EU. It collects VAT from the
 * customer and remits it itself, and developer proceeds are commission applied to
 * the price **net of VAT** — not to the shelf price. So a £14.99 subscription is
 * £12.49 ex-VAT, and 70 % of that is £8.74, not 70 % of £14.99.
 *
 * ⚠ **Being under the £90k registration threshold does not help here.** The VAT
 * liability on that consumer sale is Apple's, not ours, so there is nothing to defer
 * and nothing to reclaim — it is a permanent haircut on IAP revenue that registering
 * later neither creates nor removes. This is the opposite of the intuition that VAT
 * is a future problem to be priced in later.
 *
 * ⚠ It does NOT apply to the web rail, where we are the merchant of record — see
 * {@link WEB_RAIL_VAT_RATE}.
 */
export const IAP_VAT_RATE = 0.2;

/**
 * VAT on the web/Stripe rail — **0 while we are not VAT registered.**
 *
 * We are the merchant of record there, so below the threshold no VAT is charged and
 * the full price is ours. That makes this the one place VAT genuinely IS deferrable.
 *
 * ⚠ Which is exactly why the org tiers should be quoted **"+ VAT"** from day one.
 * Registering later then changes nothing about our net; quoting VAT-inclusive now
 * turns registration into a silent 16.7 % revenue cut on every existing contract.
 * B2B buyers expect ex-VAT pricing and reclaim it anyway, so the label costs nothing.
 */
export const WEB_RAIL_VAT_RATE = 0;

/**
 * The web/Stripe rail's effective take (~2.9 % + fixed fee, rounded). ⚠ The point
 * of the split rail: this does NOT rise with revenue, so its advantage over IAP is
 * **27 points TODAY** — it no longer widens with success, because
 * `APPLE_COMMISSION` already starts at the standard 30 %. (If the Small Business
 * application is ever approved the gap narrows to 12 points, then reverts to 27
 * past $1M/yr in proceeds, which removes eligibility.)
 */
export const WEB_RAIL_COMMISSION = 0.03;

/**
 * Fixed monthly platform cost, USD, independent of user count.
 *
 * ⚠ **ESTIMATED — not read from a bill.** These are the services the repo
 * demonstrably uses (Supabase, AWS, Expo/EAS, Sentry). The point of listing them
 * individually is that the per-user figure is dominated by how many subscribers
 * this is divided across, not by the line items themselves.
 */
export const FIXED_MONTHLY_USD: readonly {
  readonly item: string;
  readonly usd: number;
}[] = [
  { item: "Supabase Pro (incl. compute)", usd: 35 },
  { item: "AWS baseline (NAT/logs/secrets/S3)", usd: 25 },
  { item: "Expo EAS", usd: 99 },
  { item: "Sentry", usd: 26 },
];

/**
 * Marginal request-driven infrastructure per active user per month, USD.
 *
 * ⚠ ESTIMATED. Derived from ~2,000 API calls/user/month at API Gateway HTTP API
 * ($1.00/M requests) plus Lambda at ~300 ms / 512 MB per call, plus CloudWatch
 * ingest. It comes out near-zero, which is the useful finding: **serving requests
 * is not what this platform costs.** Fixed services and AI inference are.
 */
export const MARGINAL_INFRA_USD_PER_USER = 0.02;

// ─── The model ───────────────────────────────────────────────────────────────

const DAYS = 30;

/** Which endpoints a tier can actually reach. */
export function endpointsForTier(tier: Tier): readonly AiEndpoint[] {
  return AI_ENDPOINTS.filter((endpoint) =>
    endpoint.gate === "loadout"
      ? tier.loadoutAccess
      : endpoint.gate === "mealprint"
        ? tier.mealprintAccess
        : tier.aiAccess,
  );
}

/**
 * The ceiling that actually binds for this tier and endpoint.
 *
 * Two corrections, both of which move a headline number:
 *
 * - **The coach summary's real worst case is `min(2 × opened clients, ceiling)`**,
 *   so on the 5-client Start Up Coach tier the ROSTER binds at 10/day, not the
 *   env's 40. Ignoring that overstates that tier's exposure ~4× — and it is the
 *   tier with the thinnest headroom, so the error would land exactly where it
 *   matters most.
 * - **An ATHLETE tier cannot reach the coach summary at all**, so its ceiling is 0.
 *   The endpoint is `POST /trainers/me/clients/:clientId/ai-summary` and it needs a
 *   trainer↔client relationship (`assertTrainerCanActForClient`); a Premium athlete
 *   has no `:clientId` they can act for. Gating this on `ai_access` alone — which is
 *   what the flag on the endpoint says — would charge Premium $7.20/mo for a route
 *   it cannot call, and Premium is the tier this analysis is most worried about.
 */
export function bindingCeiling(tier: Tier, endpoint: AiEndpoint): number {
  if (endpoint.perClientBounded) {
    if (tier.clientLimit == null) return 0;
    return Math.min(endpoint.dailyCeiling, 2 * tier.clientLimit);
  }
  return endpoint.dailyCeiling;
}

export type TierCost = {
  readonly tier: Tier;
  /** Net revenue after Apple + RevenueCat, USD/month. */
  readonly netRevenueUsd: number;
  /** Every reachable ceiling consumed every day for 30 days, USD/month. */
  readonly worstCaseAiUsd: number;
  /** Plausible engaged use, USD/month. */
  readonly typicalAiUsd: number;
  /** How much of the worst case rests on ESTIMATED unit costs. */
  readonly worstCaseEstimatedShare: number;
  readonly perEndpoint: readonly {
    readonly label: string;
    readonly ceiling: number;
    readonly perCallUsd: number;
    readonly worstCaseUsd: number;
    readonly measured: boolean;
  }[];
};

export function tierCost(
  tier: Tier,
  /**
   * Storefront commission. Defaults to {@link APPLE_COMMISSION}, which is Apple's
   * **standard 30 %** — the rate we can always be sure of.
   *
   * ⚠ Pass `SMALL_BUSINESS_APPLE_COMMISSION` (15 %) to see the upside if that
   * application is approved. It is NOT approved as of 2026-08-04, and even once
   * granted it lapses above $1M/yr, so it must never be a dependency. Pass
   * `WEB_RAIL_COMMISSION` for the Stripe rail, which does not scale with revenue —
   * its advantage over IAP is therefore widest at the default rate.
   */
  commission: number = APPLE_COMMISSION,
  /**
   * VAT deducted before commission. Defaults to {@link IAP_VAT_RATE} because the
   * default rail is Apple IAP, where Apple is the merchant of record and takes its
   * cut of the VAT-EXCLUSIVE price.
   *
   * ⚠ Pass {@link WEB_RAIL_VAT_RATE} alongside {@link WEB_RAIL_COMMISSION} for the
   * Stripe rail. Passing the web commission with the default VAT understates that
   * rail badly — VAT-inclusive pricing is the whole reason the two rails differ by
   * more than their commission spread.
   */
  vatRate: number = IAP_VAT_RATE,
  /** Recorded costs, used instead of an endpoint's estimate where present. */
  actuals: readonly UsageActual[] = [],
): TierCost {
  const gross = tier.priceMonthly * USD_PER_GBP;
  // ⚠ VAT comes off FIRST, then commission. Apple's proceeds are a share of the
  // net-of-VAT price, not of the shelf price — see `IAP_VAT_RATE`.
  const netOfVat = gross / (1 + vatRate);
  const netRevenueUsd = netOfVat * (1 - commission) * (1 - REVENUECAT_RATE);

  const perEndpoint = endpointsForTier(tier)
    // A zero ceiling means the tier cannot reach the endpoint (see
    // `bindingCeiling`), so it is dropped rather than listed at $0.00 — a row of
    // zeroes in the breakdown reads as "free", not "unreachable".
    .filter((endpoint) => bindingCeiling(tier, endpoint) > 0)
    .map((endpoint) => {
      const { usd: perCallUsd, measured } = unitCost(endpoint, actuals);
      const ceiling = bindingCeiling(tier, endpoint);
      return {
        label: endpoint.label,
        ceiling,
        perCallUsd,
        worstCaseUsd: perCallUsd * ceiling * DAYS,
        measured,
      };
    });

  const worstCaseAiUsd = perEndpoint.reduce(
    (sum, e) => sum + e.worstCaseUsd,
    0,
  );
  const estimatedPortion = perEndpoint
    .filter((e) => !e.measured)
    .reduce((sum, e) => sum + e.worstCaseUsd, 0);

  const typicalAiUsd = endpointsForTier(tier)
    .filter((endpoint) => bindingCeiling(tier, endpoint) > 0)
    .reduce(
      (sum, endpoint) =>
        sum +
        // Typical use is also capped by what binds — a 2-client coach cannot make
        // more summaries per day than they have clients to make them about.
        unitCost(endpoint, actuals).usd *
          Math.min(endpoint.typicalPerDay, bindingCeiling(tier, endpoint)) *
          DAYS,
      0,
    );

  return {
    tier,
    netRevenueUsd,
    worstCaseAiUsd,
    typicalAiUsd,
    worstCaseEstimatedShare:
      worstCaseAiUsd === 0 ? 0 : estimatedPortion / worstCaseAiUsd,
    perEndpoint,
  };
}

/**
 * The AI budget ceiling for a tier: {@link BUDGET_CAP_SHARE} of the net per
 * month of whichever cadence nets LESS (the annual plan, at a ~30 % discount).
 * One budget applies to every subscriber on a tier, so it must be safe on the
 * cheapest way to buy it. PER-103 sized Premium+'s $4.89 this way.
 */
export const BUDGET_CAP_SHARE = 0.4;

export function annualNetMonthlyUsd(
  tier: Tier,
  commission: number = APPLE_COMMISSION,
  vatRate: number = IAP_VAT_RATE,
): number | null {
  if (tier.priceYearly == null) return null;
  return (
    (((tier.priceYearly / 12) * USD_PER_GBP) / (1 + vatRate)) *
    (1 - commission) *
    (1 - REVENUECAT_RATE)
  );
}

export function budgetCeilingUsd(tier: Tier): number {
  const monthly = tierCost(tier).netRevenueUsd;
  const annual = annualNetMonthlyUsd(tier);
  const lowest = annual == null ? monthly : Math.min(monthly, annual);
  return BUDGET_CAP_SHARE * lowest;
}

export function fixedMonthlyTotalUsd(): number {
  return FIXED_MONTHLY_USD.reduce((sum, line) => sum + line.usd, 0);
}

/** Fixed cost amortised across `subscribers`, plus the marginal per-user slice. */
export function infraPerUserUsd(subscribers: number): number {
  if (subscribers <= 0) return Number.POSITIVE_INFINITY;
  return fixedMonthlyTotalUsd() / subscribers + MARGINAL_INFRA_USD_PER_USER;
}

// ─── Report ──────────────────────────────────────────────────────────────────

const SCALE_POINTS = [100, 1_000, 10_000] as const;

function usd(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return `$${n.toFixed(2)}`;
}

function pct(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return `${(n * 100).toFixed(0)}%`;
}

export function report(actuals: readonly UsageActual[] = []): string {
  const lines: string[] = [];
  const costOf = (tier: Tier) =>
    tierCost(tier, APPLE_COMMISSION, IAP_VAT_RATE, actuals);
  const measured = AI_ENDPOINTS.filter(
    (e) => unitCost(e, actuals).measured,
  ).length;

  lines.push("AI + infrastructure cost per subscriber");
  lines.push(
    `Assumptions: £1 = $${USD_PER_GBP} · UK VAT ${pct(IAP_VAT_RATE)} (Apple is merchant of record) · Apple ${pct(APPLE_COMMISSION)} · RevenueCat ${pct(REVENUECAT_RATE)} · ${DAYS}-day month`,
    `⚠ VAT comes off BEFORE commission and applies whether or not we are VAT registered — see IAP_VAT_RATE. The web rail is quoted at ${pct(WEB_RAIL_VAT_RATE)} VAT (we are MoR, below the threshold).`,
  );
  lines.push(
    `⚠ Only ${measured} of ${AI_ENDPOINTS.length} unit costs are MEASURED; the other ${AI_ENDPOINTS.length - measured} are derived from declared token profiles.`,
  );
  lines.push("");

  lines.push(
    "Tier                | £/mo   | net $/mo | worst AI | % of net | typical AI | % of net | est. share",
  );
  lines.push(
    "--------------------+--------+----------+----------+----------+------------+----------+-----------",
  );

  for (const tier of TIERS) {
    const cost = costOf(tier);
    const worstShare =
      cost.netRevenueUsd === 0 ? NaN : cost.worstCaseAiUsd / cost.netRevenueUsd;
    const typicalShare =
      cost.netRevenueUsd === 0 ? NaN : cost.typicalAiUsd / cost.netRevenueUsd;
    lines.push(
      [
        (tier.label + (tier.isActive ? "" : " (unlaunched)")).padEnd(19),
        `£${tier.priceMonthly.toFixed(2)}`.padStart(6),
        usd(cost.netRevenueUsd).padStart(8),
        usd(cost.worstCaseAiUsd).padStart(8),
        pct(worstShare).padStart(8),
        usd(cost.typicalAiUsd).padStart(10),
        pct(typicalShare).padStart(8),
        pct(cost.worstCaseEstimatedShare).padStart(10),
      ].join(" | "),
    );
  }

  // ⚠ The commission scenario, because growth itself changes it. Crossing $1M/yr
  // removes Small Business Program eligibility and Apple reverts 15 % → 30 %.
  // The web rail does not move, which is the whole argument for the split.
  lines.push("");
  lines.push(
    `Commission scenarios — net $/mo per tier (Apple ${pct(APPLE_COMMISSION)} assumed, ` +
      `${pct(SMALL_BUSINESS_APPLE_COMMISSION)} if Small Business is approved, ` +
      `web rail ${pct(WEB_RAIL_COMMISSION)} + no VAT always):`,
  );
  for (const tier of TIERS.filter((t) => t.priceMonthly > 0)) {
    const now = tierCost(tier).netRevenueUsd;
    const past = tierCost(tier, SMALL_BUSINESS_APPLE_COMMISSION).netRevenueUsd;
    // ⚠ The web rail gets BOTH overrides. We are the merchant of record there, so
    // below the VAT threshold no VAT is charged at all — passing the web commission
    // with the default IAP VAT would understate the rail by 17 % and hide the real
    // size of the split-rail advantage.
    const web = tierCost(
      tier,
      WEB_RAIL_COMMISSION,
      WEB_RAIL_VAT_RATE,
    ).netRevenueUsd;
    lines.push(
      `  ${tier.label.padEnd(20)} IAP @30% ${usd(now).padStart(8)}` +
        ` · IAP @15% ${usd(past).padStart(8)}` +
        ` · web ${usd(web).padStart(8)}`,
    );
  }

  lines.push("");
  lines.push(
    `AI budget ceiling — ${pct(BUDGET_CAP_SHARE)} of the lower of monthly and annual net per month (IAP @30%):`,
  );
  for (const tier of TIERS.filter((t) => t.aiAccess)) {
    const annual = annualNetMonthlyUsd(tier);
    lines.push(
      `  ${tier.label.padEnd(20)} monthly net ${usd(tierCost(tier).netRevenueUsd).padStart(8)}` +
        ` · annual net/mo ${usd(annual ?? NaN).padStart(8)}` +
        ` · ceiling ${usd(budgetCeilingUsd(tier)).padStart(7)}` +
        ` · typical ${usd(costOf(tier).typicalAiUsd).padStart(6)}`,
    );
  }

  lines.push("");
  lines.push(
    `Infrastructure — fixed ${usd(fixedMonthlyTotalUsd())}/mo + ${usd(MARGINAL_INFRA_USD_PER_USER)}/user marginal:`,
  );
  for (const point of SCALE_POINTS) {
    lines.push(
      `  ${String(point).padStart(6)} subscribers → ${usd(infraPerUserUsd(point))}/user/mo`,
    );
  }

  lines.push("");
  lines.push("Worst-case AI breakdown, by tier:");
  for (const tier of TIERS) {
    const cost = costOf(tier);
    if (cost.perEndpoint.length === 0) {
      lines.push(`  ${tier.label}: no AI endpoints reachable`);
      continue;
    }
    lines.push(`  ${tier.label}:`);
    for (const endpoint of [...cost.perEndpoint].sort(
      (a, b) => b.worstCaseUsd - a.worstCaseUsd,
    )) {
      lines.push(
        `    ${endpoint.label.padEnd(34)} ${String(endpoint.ceiling).padStart(3)}/day × ${usd(endpoint.perCallUsd)} = ${usd(endpoint.worstCaseUsd).padStart(7)}${endpoint.measured ? "  (measured)" : ""}`,
      );
    }
  }

  if (actuals.length > 0) {
    lines.push("");
    lines.push("Recorded averages per call (ai_usage_log):");
    for (const row of [...actuals].sort((a, b) =>
      a.endpoint.localeCompare(b.endpoint),
    )) {
      lines.push(
        `  ${row.endpoint.padEnd(44)} ${row.provider ?? "?"} ${row.model ?? "?"} · ${row.calls} calls · ${Math.round(row.inputTokens)} in / ${Math.round(row.outputTokens)} out · $${row.costUsd.toFixed(6)}`,
      );
    }
  }

  return lines.join("\n");
}

// `require.main` is undefined under vitest's ESM loader, so the report only prints
// when the file is executed directly.
if (typeof require !== "undefined" && require.main === module) {
  if (process.argv.includes("--usage")) {
    readUsageActuals()
      .then((actuals) => {
        console.log(report(actuals));
        if (actuals.length === 0) console.log("\nNo recorded costs yet.");
        process.exit(0);
      })
      .catch((error: unknown) => {
        console.error(error);
        process.exit(1);
      });
  } else {
    console.log(report());
  }
}
