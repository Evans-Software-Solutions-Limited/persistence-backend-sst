import Elysia from "elysia";

import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";

import type { SubscriptionTierName } from "../../entitlement/assertEntitlement";
import {
  fetchSubscriptionManagement,
  type SubscriptionManagement,
} from "../../revenuecat/revenueCatClient";
import { SubscriptionRepository } from "../../repositories/subscriptionRepository";

/**
 * A plan bought by card on the website (Stripe). It has no store page to
 * manage it on, so the coach website cancels it through
 * `POST /subscriptions/:id/cancel` with this `id`.
 */
export type WebPlan = {
  /** `user_subscriptions.id`, never the Stripe id. */
  id: string;
  /** End of the paid period: the next renewal, or the last day if `cancelled`. */
  periodEndsAt: string | null;
  /** Renewal is already off. */
  cancelled: boolean;
  /** The last payment failed, so there is no coach access until it's paid. */
  pastDue: boolean;
};

type ManagementResponse = {
  data: SubscriptionManagement | null;
  webPlan: WebPlan | null;
};

/**
 * GET /subscriptions/me/management — where the signed-in user manages their
 * own subscription (PER-217: the coach web's "Manage subscription" link).
 *
 * Reads RevenueCat v2 server-side (secret key) for the caller's OWN app user
 * id, which is their JWT subject; nothing in the request picks the user.
 * Returns `{ managementUrl, store }`, or `null` when there's no active
 * subscription with a link.
 *
 * Only for the plan the page shows: the user's live plan row must be a
 * RevenueCat mirror (`rc_<user>`), and the link must come from a RevenueCat
 * subscription whose entitlement maps to that plan's tier. A plan from a
 * voucher, founding grant or Stripe returns `null` without calling
 * RevenueCat, so a granted coach plan never links to an unrelated athlete
 * subscription.
 *
 * A Stripe plan is described in `webPlan` instead. It sits beside `data`, not
 * inside it, because a page loaded before this existed treats any `data` as a
 * store link.
 *
 * Read-only. A RevenueCat failure (timeout, non-2xx, missing config) logs and
 * returns `null`, so the page falls back to its plans link. A failed plan read
 * is a 500: answering `null` would tell someone paying by card that there is
 * nothing to cancel.
 */
export const subscriptionsManagementHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .get(
    "/subscriptions/me/management",
    async (
      ctx,
    ): Promise<ManagementResponse | { code: string; error: string }> => {
      const { sub: userId } = getUser(ctx);
      const failed = (err: unknown) =>
        console.warn(
          `[subscriptions:management] read failed for user=${userId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      let plan;
      try {
        plan = await new SubscriptionRepository().findLivePlanSource(userId);
      } catch (err) {
        failed(err);
        ctx.set.status = 500;
        return {
          code: "subscription_load_failed",
          error: "Failed to load subscription state",
        };
      }
      try {
        if (plan?.externalSubscriptionId?.startsWith("sub_")) {
          return {
            data: null,
            webPlan: {
              id: plan.id,
              periodEndsAt: plan.expiresAt?.toISOString() ?? null,
              cancelled: plan.cancelledAt !== null,
              pastDue: plan.paymentStatus === "past_due",
            },
          };
        }
        if (plan?.externalSubscriptionId !== `rc_${userId}`) {
          return { data: null, webPlan: null };
        }
        return {
          data: await fetchSubscriptionManagement(
            userId,
            plan.tierName as SubscriptionTierName,
          ),
          webPlan: null,
        };
      } catch (err) {
        failed(err);
        return { data: null, webPlan: null };
      }
    },
  );
