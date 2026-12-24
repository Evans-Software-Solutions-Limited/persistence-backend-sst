import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles, ptClientRelationships } from "./schema";

// ─── Coach–client chat (PER-120, design E, migration 7) ──────────────────────
// Migration: 20261125162525_chat_channels.sql. One Stream channel per
// coach–client relationship; message content lives in Stream only.

export const CHAT_CHANNEL_STATES = ["pending", "active", "frozen"] as const;
export type ChatChannelState = (typeof CHAT_CHANNEL_STATES)[number];

export const chatChannels = pgTable(
  "chat_channels",
  {
    relationshipId: uuid("relationship_id")
      .primaryKey()
      .references(() => ptClientRelationships.id, { onDelete: "cascade" }),
    streamChannelType: text("stream_channel_type")
      .$type<"coaching">()
      .notNull()
      .default("coaching"),
    streamChannelId: text("stream_channel_id").notNull(),
    trainerId: uuid("trainer_id").notNull(),
    clientId: uuid("client_id").notNull(),
    state: text("state").$type<ChatChannelState>().notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Set when Stream froze the channel. NULL on a `frozen` row means the
    // channel was never created in Stream (closed, nothing to read).
    frozenAt: timestamp("frozen_at", { withTimezone: true }),
    // PER-222: when the coach last wrote in the thread (the Stream webhook,
    // `message.new` from the coach). The coach's This week band counts the
    // client's messages after it as waiting. NULL = no coach message seen
    // since the column was added. Migration:
    // 20261205143000_chat_channels_coach_replied_at.sql.
    coachRepliedAt: timestamp("coach_replied_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("chat_channels_stream_channel_uq").on(
      t.streamChannelType,
      t.streamChannelId,
    ),
    index("chat_channels_trainer_idx").on(t.trainerId),
    index("chat_channels_client_idx").on(t.clientId),
  ],
);

export type ChatChannel = typeof chatChannels.$inferSelect;
export type NewChatChannel = typeof chatChannels.$inferInsert;

// ─── Chat push devices (PER-153) ─────────────────────────────────────────────
// Migration: 20261129224153_chat_push_devices.sql. Which Stream user holds
// each phone's push device, so the server can move a token to a new holder
// and release it after an offline sign-out. One row per token; the token is
// never logged.

export const CHAT_PUSH_DEVICE_PROVIDERS = ["apn", "firebase"] as const;
export type ChatPushDeviceProvider =
  (typeof CHAT_PUSH_DEVICE_PROVIDERS)[number];

export const chatPushDevices = pgTable(
  "chat_push_devices",
  {
    token: text("token").primaryKey(),
    provider: text("provider").$type<ChatPushDeviceProvider>().notNull(),
    // Cascades with the profile: the account purge deletes an erased
    // account's rows, raw tokens included (Inspector Brad, #587).
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("chat_push_devices_user_idx").on(t.userId)],
);

export type ChatPushDevice = typeof chatPushDevices.$inferSelect;

// ─── Reported translations (PER-246) ─────────────────────────────────────────
// Migration: 20261224100000_chat_translation_reports.sql. A reader said the
// translation of a chat message is wrong. It only points at the message: the
// text stays in Stream.

export const chatTranslationReports = pgTable(
  "chat_translation_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    /** The chat. */
    relationshipId: uuid("relationship_id")
      .notNull()
      .references(() => ptClientRelationships.id, { onDelete: "cascade" }),
    /** Stream's id for the message. */
    messageId: text("message_id").notNull(),
    /** The language it was translated into. */
    language: text("language").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("chat_translation_reports_once_uq").on(
      t.messageId,
      t.reporterId,
    ),
    index("chat_translation_reports_reporter_idx").on(t.reporterId),
    index("chat_translation_reports_relationship_idx").on(t.relationshipId),
  ],
);
