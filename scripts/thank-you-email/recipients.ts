import { mailboxKey } from "../../microservices/core/src/application/vouchers/voucherRules";

export interface AuthUser {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
}
export interface Profile {
  id: string;
  deleted_at: string | null;
}
export interface Subscription {
  email: string;
  status: string;
}
export interface Recipient {
  id: string;
  email: string;
}

const COMPANY_DOMAIN = /@(.+\.)?evans-software-solutions\.com$/;
const clean = (email: string) => email.trim().toLowerCase();

/**
 * Who gets the one-off thank-you email, and how many were left out and why.
 * Test accounts are the company's own addresses and tagged copies
 * (`name+test@`) of a mailbox that already has an account: one email per
 * mailbox, sent to the untagged address when there is one.
 */
export function pickRecipients(
  users: AuthUser[],
  profiles: Profile[],
  subscriptions: Subscription[],
): { recipients: Recipient[]; counts: Record<string, number> } {
  const active = new Set(
    profiles.filter((p) => p.deleted_at === null).map((p) => p.id),
  );
  const saidNo = new Set(
    subscriptions
      .filter((s) => s.status !== "subscribed")
      .map((s) => mailboxKey(clean(s.email))),
  );
  const counts = {
    accounts: users.length,
    unconfirmed: 0,
    deletedOrNoProfile: 0,
    companyAddresses: 0,
    saidNoToEmail: 0,
    duplicateMailboxes: 0,
    applePrivateAddresses: 0,
    recipients: 0,
  };
  const byMailbox = new Map<string, Recipient>();
  for (const user of users) {
    const email = clean(user.email ?? "");
    if (!email || !user.email_confirmed_at) {
      counts.unconfirmed++;
      continue;
    }
    if (!active.has(user.id)) {
      counts.deletedOrNoProfile++;
      continue;
    }
    if (COMPANY_DOMAIN.test(email)) {
      counts.companyAddresses++;
      continue;
    }
    const key = mailboxKey(email);
    if (saidNo.has(key)) {
      counts.saidNoToEmail++;
      continue;
    }
    const held = byMailbox.get(key);
    if (held) counts.duplicateMailboxes++;
    if (!held || (held.email.includes("+") && !email.includes("+"))) {
      byMailbox.set(key, { id: user.id, email });
    }
  }
  const recipients = [...byMailbox.values()];
  counts.applePrivateAddresses = recipients.filter((r) =>
    r.email.endsWith("@privaterelay.appleid.com"),
  ).length;
  counts.recipients = recipients.length;
  return { recipients, counts };
}
