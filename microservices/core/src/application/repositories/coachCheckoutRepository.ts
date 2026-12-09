import { and, eq, sql } from "drizzle-orm";
import {
  profiles,
  subscriptionTiers,
  userSubscriptions,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { hasActiveCoachSubscription } from "../entitlement/coachSubscriptionGuard";
import {
  liveSubscriptionFilter,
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
   * Another live paid plan (a web subscription, founding or voucher grant).
   * Its row would hold the one-live-row index, so the new coach row could not
   * be written and the coach would pay for access the API never grants.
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

export class CoachCheckoutRepository {
  /**
   * May this account start a coach subscription? Checked in the order a buyer
   * can act on: the store subscription first (change plan in the app), then
   * an existing coach plan, then any other live plan.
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
    if (
      await new SubscriptionRepository().findLiveStoreSubscription(accountId)
    ) {
      return "store_subscription";
    }
    if (await hasActiveCoachSubscription(accountId)) return "already_coach";
    const [live] = await db
      .select({ id: userSubscriptions.id })
      .from(userSubscriptions)
      .where(
        and(
          eq(userSubscriptions.userId, accountId),
          liveSubscriptionFilter(),
          sql`${userSubscriptions.tierName} <> 'free'`,
        ),
      )
      .limit(1);
    return live ? "active_subscription" : null;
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
