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
const REFUSALS: Record<string, string> = {
  store_subscription:
    "You have a plan through the App Store or Google Play. To move to a coach plan, change your plan in the Persistence app.",
  already_coach:
    "You're already on a coach plan. Sign in to open your coach workspace.",
  active_subscription:
    "You already have a Persistence plan on this account. Contact support to move it to a coach plan.",
  account_ineligible: "This account can't buy a coach plan.",
  email_not_verified:
    "Confirm your email first. Open the link we sent you, then try again.",
  plan_unavailable:
    "This plan can't be bought on the website right now. Try again later or choose another plan.",
  rate_limited: "Too many tries. Wait a minute and try again.",
};

export function checkoutRefusalMessage(e: unknown): string {
  if (isCoachApiError(e)) {
    if (e.offline)
      return "You're offline. Check your connection and try again.";
    if (e.code && REFUSALS[e.code]) return REFUSALS[e.code]!;
  }
  return "We couldn't start the payment. Try again in a moment.";
}

/** The refusal code, when the API gave one. */
export function checkoutRefusalCode(e: unknown): string | null {
  return isCoachApiError(e) ? e.code : null;
}
