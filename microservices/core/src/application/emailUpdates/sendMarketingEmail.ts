import { getEnvOrDefault } from "@persistence/api-utils/env";
import type { Db } from "@persistence/db/client";
import {
  EMAIL_SUPPORT,
  marketingFooterText,
  renderEmailShell,
} from "../email/emailShell";
import { sendEmail } from "../leads/resendClient";
import type { Language } from "../notifications/text/serverText";
import {
  cleanEmail,
  emailRefusal,
  type EmailRefusal,
  withoutAddressInErrors,
} from "./emailConsent";
import { unsubscribeLinks, unsubscribeTokenOf } from "./emailLinks";

/**
 * THE way to send one marketing email from our own code (PER-266). Product
 * news, tips, offers, win-backs and anything else that isn't about the
 * person's own account or purchase is marketing and must go through here;
 * `sendEmail` is for service email only.
 *
 * It refuses anyone without a current yes or soft opt-in, and anyone withdrawn
 * or whose account is deleted. The check is made here, at the moment of
 * sending, so no caller can skip it or rely on a list read earlier.
 *
 * It also builds the email around the caller's words, so every one carries
 * the marketing footer (canvas frame 7) with the person's own unsubscribe
 * link, and the `List-Unsubscribe` headers mail apps use for one-click
 * unsubscribe. A caller can't leave them out or point them elsewhere.
 *
 * Nothing calls this yet. PER-266 sends no campaign; a Broadcast from Resend's
 * own dashboard goes to the synced list, carries Resend's own unsubscribe
 * link, and its unsubscribes reach us through `resendWebhookHandler`.
 */

/**
 * Marketing has its own sender, so it can't hurt service email delivery.
 * This subdomain is the one verified in Resend for it.
 */
export const MARKETING_FROM =
  "Persistence <updates@noreply.evans-software-solutions.com>";
/** Nobody reads the sending address; replies go to a mailbox someone does. */
export const MARKETING_REPLY_TO = EMAIL_SUPPORT;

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
  /** The words, as plain text. The footer is added here. */
  text: string;
  /** The same words as trusted, composed markup for the email's body. */
  bodyHtml: string;
  /** The recipient's language, for the footer. */
  language?: Language;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export async function sendMarketingEmail(
  db: Db,
  input: MarketingEmailInput,
  send: typeof sendEmail = sendEmail,
): Promise<void> {
  const to = cleanEmail(input.to);
  if (!to) throw new MarketingEmailRefusedError("invalid_email");
  const { refusal, token } = await withoutAddressInErrors(async () => ({
    refusal: await emailRefusal(db, to),
    token: await unsubscribeTokenOf(db, to),
  }));
  if (refusal) throw new MarketingEmailRefusedError(refusal);
  const links = token ? unsubscribeLinks(token) : null;
  if (!links) throw new MarketingEmailRefusedError("no_unsubscribe_link");
  const webOrigin = getEnvOrDefault("WEB_ORIGIN", "");
  const language = input.language ?? "en";
  await send({
    to,
    subject: input.subject,
    text: `${input.text}\n\n${marketingFooterText(links.page, webOrigin, language)}`,
    html: renderEmailShell({
      title: input.subject,
      bodyHtml: input.bodyHtml,
      webOrigin,
      language,
      unsubscribeUrl: links.page,
    }),
    from: MARKETING_FROM,
    replyTo: MARKETING_REPLY_TO,
    headers: {
      "List-Unsubscribe": `<${links.oneClick}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    ...(input.signal ? { signal: input.signal } : {}),
  });
}
