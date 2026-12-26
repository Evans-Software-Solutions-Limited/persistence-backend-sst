import Elysia, { t } from "elysia";
import type Stripe from "stripe";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";

import { SubscriptionRepository } from "../../repositories/subscriptionRepository";
import { getStripe } from "../../stripe/stripeClient";
import { deriveCancelBaseKey, opKey } from "../../stripe/stripeIdempotency";
import { errorMessage } from "../../../shared/errorMessage";
import { withErrorDetail } from "../../../shared/stage";

/**
 * POST /subscriptions/:id/cancel — cancel a subscription either at the
 * end of the current billing period (default) or immediately.
 *
 *   - `:id` is the local `user_subscriptions.id` UUID (NOT the Stripe
 *     `sub_…` id). Path-param-only — no auto-find of "the user's active
 *     sub" like legacy supported. Mobile sends the UUID it already
 *     knows about (Brad Q11 sign-off).
 *   - Scoped to the authenticated user via `findByIdForUser`. A
 *     mismatched id (wrong user OR nonexistent) returns 404 without
 *     leaking which case applied.
 *   - `cancel_immediately = false` (default): Stripe-side
 *     `cancel_at_period_end: true`. Local `payment_status` is
 *     preserved (the user keeps paid access until the period elapses);
 *     `cancelled_at` is stamped now; `expires_at` is updated to the
 *     period end from Stripe truth.
 *   - `cancel_immediately = true`: Stripe-side
 *     `subscriptions.cancel()`. Local `payment_status` flips to
 *     `cancelled` immediately. `expires_at` is set to the
 *     Stripe-returned `canceled_at` (falling back to now if Stripe
 *     omitted it).
 *   - Already-cancelled rows return 400 — no-op semantics rather than
 *     an idempotent success because the legacy mobile relies on the
 *     400 to swap UI state.
 *
 * Like the create endpoint, this writes ONLY to `user_subscriptions`.
 * The DB trigger `update_subscription_limits_trigger` propagates
 * `profiles.subscription_id`, `profiles.role`, and
 * `subscription_limits.*` automatically. The webhook handler
 * (`subscriptionDeleted`) will also fire on the immediate-cancel
 * branch — its handler is idempotent w/r/t row state thanks to PR #69
 * sweep #3, so a double-update is safe.
 */

type CancelSuccess = {
  success: true;
  cancelled_at: string;
  subscription_ends_at: string;
  message: string;
};

type CancelError = { code: string; error: string };

function unixToIso(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined || seconds === 0) return null;
  return new Date(seconds * 1000).toISOString();
}

/**
 * Detect Stripe errors that mean "the subscription is already cancelled
 * or deleted on Stripe's side" — i.e. our previous attempt succeeded
 * server-side but couldn't commit the local-row update (Neon hiccup,
 * etc.) and the caller is retrying us.
 *
 * Treating these as success closes the retry-loop trap the cancel
 * handler would otherwise have: without this, a partial-failure retry
 * would re-call `stripe.subscriptions.cancel()` against the already-
 * dead sub, Stripe would throw `resource_missing`, and our catch would
 * map that to 502 — masking a Stripe success as an upstream error
 * until the `customer.subscription.deleted` webhook eventually fixed
 * the local row (Inspector Brad PR #70 sweep #5 medium-severity find).
 *
 * Mirrors `eventHandlers/subscriptionUpdated.ts:isAlreadyCanceledError`
 * verbatim — the two helpers MUST stay in lockstep so retries from
 * either path behave identically.
 */
function isAlreadyCanceledError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code =
    (err as { code?: unknown }).code ??
    (err as { raw?: { code?: unknown } }).raw?.code;
  if (code === "resource_missing") return true;
  const message = errorMessage(err);
  return /already\s+cancell?ed|has been cancell?ed/i.test(message);
}

