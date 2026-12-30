import type Stripe from "stripe";
import { SubscriptionRepository } from "../../repositories/subscriptionRepository";
import {
  readCurrentPeriodEnd,
  readUserIdFromMetadata,
  unixSecondsToDate,
} from "./_helpers";

/**
 * Handler for `customer.subscription.deleted` — Stripe fires this when
 * a subscription's billing period has fully elapsed after cancellation
 * (or on an immediate cancellation).
 *
 * What we write to `user_subscriptions`:
 *   - payment_status = "cancelled"
 *   - cancelled_at  = subscription.canceled_at, falling back to now()
 *                     (Stripe sometimes omits canceled_at on programmatic
 *                     cancel — the legacy did the same fallback).
 *   - expires_at    = subscription.ended_at, when Stripe actually ended the
 *                     plan. For a plan cancelled at its period end that is the
 *                     period boundary. For one ended early (cancelled for a
 *                     refund, or after the card kept failing) it is that
 *                     moment, not the end of a period that was refunded or
 *                     never paid. NOT cancelled_at, which is when the request
 *                     was made.
 *
 * What we do NOT write: profiles.subscription_id, profiles.role,
 * subscription_limits — the `update_subscription_limits_trigger` Postgres
 * trigger maintains those derived columns automatically AFTER our update.
 *
 * Mirrors legacy stripe-webhook lines 545-585.
 */
export async function handleSubscriptionDeleted(
  event: Stripe.Event,
): Promise<void> {
  const subscription = event.data.object as Stripe.Subscription;
  const userId = readUserIdFromMetadata(subscription);
  if (userId === null) {
    console.warn(
      `[stripe:subscription.deleted] ${subscription.id} missing supabase_user_id — skipping`,
    );
    return;
  }

  const repo = new SubscriptionRepository();
  const userSubscription = await repo.findByExternalId(subscription.id);
  if (userSubscription === null) {
    console.warn(
      `[stripe:subscription.deleted] no local row for external_subscription_id=${subscription.id} — out-of-band sub, skipping`,
    );
    return;
  }

  const cancelledAt = unixSecondsToDate(subscription.canceled_at) ?? new Date();
  // Stripe sets ended_at on every ended subscription; the period end and
  // cancelled_at only cover a payload without it.
  const expiresAt =
    unixSecondsToDate(subscription.ended_at) ??
    unixSecondsToDate(readCurrentPeriodEnd(subscription)) ??
    cancelledAt;

  await repo.updateById(userSubscription.id, {
    paymentStatus: "cancelled",
    cancelledAt,
    expiresAt,
  });
}
