/**
 * Shapes of the coach notifications routes (PER-117, design C D4):
 * `GET /trainers/me/notifications`, `GET /trainers/me/today` and
 * `GET/PUT /trainers/me/notification-settings`. Kept beside the screens that
 * use them (PER-131), so `api/types.ts` stays as other tickets left it.
 */

import type { TextTranslation } from "../api/types";

export type Channel = "push" | "email" | "both" | "off";

export interface EventClient {
  id: string;
  name: string | null;
  avatarUrl: string | null;
}

/** One row of the feed. `kind` stays a string: the server may add kinds. */
export interface CoachEvent {
  id: string;
  kind: string;
  client: EventClient | null;
  relationshipId: string | null;
  entityType: string | null;
  entityId: string | null;
  payload: Record<string, unknown>;
  occurredAt: string;
  readAt: string | null;
  actionedAt: string | null;
  actionable: boolean;
  /** PER-246: of `payload.note`. */
  translations?: { note?: TextTranslation };
}

export interface FeedPage {
  data: CoachEvent[];
  nextCursor: string | null;
  unreadCount: number;
  deletedIds?: string[];
  asOf?: string;
}

export type TodayAction =
  | "review_response"
  | "nudge_client"
  | "welcome_client"
  | "resend_invite"
  | "plan_next_programme"
  | "check_in_with_client"
  | "reply";

export interface TodayItem {
  eventId: string;
  kind: string;
  client: EventClient | null;
  facts: Record<string, unknown>;
  action: string;
  occurredAt: string;
  readAt: string | null;
}

/** Design B's practice-level adherence: per area, never blended. */
export interface PracticeAdherence {
  training?: { done: number; target: number; clients: number };
  calories?: {
    daysOnTarget: number;
    daysCounted: number;
    daysNotLogged: number;
    clients: number;
  };
}

export interface ScheduleAttendee {
  clientId: string;
  name: string | null;
  status: string;
}

/** Today's bookings (design I, PER-123): the calendar's session shape. */
export interface ScheduleSession {
  id: string;
  kind: string;
  startsAt: string;
  endsAt: string;
  durationMin: number;
  location: string | null;
  workout: { id: string; name: string } | null;
  cancelledAt: string | null;
  attendees: ScheduleAttendee[];
}

export interface TodayPayload {
  queue: TodayItem[];
  counts: { total: number; byKind: Record<string, number> };
  schedule: ScheduleSession[];
  strip: PracticeAdherence;
  /** PER-223 (K1a). Absent from an older server: the panel is left out. */
  thisWeek?: ThisWeek;
  /**
   * PER-200 (K1a): records the coach's clients set in the last 7 days (only
   * clients sharing Workouts). Absent when the server couldn't read it.
   */
  clientPrsThisWeek?: number;
}

/**
 * PER-200 (K1a): a check-in's facts, on its event payload. Each fact is
 * only there while its area is shared: weight with Weight and body,
 * sessions with Workouts and records.
 */
export interface CheckInHighlights {
  weightKg?: number;
  weightChangeKg?: number;
  sessions?: { done: number; target: number | null };
  scale?: { label: string; value: number; max: number };
}

export interface QuietHours {
  enabled: boolean;
  from: string | null;
  until: string | null;
}

export interface NotificationSettings {
  channels: Record<string, Channel>;
  defaults: Record<string, Channel>;
  quietHours: QuietHours;
  timeZone: string;
  emailAvailable: boolean;
  revision: number;
  updatedAt: string | null;
}

export interface NotificationSettingsInput {
  channels?: Record<string, Channel>;
  quietHours?: QuietHours;
  expectedRevision?: number;
}

/** One area's clients on track (PER-223): x of the y it applies to. */
export interface AreaOnTrack {
  onTrack: number;
  clients: number;
}

/**
 * Clients on track per area, only against targets the coach set: Training
 * from the sessions-per-week target, the rest from the habits the coach set
 * up. An area is absent when no client counts in it.
 */
export interface OnTrackByArea {
  training?: AreaOnTrack;
  calories?: AreaOnTrack;
  water?: AreaOnTrack;
  gym?: AreaOnTrack;
  steps?: AreaOnTrack;
  sleep?: AreaOnTrack;
}

/**
 * PER-223 (K1a): the This week panel's counts, over the last 7 days and the
 * coach's active clients. Clients on track is per area, never blended.
 */
export interface ThisWeek {
  checkIns: { reviewed: number; total: number };
  sessionsLogged: number;
  onTrack: OnTrackByArea;
  programmesEnding: number;
}
