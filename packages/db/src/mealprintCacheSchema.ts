import {
  date,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles } from "./schema";

// ─── Mealprint result cache (PER-157) ────────────────────────────────────────
// Migration: 20261130101500_mealprint_result_cache.sql. One finished One meal
// or Whole day result per user and input hash, shown again when Mealprint is
// reopened (same day, under 3 hours), including a call the person cancelled.
// An explicit Generate always makes a fresh AI call (Brad, 30 Nov).

export const MEALPRINT_CACHE_KINDS = ["meal_suggest", "plan_generate"] as const;
export type MealprintCacheKind = (typeof MEALPRINT_CACHE_KINDS)[number];

export const mealprintResultCache = pgTable(
  "mealprint_result_cache",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    kind: text("kind").$type<MealprintCacheKind>().notNull(),
    inputHash: text("input_hash").notNull(),
    stateHash: text("state_hash").notNull(),
    // `mode: "string"` keeps the phone's YYYY-MM-DD day exactly as sent.
    localDate: date("local_date", { mode: "string" }).notNull(),
    request: jsonb("request").$type<Record<string, unknown>>().notNull(),
    result: jsonb("result").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("mealprint_result_cache_input_uq").on(
      t.userId,
      t.kind,
      t.inputHash,
    ),
    index("mealprint_result_cache_recent_idx").on(
      t.userId,
      t.kind,
      t.localDate,
      t.createdAt.desc(),
    ),
  ],
);

export type MealprintResultCacheRow = typeof mealprintResultCache.$inferSelect;