export const subscriptionsCancelHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .post(
    "/subscriptions/:id/cancel",
    async (ctx): Promise<CancelSuccess | CancelError> => {
      const { sub: userId } = getUser(ctx);
      const subscriptionId = ctx.params.id;
      const cancelImmediately = ctx.body.cancel_immediately ?? false;

      // Idempotency base key (spec 17 / Phase A): a retried cancel must not
      // re-issue a second Stripe mutation. Keyed on the local sub id + mode
      // so a genuine mode flip (period-end → immediate) stays distinct.
      const idempotencyBaseKey = deriveCancelBaseKey({
        clientKey: ctx.body.idempotency_key,
        userId,
        localSubscriptionId: subscriptionId,
        cancelImmediately,
      });

      const subRepo = new SubscriptionRepository();
      const subscription = await subRepo.findByIdForUser(
        subscriptionId,
        userId,
      );
      if (subscription === null) {
        // 404 covers both "doesn't exist" and "exists but belongs to
        // another user" — never disclose which.
        ctx.set.status = 404;
        return {
          code: "subscription_not_found",
          error: "Subscription not found",
        };
      }

      if (subscription.metadata?.source === "business_voucher") {
        ctx.set.status = 409;
        return {
          code: "subscription_prepaid_no_renewal",
          error:
            "This prepaid business membership does not renew. Contact support to change access.",
        };
      }

      // Match both UK + US spellings — local rows can carry either,
      // depending on whether they were written by handler code (UK) vs.
      // an inbound Stripe event with US-spelled status passed through
      // (US). The create handler's REINSTATEMENT_STATUSES already accepts
      // both spellings; this check has to as well or a `canceled` row
      // would fall through and we'd issue a fresh
      // `stripe.subscriptions.cancel()` against a sub Stripe already
      // considers canceled, surfacing as a 502 to the caller rather than
      // the friendly 400 (Inspector Brad PR #70 low-severity find).
      if (
        subscription.paymentStatus === "cancelled" ||
        subscription.paymentStatus === "canceled"
      ) {
        ctx.set.status = 400;
        return {
          code: "subscription_already_cancelled",
          error: "Subscription is already cancelled",
        };
      }

      // Refuse cancels on mid-change-of-tier rows. The row's
      // externalSubscriptionId is the NEW sub from the in-flight change,
      // while `metadata.old_stripe_subscription_id` points at the ORIGINAL
      // sub which is still active on Stripe. Cancelling only the new sub
      // here would leave the original silently billing — the follow-up
      // `subscription.updated` webhook for the new sub arriving with
      // `status: canceled` doesn't trigger either the active/trialing
      // cancel-old branch or the incomplete_expired rollback branch in
      // `subscriptionUpdated.ts`, so the marker is preserved and the
      // original is never cancelled (Inspector Brad PR #70 sweep #3
      // high-severity find). Mirrors the change-path's chained-change
      // 409 guard. Window is bounded by Stripe's ~23h auto-transition
      // of incomplete subs to incomplete_expired, after which the inbound
      // webhook rolls the row back to a clean state and a fresh cancel
      // can proceed.
      const existingMeta =
        (subscription.metadata as Record<string, unknown> | null) ?? {};
      const inFlightOldMarker = existingMeta.old_stripe_subscription_id;
      if (
        typeof inFlightOldMarker === "string" &&
        inFlightOldMarker.length > 0
      ) {
        console.warn(
          `[subscriptions:cancel] refusing cancel for user_subscriptions.id=${subscription.id}: in-flight old_stripe_subscription_id=${inFlightOldMarker} (previous change not yet webhook-resolved)`,
        );
        ctx.set.status = 409;
        return {
          code: "subscription_change_pending",
          error:
            "A previous subscription change is still being processed. Please wait a few minutes and try again.",
        };
      }

      const stripeSubscriptionId = subscription.externalSubscriptionId;
      if (
        typeof stripeSubscriptionId !== "string" ||
        stripeSubscriptionId.length === 0
      ) {
        // Local row predates the Stripe integration, or was created
        // out-of-band without a Stripe pointer. Can't issue any Stripe
        // call — surface as 404 (the row exists but the Stripe side
        // doesn't), keeping the response shape consistent with the
        // other "no actionable subscription" branches.
        ctx.set.status = 404;
        return {
          code: "subscription_cancel_failed",
          error: "Stripe subscription id not found on this row",
        };
      }

      const stripe = getStripe();

      // Track when the cancellation request was made (this is the
      // `cancelled_at` we write — distinct from when access actually
      // expires, which is `expires_at`).
      const cancelledAt = new Date();

      let endsAt: Date;
      let nextPaymentStatus: string;

      if (cancelImmediately) {
        let cancelled: Stripe.Subscription | null = null;
        try {
          // Cast as in eventHandlers/subscriptionUpdated.ts — Stripe SDK
          // v22 wraps the response in `Stripe.Response<T>` which TS
          // refuses to index, but the runtime payload IS a Subscription.
          cancelled = (await stripe.subscriptions.cancel(
            stripeSubscriptionId,
            undefined,
            { idempotencyKey: opKey(idempotencyBaseKey, "sub-cancel") },
          )) as unknown as Stripe.Subscription;
        } catch (err) {
          if (isAlreadyCanceledError(err)) {
            // Stripe already cancelled this sub on a prior attempt that
            // couldn't commit the local-row update. Treat as success and
            // proceed to bring the local row in sync — same idempotent-
            // recovery pattern as eventHandlers/subscriptionUpdated.ts's
            // cancelOldSubscriptionWithRetry (Inspector Brad PR #70
            // sweep #5).
            console.log(
              `[subscriptions:cancel] ${stripeSubscriptionId} already cancelled on Stripe — treating retry as success and updating local row`,
            );
            // `cancelled` stays null; the canceledAt fallback below
            // stamps `cancelledAt` (now) for endsAt, matching what we'd
            // get if Stripe returned a sub with no canceled_at.
          } else {
            const message = errorMessage(err);
            console.error(
              `[subscriptions:cancel] stripe.subscriptions.cancel failed for ${stripeSubscriptionId}: ${message}`,
            );
            ctx.set.status = 502;
            return {
              code: "subscription_cancel_failed",
              error: withErrorDetail("Failed to cancel subscription", message),
            };
          }
        }
        const canceledAtSeconds = cancelled?.canceled_at;
        endsAt =
          typeof canceledAtSeconds === "number" && canceledAtSeconds > 0
            ? new Date(canceledAtSeconds * 1000)
            : cancelledAt;
        nextPaymentStatus = "cancelled";
      } else {
        let updated: Stripe.Subscription | null = null;
        try {
          updated = (await stripe.subscriptions.update(
            stripeSubscriptionId,
            { cancel_at_period_end: true },
            { idempotencyKey: opKey(idempotencyBaseKey, "sub-update") },
          )) as unknown as Stripe.Subscription;
        } catch (err) {
          if (isAlreadyCanceledError(err)) {
            // Cross-mode retry recovery: a previous `cancel_immediately:
            // true` attempt succeeded on Stripe but couldn't commit the
            // local-row update, and the caller is now retrying with the
            // default `cancel_immediately: false` body. Stripe rejects
            // `subscriptions.update(canceled, { cancel_at_period_end:
            // true })` with `resource_missing` — but the user's intent
            // ("I want to be unsubscribed") was already fully realised
            // by the original Stripe cancel. Treat it as success and
            // write the local row as `cancelled` immediately (NOT
            // preserving paymentStatus="active" like the normal period-
            // end path would — the underlying Stripe sub is permanently
            // dead, there's no grace period left to honour).
            //
            // Mirror of the immediate-cancel branch's recovery added in
            // sweep #5 (Inspector Brad PR #70 sweep #6).
            console.log(
              `[subscriptions:cancel] ${stripeSubscriptionId} already cancelled on Stripe — period-end retry treated as success, writing local row as cancelled`,
            );
          } else {
            const message = errorMessage(err);
            console.error(
              `[subscriptions:cancel] stripe.subscriptions.update(cancel_at_period_end) failed for ${stripeSubscriptionId}: ${message}`,
            );
            ctx.set.status = 502;
            return {
              code: "subscription_cancel_failed",
              error: withErrorDetail(
                "Failed to schedule subscription cancellation",
                message,
              ),
            };
          }
        }

        if (updated === null) {
          // Recovery path: Stripe sub already canceled. No period to
          // honour — collapse to immediate-cancel semantics.
          endsAt = cancelledAt;
          nextPaymentStatus = "cancelled";
        } else {
          // Read current_period_end across API versions — Stripe migrated
          // the field onto items in newer dashboard endpoints. Same
          // pattern as eventHandlers/_helpers.ts:readCurrentPeriodEnd.
          const legacyEnd = (
            updated as unknown as { current_period_end?: number | null }
          ).current_period_end;
          const periodEnd =
            typeof legacyEnd === "number" && legacyEnd > 0
              ? legacyEnd
              : (updated.items?.data?.[0]?.current_period_end ?? null);
          const periodEndDate = unixToIso(periodEnd);
          if (periodEndDate !== null) {
            endsAt = new Date(periodEndDate);
          } else if (subscription.expiresAt) {
            // Fallback to whatever expiresAt we already had — keeps the
            // UI's "Active until X" stable even if Stripe returns a
            // truncated payload.
            endsAt = new Date(subscription.expiresAt);
          } else {
            endsAt = cancelledAt;
          }
          // Preserve existing paymentStatus — the user still has paid
          // access until the period elapses, the webhook flips it to
          // "cancelled" when current_period_end passes.
          nextPaymentStatus = subscription.paymentStatus ?? "active";
        }
      }

      const updatedRow = await subRepo.updateById(subscription.id, {
        paymentStatus: nextPaymentStatus,
        cancelledAt,
        expiresAt: endsAt,
        metadata: {
          ...existingMeta,
          cancelled_at: cancelledAt.toISOString(),
          cancel_immediately: cancelImmediately,
        },
      });

      if (updatedRow === null) {
        // Shouldn't happen — we located the row immediately above.
        // Treat as 500 so it shows up loudly.
        console.error(
          `[subscriptions:cancel] updateById returned null for user_subscriptions.id=${subscription.id} after Stripe cancel of ${stripeSubscriptionId}`,
        );
        ctx.set.status = 500;
        return {
          code: "subscription_record_failed",
          error:
            "Cancellation succeeded on Stripe but the local record could not be updated. Please contact support.",
        };
      }

      return {
        success: true,
        cancelled_at: cancelledAt.toISOString(),
        subscription_ends_at: endsAt.toISOString(),
        message: cancelImmediately
          ? "Subscription cancelled immediately"
          : "Subscription will be cancelled at the end of the billing period",
      };
    },
    {
      params: t.Object({
        id: t.String({ minLength: 1 }),
      }),
      body: t.Object({
        cancel_immediately: t.Optional(t.Boolean()),
        // Optional client-generated idempotency key (spec 17 / Phase A).
        idempotency_key: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
      }),
    },
  );
