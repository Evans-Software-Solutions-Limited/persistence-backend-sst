import { getStripe } from "../stripe/stripeClient";
import type { CoachTierRow } from "../repositories/coachCheckoutRepository";
import type { CoachCadence } from "./coachCheckoutOffer";

/**
 * Which Stripe Price a coach checkout charges, from the server catalogue.
 *
 * The Price id is `subscription_tiers.stripe_price_id_monthly|yearly` (the
 * same columns `subscription.updated` maps a Price back to a tier with). The
 * id is only USED once Stripe confirms the Price is active, recurring at the
 * cadence's interval, in the tier's currency, and for exactly the tier's
 * `price_monthly|price_yearly` — the app's price. A column pointed at the
 * wrong Price is refused rather than silently sold.
 *
 * Fail closed: anything missing or mismatched throws `CoachPriceError`, which
 * the route turns into 503 `plan_unavailable`. The buyer did nothing wrong.
 */
export class CoachPriceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CoachPriceError";
  }
}

/** "18.99" → 1899. Null for anything that is not a non-negative amount. */
export function toMinorUnits(amount: string | null): number | null {
  if (amount === null) return null;
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100);
}

export interface VerifiedCoachPrice {
  priceId: string;
  amountMinor: number;
  currency: string;
}

export async function resolveCoachPrice(
  tier: CoachTierRow,
  cadence: CoachCadence,
): Promise<VerifiedCoachPrice> {
  const annual = cadence === "annual";
  const priceId = annual ? tier.stripePriceIdYearly : tier.stripePriceIdMonthly;
  const amountMinor = toMinorUnits(
    annual ? tier.priceYearly : tier.priceMonthly,
  );
  const currency = (tier.currency ?? "GBP").toLowerCase();
  const interval = annual ? "year" : "month";
  const label = `${tier.tierName}/${cadence}`;

  if (!priceId) {
    throw new CoachPriceError(`${label} has no Stripe Price id`);
  }
  if (amountMinor === null) {
    throw new CoachPriceError(`${label} has no catalogue price`);
  }

  // Any Stripe error (unknown id, outage) propagates and is a 503 too.
  const price = await getStripe().prices.retrieve(priceId);
  const problems: string[] = [];
  if (!price.active) problems.push("inactive");
  if (price.unit_amount !== amountMinor) {
    problems.push(`${price.unit_amount} minor units, expected ${amountMinor}`);
  }
  if (price.currency !== currency) {
    problems.push(`currency ${price.currency}, expected ${currency}`);
  }
  if (price.recurring?.interval !== interval) {
    problems.push(
      `recurs every ${price.recurring?.interval ?? "never"}, expected ${interval}`,
    );
  } else if ((price.recurring.interval_count ?? 1) !== 1) {
    problems.push(`interval_count ${price.recurring.interval_count}`);
  }
  if (problems.length > 0) {
    throw new CoachPriceError(
      `${label} Price ${priceId}: ${problems.join("; ")}`,
    );
  }
  return { priceId, amountMinor, currency };
}
