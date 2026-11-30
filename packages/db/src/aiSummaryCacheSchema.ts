import { pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";
import { profiles } from "./schema";

// ─── AI weekly summary cache (PER-156) ───────────────────────────────────────
// Migration: 20261129231500_client_ai_summary_cache.sql. One short lease per
// (trainer, client): a read that has to generate the summary claims it first,
// so several devices reading at once cause only one AI call. An unreleased
// lease expires at `claimed_until`.

export const clientAiSummaryClaims = pgTable(
  "client_ai_summary_claims",
  {
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    claimToken: uuid("claim_token").notNull(),
    claimedUntil: timestamp("claimed_until", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.trainerId, t.clientId] })],
);
