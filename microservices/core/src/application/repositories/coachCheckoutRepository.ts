import { and, eq, inArray, sql } from "drizzle-orm";
import {
  profiles,
  subscriptionTiers,
  userSubscriptions,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { hasActiveCoachSubscription } from "../entitlement/coachSubscriptionGuard";
import {
  LIVE_SUBSCRIPTION_STATUSES,
  SubscriptionRepository,
} from "./subscriptionRepository";

/**
 * The database questions the web coach checkout asks.
 *
 * There is no coach-checkout table. The rail is a Stripe subscription; the
 * `user_subscriptions` row is created by the existing
 * `customer.subscription.created` handler from the subscription's metadata,
 * and the `update_subscription_limits_trigger` on that table turns a coach
 * catalogue tier (`is_trainer_tier`) into `profiles.role = 'personal_trainer'`
 * — the same path an in-app (RevenueCat) coach purchase takes.
 */
export type CoachCheckoutRefusal =
  /** No profile, soft-deleted, or an admin account. */
  | "account_ineligible"
  /** A live App Store / Google Play subscription: change plan in the app. */
  | "store_subscription"
  /** Already on an active coach plan. */
  | "already_coach"
  /**
   * Another row holds the one-live-row index slot (a web subscription, a live
   * grant, or a Stripe row whose renewal is late), so the new coach row could
   * not be written and the coach would pay for access the API never grants.
   */
  | "active_subscription";

/** One coach catalogue row, as the checkout needs it. */
export interface CoachTierRow {
  tierName: string;
  displayName: string;
  priceMonthly: string;
  priceYearly: string | null;
  currency: string | null;
  stripePriceIdMonthly: string | null;
  stripePriceIdYearly: string | null;
}

/**
 * Prepaid grants that never renew: a founding / admin grant and a business
 * voucher. Once their `expires_at` has passed they give no access, but
 * nothing moves them off a live `payment_status`, so they keep holding the
 * one-live-row index slot.
 */
const PREPAID_GRANT_SOURCES = ["administrative_grant", "business_voucher"];

export class CoachCheckoutRepository {
  /**
   * May this account start a coach subscription?
   *
   * Judged on the `user_subscriptions_active_unique` predicate itself (a
   * live `payment_status`, whatever its `expires_at` or tier), because that
   * index is what decides whether `customer.subscription.created` can write
   * the coach row. A row it would collide with is a refusal BEFORE Stripe
   * takes payment; otherwise the coach is billed and never let in.
   *
   * First, lapsed prepaid grants are moved to `expired` (as
   * `SubscriptionRepository.expireLapsedBusinessVouchers` does for vouchers):
   * they already give no access, so this changes nothing the account has and
   * lets a lapsed founding member buy. A lapsed Stripe or store row is NOT
   * touched: its renewal may only be late, and marking it terminal would
   * block that renewal. It is refused instead.
   *
   * Then, in the order a buyer can act on: a store subscription (change plan
   * in the app), an existing coach plan, any other row in the slot.
   */
  async eligibility(accountId: string): Promise<CoachCheckoutRefusal | null> {
    const db = getDb();
    const [profile] = await db
      .select({ role: profiles.role, deletedAt: profiles.deletedAt })
      .from(profiles)
      .where(eq(profiles.id, accountId))
      .limit(1);
    if (!profile || profile.deletedAt || profile.role === "admin") {
      return "account_ineligible";
    }

    const subscriptions = new SubscriptionRepository();
    const holding = await subscriptions.withUserSubscriptionLock(
      accountId,
      async (transaction) => {
        await transaction
          .update(userSubscriptions)
          .set({ paymentStatus: "expired", updatedAt: new Date() })
          .where(
            and(
              eq(userSubscriptions.userId, accountId),
              inArray(userSubscriptions.paymentStatus, [
                ...LIVE_SUBSCRIPTION_STATUSES,
              ]),
              sql`${userSubscriptions.expiresAt} <= NOW()`,
              inArray(
                sql<string>`${userSubscriptions.metadata}->>'source'`,
                PREPAID_GRANT_SOURCES,
              ),
            ),
          );
        return transaction
          .select({
            externalSubscriptionId: userSubscriptions.externalSubscriptionId,
          })
          .from(userSubscriptions)
          .where(
            and(
              eq(userSubscriptions.userId, accountId),
              // Exactly the active-unique index predicate.
              inArray(userSubscriptions.paymentStatus, [
                ...LIVE_SUBSCRIPTION_STATUSES,
              ]),
            ),
          );
      },
    );

    if (holding.some((row) => row.externalSubscriptionId?.startsWith("rc_"))) {
      return "store_subscription";
    }
    if (await hasActiveCoachSubscription(accountId)) return "already_coach";
    return holding.length > 0 ? "active_subscription" : null;
  }

  /**
   * The ACTIVE coach catalogue row for `tierName`, or null. A consumer tier,
   * a retired tier or an unknown name all answer null: the server catalogue,
   * not the request, decides what is sold.
   */
  async findCoachTier(tierName: string): Promise<CoachTierRow | null> {
    const [row] = await getDb()
      .select({
        tierName: subscriptionTiers.tierName,
        displayName: subscriptionTiers.displayName,
        priceMonthly: subscriptionTiers.priceMonthly,
        priceYearly: subscriptionTiers.priceYearly,
        currency: subscriptionTiers.currency,
        stripePriceIdMonthly: subscriptionTiers.stripePriceIdMonthly,
        stripePriceIdYearly: subscriptionTiers.stripePriceIdYearly,
      })
      .from(subscriptionTiers)
      .where(
        and(
          eq(subscriptionTiers.tierName, tierName),
          eq(subscriptionTiers.isTrainerTier, true),
          eq(subscriptionTiers.isActive, true),
        ),
      )
      .limit(1);
    return row ?? null;
  }
}
