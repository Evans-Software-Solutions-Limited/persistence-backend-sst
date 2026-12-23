import { t } from "@persistence/i18n";
import type { CoachTierId } from "@persistence/subscription-catalog";
import { coachFetch, isCoachApiError } from "./coachApi";

/**
 * The web coach checkout (Brad, 9 Dec 2026). `POST /coach-checkout` names a
 * coach plan and a cadence; the server prices it from its own catalogue and
 * answers with the Stripe Checkout URL. The return page polls
 * `GET /coach-checkout/:id/status` until the coach plan is live.
 */
export type CoachCadence = "monthly" | "annual";

export async function startCoachCheckout(input: {
  tier: CoachTierId;
  cadence: CoachCadence;
  attemptId: string;
}): Promise<string> {
  const body = await coachFetch<{ ok: true; url: string }>("/coach-checkout", {
    method: "POST",
    body: JSON.stringify({
      tier: input.tier,
      cadence: input.cadence,
      attempt_id: input.attemptId,
    }),
  });
  return body.url;
}

export interface CoachCheckoutStatus {
  status: "open" | "completed" | "expired";
  tier: string | null;
  cadence: string | null;
  accessReady: boolean;
}

export async function coachCheckoutStatus(
  sessionId: string,
): Promise<CoachCheckoutStatus> {
  const body = await coachFetch<{ ok: true; data: CoachCheckoutStatus }>(
    `/coach-checkout/${encodeURIComponent(sessionId)}/status`,
  );
  return body.data;
}

/** What each refusal tells the coach. */
const REFUSALS = {
  store_subscription: "webCoachTools:checkout.store_subscription",
  already_coach: "webCoachTools:checkout.already_coach",
  active_subscription: "webCoachTools:checkout.active_subscription",
  account_ineligible: "webCoachTools:checkout.account_ineligible",
  email_not_verified: "webCoachTools:checkout.email_not_verified",
  plan_unavailable: "webCoachTools:checkout.plan_unavailable",
  rate_limited: "webCoachTools:checkout.rate_limited",
} as const;

export function checkoutRefusalMessage(e: unknown): string {
  if (isCoachApiError(e)) {
    if (e.offline) return t("webCoachTools:checkout.offline");
    if (e.code && Object.hasOwn(REFUSALS, e.code)) {
      return t(REFUSALS[e.code as keyof typeof REFUSALS]);
    }
  }
  return t("webCoachTools:checkout.failed");
}

/** The refusal code, when the API gave one. */
export function checkoutRefusalCode(e: unknown): string | null {
  return isCoachApiError(e) ? e.code : null;
}
