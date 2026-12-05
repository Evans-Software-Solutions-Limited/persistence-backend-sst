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
 * Read-only and never fatal: a RevenueCat failure (timeout, non-2xx, missing
 * config) logs and returns `null`, so the page falls back to its plans link
 * instead of breaking.
 */
export const subscriptionsManagementHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .get(
    "/subscriptions/me/management",
    async (ctx): Promise<{ data: SubscriptionManagement | null }> => {
      const { sub: userId } = getUser(ctx);
      try {
        const plan = await new SubscriptionRepository().findLivePlanSource(
          userId,
        );
        if (plan?.externalSubscriptionId !== `rc_${userId}`) {
          return { data: null };
        }
        return {
          data: await fetchSubscriptionManagement(
            userId,
            plan.tierName as SubscriptionTierName,
          ),
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(
          `[subscriptions:management] read failed for user=${userId}: ${message}`,
        );
        return { data: null };
      }
    },
  );
