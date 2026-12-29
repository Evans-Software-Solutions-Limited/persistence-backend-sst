import { sql } from "drizzle-orm";
import {
  bigint,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles } from "./schema";

/** `decline`: said no when asked. `withdraw`: stopped a yes. */
export type EmailMarketingAction = "grant" | "decline" | "withdraw";
/** `soft_opt_in`: a paying customer who was offered an opt-out and left it. */
export type EmailMarketingBasis = "consent" | "soft_opt_in";
export type EmailMarketingStatus = "subscribed" | "declined" | "unsubscribed";

/**
 * Append-only history of marketing-email answers (PER-266). Never updated or
 * deleted by the app. Read and written through `emailUpdates/emailConsent.ts`
 * in core only. `userId` has no foreign key on purpose: an account purge must
 * not change the history. Migration: 20261229180000_email_marketing_consent.sql.
 *
 * Nothing to do with `profiles.marketingConsent`, which is advertising
 * measurement (Meta) consent.
 */
export const emailMarketingConsentEvents = pgTable(
  "email_marketing_consent_events",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    /** Lower case, trimmed. */
    email: text("email").notNull(),
    userId: uuid("user_id"),
    action: text("action").$type<EmailMarketingAction>().notNull(),
    /** Set for a grant only. */
    basis: text("basis").$type<EmailMarketingBasis>(),
    /** The wording the person was shown. */
    wordingVersion: text("wording_version").notNull(),
    surface: text("surface").notNull(),
    campaign: text("campaign"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("email_marketing_consent_events_email_idx").on(t.email, t.id.desc()),
    index("email_marketing_consent_events_user_idx")
      .on(t.userId)
      .where(sql`${t.userId} is not null`),
  ],
);

/**
 * Where each email stands now, one row per email, and whether Resend has that
 * state yet (`syncNeededAt` null = in step). A website sign-up has no account
 * and is linked when that email gets one. A purged account's row stays, with
 * `userId` null, so its unsubscribe is remembered.
 */
export const emailMarketingSubscriptions = pgTable(
  "email_marketing_subscriptions",
  {
    email: text("email").primaryKey(),
    userId: uuid("user_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    status: text("status").$type<EmailMarketingStatus>().notNull(),
    /** Of the yes in force; null unless subscribed. */
    basis: text("basis").$type<EmailMarketingBasis>(),
    surface: text("surface").notNull(),
    campaign: text("campaign"),
    wordingVersion: text("wording_version").notNull(),
    answeredAt: timestamp("answered_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    syncNeededAt: timestamp("sync_needed_at", { withTimezone: true }),
    syncAttempts: integer("sync_attempts").notNull().default(0),
    /** Goes up with every change of state. */
    syncVersion: integer("sync_version").notNull().default(0),
    /** Set while a push to Resend is in flight; expires by itself. */
    syncLeaseUntil: timestamp("sync_lease_until", { withTimezone: true }),
    /** Random, never changes. The only thing an unsubscribe link carries. */
    unsubscribeToken: text("unsubscribe_token")
      .notNull()
      .default(
        sql`replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')`,
      ),
    /**
     * When we last set out to tell Resend this address is unsubscribed. The
     * webhook uses it to tell the echo of our own push from the person's own
     * unsubscribe at Resend.
     */
    resendOffSentAt: timestamp("resend_off_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("email_marketing_subscriptions_user_uq")
      .on(t.userId)
      .where(sql`${t.userId} is not null`),
    index("email_marketing_subscriptions_sync_idx")
      .on(t.syncNeededAt)
      .where(sql`${t.syncNeededAt} is not null`),
    index("email_marketing_subscriptions_status_idx").on(t.status, t.surface),
    uniqueIndex("email_marketing_subscriptions_token_uq").on(
      t.unsubscribeToken,
    ),
  ],
);
