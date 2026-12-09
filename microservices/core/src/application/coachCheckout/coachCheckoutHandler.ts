import Elysia, { t } from "elysia";
import { randomUUID } from "node:crypto";
import { isCoachTierId } from "@persistence/subscription-catalog";
import { getAuthUser } from "@persistence/api-utils/auth/supabaseAuth";
import { getAuthUserIdentity } from "../account/supabaseAdminClient";
import { getStripe } from "../stripe/stripeClient";
import { clientIp, rateLimitExceeded } from "../leads/rateLimit";
import { CoachCheckoutRepository } from "../repositories/coachCheckoutRepository";
import { hasActiveCoachSubscription } from "../entitlement/coachSubscriptionGuard";
import { webOrigin } from "../../shared/webOrigin";
import { resolveCoachPrice } from "./coachCheckoutPrices";
import {
  COACH_CHECKOUT_CHANNEL,
  COACH_CHECKOUT_TTL_MS,
  coachBillingCycle,
  isCoachCadence,
} from "./coachCheckoutOffer";

/**
 * The web coach checkout (Brad, 9 Dec 2026). A signed-in, email-verified
 * account buys one of the four coach plans by card through Stripe Checkout.
 *
 * Shape mirrors `blc/blcCheckoutHandler.ts`, minus the code, honeypot and
 * Turnstile: this route is only reached from the signed-in coach sign-up, and
 * it is limited per account as well as per IP.
 *
 * ─── Who decides what ───
 *
 * The TIER and PRICE come from the server catalogue (`subscription_tiers`):
 * the request names a coach tier id and a cadence, nothing else. Stripe owns
 * the payment. ACCESS comes afterwards from the existing webhook:
 * `customer.subscription.created` writes `user_subscriptions` from
 * `subscription_data.metadata`, and the table's role trigger makes the account
 * a coach. The workspace's own check stays `hasActiveCoachSubscription`.
 *
 * ─── Refusals (409 unless noted) ───
 *
 *  - `store_subscription`: a live App Store / Google Play plan. Change plan in
 *    the app; a second, web, subscription would bill twice.
 *  - `already_coach`: already on an active coach plan.
 *  - `active_subscription`: another live paid plan holds the account's one
 *    live row, so the coach row could not be written.
 *  - `account_ineligible` (403): deleted or admin account.
 *  - `email_not_verified` (403), `invalid_tier` / `invalid_cadence` (400),
 *    `rate_limited` (429), `plan_unavailable` / `unavailable` (503).
 */

const RATE_WINDOW_MS = 60_000;
const CHECKOUT_IP_LIMIT = 10;
const CHECKOUT_ACCOUNT_LIMIT = 5;
const STATUS_RATE_LIMIT = 120;

/** Status vocabulary, derived from the Stripe Session's own `status`. */
export type CoachCheckoutStatus = "open" | "completed" | "expired";

function isStripeNotFound(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const { statusCode, code } = err as { statusCode?: unknown; code?: unknown };
  return statusCode === 404 || code === "resource_missing";
}

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

