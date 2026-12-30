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
 * Before that, it is only theirs if they signed in from the form that holds
 * it; any other sign-in discards it. Signing out forgets every one.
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
  /** A sign-in was started from the form holding this unstamped answer. */
  submitted?: boolean;
}

const key = (surface: EmailSurface) => `persistence.email-choice.${surface}`;

/** The account a Supabase access token belongs to (its `sub`). */
export function accountIdOf(token: string | undefined): string | undefined {
  const sub = token ? decodeJwtPayload(token)?.sub : undefined;
  return typeof sub === "string" && sub ? sub : undefined;
}

/**
 * The stored answer. With `accountId`, only one that is, or may become, that
 * account's.
 */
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
    const submitted = !account && value.submitted === true;
    if (accountId && (account ? account !== accountId : !submitted))
      return null;
    return {
      ticked: value.ticked,
      step: value.step,
      ...(account ? { account } : {}),
      ...(submitted ? { submitted } : {}),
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

/** Forget an answer no account has claimed. */
export function discardUnclaimedEmailChoice(surface: EmailSurface): void {
  const choice = readEmailChoice(surface);
  if (choice && !choice.account) clearEmailChoice(surface);
}

/**
 * Run a sign-in that was started from `surface`'s account form, marking its
 * unstamped answer as the one to adopt. A failure takes the mark off again,
 * unless `stillPending` says the same sign-in can be retried.
 */
export async function signInFromForm<T>(
  surface: EmailSurface,
  signIn: () => Promise<T>,
  stillPending?: (error: unknown) => boolean,
): Promise<T> {
  // This sign-in was not started from any other surface's form.
  for (const other of Object.keys(EMAIL_WORDING) as EmailSurface[])
    if (other !== surface) discardUnclaimedEmailChoice(other);
  const mark = (submitted: boolean) => {
    const choice = readEmailChoice(surface);
    if (choice && !choice.account)
      saveEmailChoice(surface, { ...choice, submitted });
  };
  mark(true);
  try {
    return await signIn();
  } catch (e) {
    if (!stillPending?.(e)) mark(false);
    throw e;
  }
}

/**
 * `accountId` has signed in: a marked, unstamped answer is now theirs. Any
 * other answer that isn't theirs is forgotten; `true` says one was.
 */
export function claimEmailChoice(
  surface: EmailSurface,
  accountId: string,
): boolean {
  const choice = readEmailChoice(surface);
  if (!choice) return false;
  if (!readEmailChoice(surface, accountId)) {
    clearEmailChoice(surface);
    return true;
  }
  if (!choice.account)
    saveEmailChoice(surface, {
      ticked: choice.ticked,
      step: choice.step,
      account: accountId,
    });
  return false;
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
  // Bound to the answer's owner from the start; unstamped is never sent.
  const sender = readEmailChoice(surface)?.account;
  const flight = `${surface}:${sender}`;
  if (!sender || sending.has(flight)) return;
  sending.add(flight);
  /** True when there is nothing left to try. */
  const attempt = async (): Promise<boolean> => {
    const base = import.meta.env.VITE_CORE_API_URL?.replace(/\/$/, "");
    const stillOwned = () => readEmailChoice(surface)?.account === sender;
    if (!base || !stillOwned()) return true;
    const token = await accessToken();
    const accountId = accountIdOf(token ?? undefined);
    const choice = readEmailChoice(surface);
    // Signed out, or the answer is no longer this sender's.
    if (!accountId || choice?.account !== sender) return true;
    const optOut = surface !== "voucher_redeem";
    // Someone else has signed in, or an unticked opt-in box (no answer).
    if (accountId !== sender || (!optOut && !choice.ticked)) {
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
    if (stillOwned()) clearEmailChoice(surface);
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
