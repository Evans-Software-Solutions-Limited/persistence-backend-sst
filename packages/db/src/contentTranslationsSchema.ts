import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles } from "./schema";

/**
 * What holds the words. `entity_id` is a row of the matching table. The last
 * two are a client's, for their coach; the rest are a coach's, for clients.
 */
export type TranslatedEntity =
  | "workout"
  | "workout_program"
  | "coach_form"
  | "coach_form_version"
  | "nutrition_plan"
  | "nutrition_plan_assignment"
  | "coach_resource"
  | "notification"
  | "coach_form_response"
  | "coach_event";

/**
 * Machine translations of what coaches and clients write for each other
 * (PER-246). Never read on its own: look one up by an original the reader was
 * already allowed to read. Triggers remove it when that original is edited or
 * deleted (20261224090000_content_translations.sql), and a client's words also
 * when their coach may no longer read them
 * (20261224110000_client_text_translations.sql).
 */
export const contentTranslations = pgTable(
  "content_translations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityType: text("entity_type").$type<TranslatedEntity>().notNull(),
    entityId: uuid("entity_id").notNull(),
    language: text("language").notNull(),
    /** sha256 of the original, in hex. */
    sourceHash: text("source_hash").notNull(),
    sourceLanguage: text("source_language"),
    /**
     * Only `translated` has text. The rest say why there is none. `unusable`
     * failed once and is tried again; failing twice makes it `not_needed`.
     */
    status: text("status")
      .$type<"translated" | "not_needed" | "too_long" | "unusable">()
      .notNull(),
    text: text("text"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("content_translations_source_uq").on(
      t.entityId,
      t.language,
      t.sourceHash,
    ),
  ],
);

/** A reader said a translation is wrong. Goes when the translation goes. */
export const contentTranslationReports = pgTable(
  "content_translation_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    translationId: uuid("translation_id")
      .notNull()
      .references(() => contentTranslations.id, { onDelete: "cascade" }),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("content_translation_reports_once_uq").on(
      t.translationId,
      t.reporterId,
    ),
    index("content_translation_reports_reporter_idx").on(t.reporterId),
  ],
);
