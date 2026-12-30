/**
 * The marketing-email box on the website's sign-ups (PER-266, canvas "Email
 * updates" 4–5). The paid sign-ups use the soft opt-in: "Don't email me
 * these", unticked. Voucher redemption is free, so it asks for a yes instead.
 *
 * The answer is kept in `sessionStorage`, which survives the Google or Apple
 * redirect and the trip to Stripe and back, and is sent only once the purchase
 * (or redemption) has gone through. Sending is best effort and silent.
 *
 * An answer belongs to one person. Once an account is known it is stamped
 * with that account's id, and to any other account it is no answer at all.
 * Signing out forgets every one.
 */

import { decodeJwtPayload } from "@/admin/adminAuth";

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
  /** Whose answer it is; absent until someone has signed in. */
  account?: string;
}

const key = (surface: EmailSurface) => `persistence.email-choice.${surface}`;

/** The account a Supabase access token belongs to (its `sub`). */
export function accountIdOf(token: string | undefined): string | undefined {
  const sub = token ? decodeJwtPayload(token)?.sub : undefined;
  return typeof sub === "string" && sub ? sub : undefined;
}

/** The stored answer. With `accountId`, another account's is not one. */
export function readEmailChoice(
  surface: EmailSurface,
  accountId?: string,
): EmailChoice | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key(surface)) ?? "null");
    if (
      !value ||
      typeof value.ticked !== "boolean" ||
      (value.step !== "account" && value.step !== "pay")
    )
      return null;
    const account =
      typeof value.account === "string" ? value.account : undefined;
    if (accountId && account && account !== accountId) return null;
    return {
      ticked: value.ticked,
      step: value.step,
      ...(account ? { account } : {}),
    };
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

/** On signing out: the next person in this tab is asked afresh. */
export function clearAllEmailChoices(): void {
  for (const surface of Object.keys(EMAIL_WORDING) as EmailSurface[])
    clearEmailChoice(surface);
}

/**
 * `accountId` has signed in: an answer nobody owned yet is now theirs, and
 * someone else's is forgotten.
 */
export function claimEmailChoice(
  surface: EmailSurface,
  accountId: string,
): void {
  const choice = readEmailChoice(surface);
  if (!choice) return;
  if (!choice.account)
    saveEmailChoice(surface, { ...choice, account: accountId });
  else if (choice.account !== accountId) clearEmailChoice(surface);
}

/** The pay step shows the box unless the account form already did. */
export function showOnPayStep(
  surface: EmailSurface,
  accountId?: string,
): boolean {
  return readEmailChoice(surface, accountId)?.step !== "account";
}

/** The founding page's campaign; storage that refuses reads is no campaign. */
export function foundingCampaign(): string | undefined {
  try {
    return sessionStorage.getItem("persistence.founding.campaign") ?? undefined;
  } catch {
    return undefined;
  }
}

/** Waits between attempts when the server can't be reached or is busy. */
export const RETRY_DELAYS_MS = [1_000, 3_000, 9_000];

/** In flight, per surface and owner: one person's retries never block another. */
const sending = new Set<string>();

/**
 * Send the stored answer with the signed-in account's token. Call only once
 * the purchase or redemption is confirmed, and never wait for it. Never
 * throws. Only the answer's own account can send it. A dropped connection,
 * 429 or 5xx is tried again; the answer is kept until the server has taken it
 * or never will (any other 4xx).
 */
export async function sendEmailChoice(
  surface: EmailSurface,
  accessToken: () => Promise<string | null>,
  campaign?: string,
): Promise<void> {
  const stored = readEmailChoice(surface);
  const flight = `${surface}:${stored?.account}`;
  if (!stored || sending.has(flight)) return;
  sending.add(flight);
  let sender: string | undefined;
  /** True when there is nothing left to try. */
  const attempt = async (): Promise<boolean> => {
    const base = import.meta.env.VITE_CORE_API_URL?.replace(/\/$/, "");
    if (!base || !readEmailChoice(surface)) return true;
    const token = await accessToken();
    const accountId = accountIdOf(token ?? undefined);
    // Signed out, or someone else has signed in since the first attempt.
    if (!accountId || (sender && sender !== accountId)) return true;
    sender = accountId;
    const choice = readEmailChoice(surface);
    if (!choice?.account) return true;
    const optOut = surface !== "voucher_redeem";
    // Someone else's answer, or an unticked opt-in box (no answer at all).
    if (choice.account !== accountId || (!optOut && !choice.ticked)) {
      clearEmailChoice(surface);
      return true;
    }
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
    if (response.status === 429 || response.status >= 500) return false;
    // Unless the next person has been asked while this was on its way.
    if (readEmailChoice(surface)?.account === accountId)
      clearEmailChoice(surface);
    return true;
  };
  try {
    for (let tries = 0; ; tries += 1) {
      try {
        if (await attempt()) return;
      } catch {
        // Offline, or the token could not be refreshed: the purchase is
        // unaffected.
      }
      const delay = RETRY_DELAYS_MS[tries];
      if (delay === undefined) return;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  } finally {
    sending.delete(flight);
  }
}
