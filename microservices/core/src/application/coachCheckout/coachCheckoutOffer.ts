import type { CoachTierId } from "@persistence/subscription-catalog";

/**
 * The web coach checkout (Brad, 9 Dec 2026): a coach signs up on the website,
 * pays by card through Stripe Checkout, and lands in the coach workspace. Pay
 * first: no trial and no free coach tier. Same prices as the app.
 */

/** `channel` stamped on every Session and subscription this rail creates. */
export const COACH_CHECKOUT_CHANNEL = "coach_web";

export const COACH_CADENCES = ["monthly", "annual"] as const;
export type CoachCadence = (typeof COACH_CADENCES)[number];

export function isCoachCadence(value: string): value is CoachCadence {
  return (COACH_CADENCES as readonly string[]).includes(value);
}

/** `user_subscriptions.billing_cycle` vocabulary for a cadence. */
export function coachBillingCycle(cadence: CoachCadence): "monthly" | "yearly" {
  return cadence === "annual" ? "yearly" : "monthly";
}

/** Stripe's 30-minute minimum, plus room to type a card. */
export const COACH_CHECKOUT_TTL_MS = 60 * 60 * 1000;

export type { CoachTierId };
