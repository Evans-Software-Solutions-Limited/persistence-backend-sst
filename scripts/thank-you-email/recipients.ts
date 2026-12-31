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
  user_id: string | null;
  status: string;
}
export interface Recipient {
  email: string;
  /** The inbox behind the address: tags and Gmail dots removed. */
  mailbox: string;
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
  options: { leaveOutApple: boolean } = { leaveOutApple: false },
): { recipients: Recipient[]; counts: Record<string, number> } {
  const active = new Set(
    profiles.filter((p) => p.deleted_at === null).map((p) => p.id),
  );
  const noes = subscriptions.filter((s) => s.status !== "subscribed");
  const saidNo = new Set(noes.map((s) => mailboxKey(clean(s.email))));
  const saidNoIds = new Set(noes.map((s) => s.user_id));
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
    if (saidNo.has(key) || saidNoIds.has(user.id)) {
      counts.saidNoToEmail++;
      continue;
    }
    const held = byMailbox.get(key);
    if (held) counts.duplicateMailboxes++;
    if (!held || (held.email.includes("+") && !email.includes("+"))) {
      byMailbox.set(key, { email, mailbox: key });
    }
  }
  const everyone = [...byMailbox.values()];
  const notApple = everyone.filter(
    (r) => !r.email.endsWith("@privaterelay.appleid.com"),
  );
  counts.applePrivateAddresses = everyone.length - notApple.length;
  const recipients = options.leaveOutApple ? notApple : everyone;
  counts.recipients = recipients.length;
  return { recipients, counts };
}
