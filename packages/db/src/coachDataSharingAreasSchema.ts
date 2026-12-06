import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles, ptClientRelationships } from "./schema";

// ─── Coach data-sharing areas (PER-212, canvas C11j) ─────────────────────────
// Migration: 20261205160000_coach_data_sharing_areas.sql. What the athlete
// lets ONE coach see, chosen per area on the invite and changed later from
// their Coach tab. One row per relationship (a revived relationship keeps its
// id, and ending coaching deletes the row, so a new cycle chooses again). The
// grant/withdraw history stays in `data_sharing_consents`, whose `areas`
// column snapshots each choice.

export const COACH_SHARING_SOURCES = [
  // Chosen on the invite (accept, code redeem, personal code).
  "invite",
  // Accepted from an app build without the area rows: the areas the single
  // consent copy named (spec 28), photos and sleep off.
  "legacy",
  // Existing relationships when this table was added.
  "backfill",
  // Changed by the athlete from their Coach tab.
  "client_update",
] as const;
export type CoachSharingSource = (typeof COACH_SHARING_SOURCES)[number];

export const coachDataSharingAreas = pgTable(
  "coach_data_sharing_areas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    relationshipId: uuid("relationship_id")
      .notNull()
      .references(() => ptClientRelationships.id, { onDelete: "cascade" }),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    /** Workouts and records. */
    workouts: boolean("workouts").notNull().default(false),
    /** Food and calories. */
    food: boolean("food").notNull().default(false),
    /** Weight and body. */
    body: boolean("body").notNull().default(false),
    /** Habits and steps (goals, habits and steps). */
    habits: boolean("habits").notNull().default(false),
    /** Progress photos. */
    photos: boolean("photos").notNull().default(false),
    /** Sleep and heart data. */
    sleep: boolean("sleep").notNull().default(false),
    source: text("source").$type<CoachSharingSource>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("coach_data_sharing_areas_relationship_uq").on(
      t.relationshipId,
    ),
    index("coach_data_sharing_areas_client_idx").on(t.clientId),
    index("coach_data_sharing_areas_trainer_idx").on(t.trainerId),
  ],
);

export type CoachDataSharingAreasRow =
  typeof coachDataSharingAreas.$inferSelect;
