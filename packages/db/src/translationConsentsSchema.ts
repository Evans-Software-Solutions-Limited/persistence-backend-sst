import { sql } from "drizzle-orm";
import {
  bigint,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles, ptClientRelationships } from "./schema";

/** `end` is written by the database when coaching ends. */
export type TranslationConsentAction = "grant" | "decline" | "withdraw" | "end";
/** Where the client chose. */
export type TranslationConsentSource =
  | "chat"
  | "form"
  | "language"
  | "coaching_ended";

/**
 * Append-only history of a client agreeing to have what they and one coach
 * write to each other translated (PER-246, H1–H11). The newest row of a
 * relationship decides. Read it through `translation/translationConsent.ts` in
 * core only. Migration: 20261224120000_translation_consents.sql, whose triggers
 * delete the translations it covered on anything but a grant.
 */
export const translationConsents = pgTable(
  "translation_consents",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    relationshipId: uuid("relationship_id")
      .notNull()
      .references(() => ptClientRelationships.id, { onDelete: "cascade" }),
    action: text("action").$type<TranslationConsentAction>().notNull(),
    /** The wording the client was shown. */
    consentVersion: text("consent_version").notNull(),
    source: text("source").$type<TranslationConsentSource>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("translation_consents_relationship_idx").on(
      t.relationshipId,
      t.id.desc(),
    ),
    index("translation_consents_trainer_idx").on(t.trainerId),
    index("translation_consents_client_idx").on(t.clientId),
  ],
);

/**
 * Stream messages that hold a translation of ours, so it can be taken off
 * again. Ids only: the text is in Stream.
 */
export const chatTranslations = pgTable(
  "chat_translations",
  {
    messageId: text("message_id").primaryKey(),
    relationshipId: uuid("relationship_id")
      .notNull()
      .references(() => ptClientRelationships.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id").notNull(),
    savedAt: timestamp("saved_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** Set: take the translation off the message in Stream. */
    removeAt: timestamp("remove_at", { withTimezone: true }),
  },
  (t) => [
    index("chat_translations_relationship_idx").on(t.relationshipId),
    index("chat_translations_remove_idx")
      .on(t.removeAt)
      .where(sql`${t.removeAt} is not null`),
  ],
);
