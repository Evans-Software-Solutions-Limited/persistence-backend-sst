import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles, workoutSessions } from "./schema";
import type {
  TogetherExecution,
  TogetherExerciseDefinition,
  TogetherPlan,
} from "./togetherSchema";

const at = (name: string) => timestamp(name, { withTimezone: true });

/** Ratings as entered on the sender's phone; the recipient may change them. */
export interface SentWorkoutRatings {
  difficultyRanking?: number | null;
  overallRpe?: number | null;
}
export type SentWorkoutStatus = "waiting" | "saved" | "declined" | "expired";

/**
 * A workout logged for a training partner on one phone (PER-253). Plan,
 * definitions, execution and ratings are cleared once it stops waiting.
 */
export const togetherSentWorkouts = pgTable(
  "together_sent_workouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientWorkoutId: uuid("client_workout_id").notNull(),
    workoutName: text("workout_name").notNull(),
    startedAt: at("started_at").notNull(),
    completedAt: at("completed_at").notNull(),
    plan: jsonb("plan").$type<TogetherPlan>(),
    exerciseDefinitions: jsonb("exercise_definitions").$type<
      Record<string, TogetherExerciseDefinition>
    >(),
    execution: jsonb("execution").$type<TogetherExecution>(),
    ratings: jsonb("ratings").$type<SentWorkoutRatings>(),
    status: text("status")
      .$type<SentWorkoutStatus>()
      .notNull()
      .default("waiting"),
    /** False: refused by the recipient's settings. Never shown to the recipient. */
    delivered: boolean("delivered").notNull().default(true),
    historyId: uuid("history_id").references(() => workoutSessions.id, {
      onDelete: "set null",
    }),
    receivedAt: at("received_at").notNull().defaultNow(),
    expiresAt: at("expires_at").notNull(),
    resolvedAt: at("resolved_at"),
    remindedAt: at("reminded_at"),
    lastRemindedAt: at("last_reminded_at"),
  },
  (t) => [
    uniqueIndex("together_sent_workouts_once_idx").on(
      t.senderId,
      t.recipientId,
      t.clientWorkoutId,
    ),
    index("together_sent_workouts_inbox_idx")
      .on(t.recipientId, t.expiresAt)
      .where(sql`${t.status} = 'waiting'`),
    index("together_sent_workouts_due_idx")
      .on(t.expiresAt)
      .where(sql`${t.status} = 'waiting'`),
    check(
      "together_sent_workouts_status_check",
      sql`${t.status} in ('waiting', 'saved', 'declined', 'expired')`,
    ),
    check(
      "together_sent_workouts_people_check",
      sql`${t.senderId} <> ${t.recipientId}`,
    ),
    check(
      "together_sent_workouts_waiting_content_check",
      sql`${t.status} <> 'waiting' or (${t.delivered} and ${t.plan} is not null and ${t.exerciseDefinitions} is not null and ${t.execution} is not null)`,
    ),
  ],
);

/** What `owner` allows `partner`, one direction only. Null means off. */
export const togetherPartnerPermissions = pgTable(
  "together_partner_permissions",
  {
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    previousNumbersSince: at("previous_numbers_since"),
    mutedSince: at("muted_since"),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.partnerId] })],
);

/** "Partners can log for me": on when an account has no row. */
export const togetherOnePhoneSettings = pgTable("together_one_phone_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  partnersCanLog: boolean("partners_can_log").notNull().default(true),
});