export const coachCheckoutHandler = new Elysia()
  .post(
    "/coach-checkout",
    async (ctx) => {
      const ip = clientIp(ctx.headers["x-forwarded-for"]);
      if (
        rateLimitExceeded(
          `coach-checkout:${ip}`,
          CHECKOUT_IP_LIMIT,
          RATE_WINDOW_MS,
        )
      ) {
        ctx.set.status = 429;
        return { ok: false as const, error: "rate_limited" as const };
      }

      const user = await getAuthUser(ctx.headers.authorization);
      if (!user) {
        ctx.set.status = 401;
        return { ok: false as const, error: "auth_required" as const };
      }
      if (
        rateLimitExceeded(
          `coach-checkout-account:${user.sub}`,
          CHECKOUT_ACCOUNT_LIMIT,
          RATE_WINDOW_MS,
        )
      ) {
        ctx.set.status = 429;
        return { ok: false as const, error: "rate_limited" as const };
      }

      let identity;
      try {
        identity = await getAuthUserIdentity(user.sub);
      } catch {
        ctx.set.status = 503;
        return { ok: false as const, error: "unavailable" as const };
      }
      if (!identity.email || !identity.emailConfirmedAt) {
        ctx.set.status = 403;
        return { ok: false as const, error: "email_not_verified" as const };
      }

      if (!isCoachTierId(ctx.body.tier)) {
        ctx.set.status = 400;
        return { ok: false as const, error: "invalid_tier" as const };
      }
      if (!isCoachCadence(ctx.body.cadence)) {
        ctx.set.status = 400;
        return { ok: false as const, error: "invalid_cadence" as const };
      }
      const cadence = ctx.body.cadence;

      const repo = new CoachCheckoutRepository();
      const refusal = await repo.eligibility(user.sub);
      if (refusal) {
        ctx.set.status = refusal === "account_ineligible" ? 403 : 409;
        return { ok: false as const, error: refusal };
      }

      const tier = await repo.findCoachTier(ctx.body.tier);
      if (!tier) {
        // A coach id the catalogue does not sell right now (inactive row).
        ctx.set.status = 400;
        return { ok: false as const, error: "invalid_tier" as const };
      }

      let price;
      try {
        price = await resolveCoachPrice(tier, cadence);
      } catch (err) {
        console.error(
          `[coach:checkout] price not usable: ${errorMessage(err)}`,
        );
        ctx.set.status = 503;
        return { ok: false as const, error: "plan_unavailable" as const };
      }

      const attemptId = ctx.body.attempt_id ?? randomUUID();
      const billingCycle = coachBillingCycle(cadence);
      let session;
      try {
        session = await getStripe().checkout.sessions.create(
          {
            mode: "subscription",
            // Pinned, as at every other Stripe call site: a delayed method
            // would complete `unpaid` and settle later.
            payment_method_types: ["card"],
            customer_email: identity.email,
            client_reference_id: user.sub,
            line_items: [{ price: price.priceId, quantity: 1 }],
            success_url: `${webOrigin()}/coach/join/done?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${webOrigin()}/coach/join?cancelled=1`,
            expires_at:
              Math.ceil((Date.now() + COACH_CHECKOUT_TTL_MS) / 1000) + 60,
            // What `customer.subscription.created` reads to build the
            // `user_subscriptions` row.
            subscription_data: {
              metadata: {
                supabase_user_id: user.sub,
                tier_name: tier.tierName,
                billing_cycle: billingCycle,
                cadence,
                channel: COACH_CHECKOUT_CHANNEL,
              },
            },
            // What the status endpoint reads.
            metadata: {
              channel: COACH_CHECKOUT_CHANNEL,
              supabase_user_id: user.sub,
              tier: tier.tierName,
              cadence,
            },
          },
          {
            idempotencyKey: `coach-checkout:${user.sub}:${tier.tierName}:${cadence}:${attemptId}`,
          },
        );
      } catch (err) {
        console.error(
          `[coach:checkout] Stripe session create failed: ${errorMessage(err)}`,
        );
        ctx.set.status = 503;
        return { ok: false as const, error: "unavailable" as const };
      }
      if (!session.url) {
        console.error("[coach:checkout] Stripe returned a session with no url");
        ctx.set.status = 503;
        return { ok: false as const, error: "unavailable" as const };
      }
      return { ok: true as const, url: session.url };
    },
    {
      body: t.Object({
        tier: t.String({ maxLength: 40 }),
        cadence: t.String({ maxLength: 16 }),
        /** One per Pay press, so a double click makes one Session. */
        attempt_id: t.Optional(t.String({ maxLength: 100 })),
      }),
      detail: {
        description:
          "Authenticated — start a coach plan subscription (Stripe Checkout) for the signed-in account.",
        tags: ["Coach checkout"],
      },
    },
  )
  .get(
    "/coach-checkout/:sessionId/status",
    async (ctx) => {
      ctx.set.headers["cache-control"] = "no-store";
      const ip = clientIp(ctx.headers["x-forwarded-for"]);
      if (
        rateLimitExceeded(
          `coach-checkout-status:${ip}`,
          STATUS_RATE_LIMIT,
          RATE_WINDOW_MS,
        )
      ) {
        ctx.set.status = 429;
        return { ok: false as const, error: "rate_limited" as const };
      }
      const user = await getAuthUser(ctx.headers.authorization);
      if (!user) {
        ctx.set.status = 401;
        return { ok: false as const, error: "auth_required" as const };
      }

      let session;
      try {
        session = await getStripe().checkout.sessions.retrieve(
          ctx.params.sessionId,
        );
      } catch (err) {
        if (isStripeNotFound(err)) {
          ctx.set.status = 404;
          return { ok: false as const, error: "not_found" as const };
        }
        ctx.set.status = 503;
        return { ok: false as const, error: "unavailable" as const };
      }
      // Only this rail's Sessions, and only the caller's own.
      if (
        session.metadata?.channel !== COACH_CHECKOUT_CHANNEL ||
        session.metadata?.supabase_user_id !== user.sub
      ) {
        ctx.set.status = 404;
        return { ok: false as const, error: "not_found" as const };
      }

      const status: CoachCheckoutStatus =
        session.status === "complete"
          ? "completed"
          : session.status === "expired"
            ? "expired"
            : "open";
      // The same check every coach workspace route makes.
      const accessReady =
        status === "completed" && (await hasActiveCoachSubscription(user.sub));
      return {
        ok: true as const,
        data: {
          status,
          tier: session.metadata?.tier ?? null,
          cadence: session.metadata?.cadence ?? null,
          accessReady,
        },
      };
    },
    {
      params: t.Object({ sessionId: t.String({ maxLength: 200 }) }),
      detail: {
        description:
          "Authenticated — poll the caller's coach checkout until the coach plan is live.",
        tags: ["Coach checkout"],
      },
    },
  );
