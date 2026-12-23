import {
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { exercises } from "./schema";

/**
 * Library exercises in other languages (PER-246). A missing row or field reads
 * as English. The generated `search_vector` is left out, as on `exercises`.
 */
export const exerciseTranslations = pgTable(
  "exercise_translations",
  {
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    language: text("language").$type<"de">().notNull(),
    name: text("name").notNull(),
    description: text("description"),
    instructions: text("instructions"),
    accessibilityModifications: text("accessibility_modifications"),
    /** Hash of the English this was made from. */
    sourceHash: text("source_hash").notNull(),
    status: text("status").$type<"machine" | "reviewed">().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.exerciseId, t.language] }),
    index("exercise_translations_language_idx").on(t.language),
  ],
);
