import type { CoachTranslations } from "./coachText";

/**
 * Coach notifications, Today and notification settings (PER-131 part 2,
 * APP-C3 on iPhone; backend design C D4, PER-117).
 *
 * Wire shapes mirror the merged BE-C2 handlers 1:1:
 *
 *   GET  /trainers/me/notifications          → CoachFeedPage (latest 200)
 *   POST /trainers/me/notifications/read     → { ids } | { all: true }
 *   POST /trainers/me/notifications/dismiss  → CoachEventRemoval
 *   GET  /trainers/me/today                  → { data: CoachTodayPayload }
 *   POST /trainers/me/today/:eventId/actioned
 *   GET/PUT /trainers/me/notification-settings → CoachNotificationSettings
 *
 * The phone keeps the latest feed, Today and the settings in SQLite
 * (`cached_coach_notifications`, `cached_coach_today`,
 * `cached_coach_notification_settings`). Read and actioned marks are queued
 * (design C D6), so they work offline.
 */

/** The feed keeps the latest 200 (the route's maximum page). */
export const COACH_FEED_LIMIT = 200;

export type CoachChannel = "push" | "email" | "both" | "off";

export type CoachEventClient = {
  id: string;
  name: string | null;
  avatarUrl: string | null;
};

/** One row of the feed. `kind` stays a string: the server may add kinds. */
export type CoachEvent = {
  id: string;
  kind: string;
  client: CoachEventClient | null;
  relationshipId: string | null;
  entityType: string | null;
  entityId: string | null;
  payload: Record<string, unknown>;
  occurredAt: string;
  readAt: string | null;
  actionedAt: string | null;
  actionable: boolean;
} & /** Of `payload.note`. */ CoachTranslations<"note">;

export type CoachFeedPage = {
  data: CoachEvent[];
  nextCursor: string | null;
  unreadCount: number;
  deletedIds?: string[];
  asOf?: string;
};

/** What the coach takes off the Notifications page (PER-242). */
export type CoachEventRemoval = {
  ids: string[];
  /** "Clear all" with more than one page: the older events too, as filtered. */
  older?: {
    /** The last event loaded. */
    than: Pick<CoachEvent, "occurredAt" | "id">;
    kinds?: string[];
    clientIds?: string[];
  };
};

export type CoachTodayItem = {
  eventId: string;
  kind: string;
  client: CoachEventClient | null;
  facts: Record<string, unknown>;
  action: string;
  occurredAt: string;
  readAt: string | null;
};

/** Design B's practice-level adherence: per area, never blended. */
export type CoachPracticeAdherence = {
  training?: { done: number; target: number; clients: number };
  calories?: {
    daysOnTarget: number;
    daysCounted: number;
    daysNotLogged: number;
    clients: number;
  };
};

export type CoachScheduleAttendee = {
  clientId: string;
  name: string | null;
  status: string;
};

/** Today's bookings (design I, PER-123): the calendar's session shape. */
export type CoachScheduleSession = {
  id: string;
  kind: string;
  startsAt: string;
  endsAt: string;
  durationMin: number;
  location: string | null;
  workout: { id: string; name: string } | null;
  cancelledAt: string | null;
  attendees: CoachScheduleAttendee[];
};

export type CoachTodayPayload = {
  queue: CoachTodayItem[];
  counts: { total: number; byKind: Record<string, number> };
  schedule: CoachScheduleSession[];
  strip: CoachPracticeAdherence;
};

export type CoachQuietHours = {
  enabled: boolean;
  from: string | null;
  until: string | null;
};

export type CoachNotificationSettings = {
  channels: Record<string, CoachChannel>;
  defaults: Record<string, CoachChannel>;
  quietHours: CoachQuietHours;
  timeZone: string;
  emailAvailable: boolean;
  revision: number;
  updatedAt: string | null;
};

export type CoachNotificationSettingsInput = {
  channels?: Record<string, CoachChannel>;
  quietHours?: CoachQuietHours;
  expectedRevision?: number;
};
