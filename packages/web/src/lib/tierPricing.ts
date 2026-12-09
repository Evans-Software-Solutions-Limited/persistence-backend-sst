import type { TierPricing } from "@persistence/subscription-catalog";

type TierPriceWire = {
  tierName: string;
  priceMonthly: number;
  priceYearly: number | null;
};

/**
 * Live prices from the server catalogue (`GET /subscription-tiers`), keyed by
 * tier id. The pricing page and the web coach sign-up both show these, and
 * the coach checkout charges from the same rows.
 */
export async function fetchLiveTierPricing(): Promise<
  Readonly<Record<string, TierPricing>>
> {
  const baseUrl = (import.meta.env.VITE_CORE_API_URL ?? "").replace(/\/$/, "");
  const response = await fetch(`${baseUrl}/subscription-tiers`);
  if (!response.ok) throw new Error("Unable to load live subscription prices");
  const body = (await response.json()) as { data?: TierPriceWire[] };
  const pricing: Record<string, TierPricing> = {};
  for (const tier of body.data ?? []) {
    if (
      typeof tier.tierName !== "string" ||
      !Number.isFinite(tier.priceMonthly) ||
      (tier.priceYearly !== null && !Number.isFinite(tier.priceYearly))
    ) {
      continue;
    }
    pricing[tier.tierName] = {
      monthly: tier.priceMonthly,
      annual: tier.priceYearly,
      monthlySource: "api",
      annualSource: "api",
    };
  }
  return pricing;
}
