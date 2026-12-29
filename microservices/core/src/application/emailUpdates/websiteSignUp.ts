import { eq } from "drizzle-orm";
import type { Db } from "@persistence/db/client";
import { emailMarketingSubscriptions } from "@persistence/db";
import { deletedAccountBehind, recordEmailAnswer } from "./emailConsent";
import type { EmailSurface } from "./surfaces";

/**
 * A yes from the website form (PER-266, frames 8a–8d). The form is public and
 * nobody has proved the address is theirs, so it can add an address, turn on
 * one that has only ever said "not now", or leave a subscribed one as it is,
 * and nothing more: it never brings back an address that unsubscribed or
 * whose account was deleted. Whoever owns that address can turn updates on
 * again from their own unsubscribe link or in the app.
 *
 * An unsubscribe made through Resend's own link that this record never heard
 * of is kept by the sync: see `emailListSync`.
 *
 * The caller answers the same either way, so the form can't be used to find
 * out who has unsubscribed.
 */
export type WebsiteSurface = Extract<
  EmailSurface,
  "website_form" | "website_updates_page"
>;

export async function recordWebsiteSignUp(
  db: Db,
  input: { email: string; surface: WebsiteSurface; campaign?: string | null },
): Promise<"recorded" | "left_unsubscribed"> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        status: emailMarketingSubscriptions.status,
        userId: emailMarketingSubscriptions.userId,
      })
      .from(emailMarketingSubscriptions)
      .where(eq(emailMarketingSubscriptions.email, input.email))
      .for("update");
    if (row?.status === "unsubscribed") return "left_unsubscribed";
    // A deleted account that never had a yes leaves no "unsubscribed" row.
    if (await deletedAccountBehind(tx, input.email, row?.userId ?? null))
      return "left_unsubscribed";
    await recordEmailAnswer(tx, {
      email: input.email,
      wants: true,
      surface: input.surface,
      campaign: input.campaign ?? null,
    });
    return "recorded";
  });
}
