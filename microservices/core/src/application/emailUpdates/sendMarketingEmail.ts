import type { DbOrTx } from "../repositories/personalRecordsRepository";
import { sendEmail } from "../leads/resendClient";
import {
  cleanEmail,
  emailRefusal,
  type EmailRefusal,
  withoutAddressInErrors,
} from "./emailConsent";

/**
 * THE way to send one marketing email from our own code (PER-266). Product
 * news, tips, offers, win-backs and anything else that isn't about the
 * person's own account or purchase is marketing and must go through here;
 * `sendEmail` is for service email only.
 *
 * It refuses anyone without a current yes or soft opt-in, and anyone withdrawn
 * or whose account is deleted, and it won't send without an unsubscribe link.
 * The check is made here, at the moment of sending, so no caller can skip it
 * or rely on a list read earlier.
 *
 * Nothing calls this yet. PER-266 sends no campaign; a Broadcast from Resend's
 * own dashboard goes to the synced list and skips unsubscribed contacts there.
 */

/**
 * Marketing has its own sender, so it can't hurt service email delivery.
 * This subdomain is the one verified in Resend for it.
 */
export const MARKETING_FROM =
  "Persistence <updates@noreply.evans-software-solutions.com>";

export class MarketingEmailRefusedError extends Error {
  readonly reason: EmailRefusal | "invalid_email" | "no_unsubscribe_link";
  constructor(reason: MarketingEmailRefusedError["reason"]) {
    // The reason only: never the address.
    super(`Marketing email refused: ${reason}`);
    this.reason = reason;
    this.name = "MarketingEmailRefusedError";
    Object.setPrototypeOf(this, MarketingEmailRefusedError.prototype);
  }
}

export interface MarketingEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /**
   * This person's own unsubscribe link (https). It goes in the
   * `List-Unsubscribe` header and must also be in the email's footer.
   */
  unsubscribeUrl: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export async function sendMarketingEmail(
  db: DbOrTx,
  input: MarketingEmailInput,
  send: typeof sendEmail = sendEmail,
): Promise<void> {
  const to = cleanEmail(input.to);
  if (!to) throw new MarketingEmailRefusedError("invalid_email");
  if (!/^https:\/\/\S+$/.test(input.unsubscribeUrl)) {
    throw new MarketingEmailRefusedError("no_unsubscribe_link");
  }
  const refusal = await withoutAddressInErrors(() => emailRefusal(db, to));
  if (refusal) throw new MarketingEmailRefusedError(refusal);
  await send({
    to,
    subject: input.subject,
    text: input.text,
    ...(input.html ? { html: input.html } : {}),
    from: MARKETING_FROM,
    headers: {
      "List-Unsubscribe": `<${input.unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    ...(input.signal ? { signal: input.signal } : {}),
  });
}
