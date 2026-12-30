/**
 * The marketing-email box on the website's sign-ups (PER-266, canvas "Email
 * updates" 4–5). The paid sign-ups use the soft opt-in: "Don't email me
 * these", unticked. Voucher redemption is free, so it asks for a yes instead.
 *
 * The answer is kept in `sessionStorage`, which survives the Google or Apple
 * redirect and the trip to Stripe and back, and is sent only once the purchase
 * (or redemption) has gone through. Sending is best effort and silent.
 */

export type EmailSurface =
  | "coach_sign_up"
  | "founding_checkout"
  | "blc_checkout"
  | "voucher_redeem";

/**
 * The wording version each box shows; the server refuses any other. A test
 * compares these with `surfaces.ts` on the server.
 */
export const EMAIL_WORDING: Readonly<Record<EmailSurface, string>> = {
  coach_sign_up: "soft-opt-in-1",
  founding_checkout: "soft-opt-in-1",
  blc_checkout: "soft-opt-in-1",
  voucher_redeem: "box-1",
};

/** Where the box was shown: on the account form, or above the pay button. */
export type EmailStep = "account" | "pay";

export interface EmailChoice {
  ticked: boolean;
  step: EmailStep;
}

const key = (surface: EmailSurface) => `persistence.email-choice.${surface}`;

export function readEmailChoice(surface: EmailSurface): EmailChoice | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key(surface)) ?? "null");
    return value &&
      typeof value.ticked === "boolean" &&
      (value.step === "account" || value.step === "pay")
      ? { ticked: value.ticked, step: value.step }
      : null;
  } catch {
    return null;
  }
}

export function saveEmailChoice(
  surface: EmailSurface,
  choice: EmailChoice,
): void {
  try {
    sessionStorage.setItem(key(surface), JSON.stringify(choice));
  } catch {
    // Locked-down storage: nothing is kept, so nothing is sent.
  }
}

export function clearEmailChoice(surface: EmailSurface): void {
  try {
    sessionStorage.removeItem(key(surface));
  } catch {
    // Nothing was stored.
  }
}

/** The pay step shows the box unless the account form already did. */
export function showOnPayStep(surface: EmailSurface): boolean {
  return readEmailChoice(surface)?.step !== "account";
}

const sending = new Set<EmailSurface>();

/**
 * Send the stored answer with the signed-in account's token. Call only once
 * the purchase or redemption is confirmed. Never throws. The answer is kept
 * when it could not be delivered, and dropped once the server has taken it or
 * never will (409).
 */
export async function sendEmailChoice(
  surface: EmailSurface,
  accessToken: () => Promise<string | null>,
  campaign?: string,
): Promise<void> {
  const choice = readEmailChoice(surface);
  if (!choice || sending.has(surface)) return;
  const optOut = surface !== "voucher_redeem";
  // An unticked opt-in box is not an answer.
  if (!optOut && !choice.ticked) {
    clearEmailChoice(surface);
    return;
  }
  sending.add(surface);
  try {
    const base = import.meta.env.VITE_CORE_API_URL?.replace(/\/$/, "");
    if (!base) return;
    const token = await accessToken();
    if (!token) return;
    const response = await fetch(`${base}/me/email-updates`, {
      method: "PUT",
      // Finishes even if the buyer leaves the page straight away.
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        wants: optOut ? !choice.ticked : true,
        surface,
        wording: EMAIL_WORDING[surface],
        ...(campaign ? { campaign } : {}),
      }),
    });
    if (response.ok || response.status === 409) clearEmailChoice(surface);
  } catch {
    // Offline or signed out: keep it. The purchase is unaffected.
  } finally {
    sending.delete(surface);
  }
}
