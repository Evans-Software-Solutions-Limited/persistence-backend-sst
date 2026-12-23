/**
 * Coach calendar, booked sessions and the athlete's answers (PER-144 part 2,
 * APP-I2 on iPhone; backend design I, PER-123 / #568).
 *
 * Wire shapes mirror the merged BE-I2 handlers 1:1:
 *
 *   GET    /trainers/me/calendar?from=&to=          → { data: CoachCalendarRange }
 *   POST   /trainers/me/sessions (Idempotency-Key)  → { data, series }
 *   PATCH  /trainers/me/sessions/:id?scope=this|series → { data, series }
 *   DELETE /trainers/me/sessions/:id?scope=this|series → 204
 *   GET    /users/me/coach-sessions?from=&to=       → { data: MyCoachSessions }
 *   POST   /users/me/coach-sessions/:id/respond     → { data }
 *
 * Sessions are the only things with times: assigned workouts stay dateless
 * (product rule; booking a session with a time is allowed).
 *
 * Offline (design I): the coach's calendar for the visible week ± 2 weeks
 * lives in `cached_coach_calendar`, the athlete's upcoming sessions in
 * `cached_my_coach_sessions`. Session writes and the athlete's answers are
 * queued; edits carry the session's revision.
 */

export type SessionKind =
  | "in_person"
  | "video"
  | "check_in_call"
  | "own_training";

export type AttendeeStatus = "invited" | "accepted" | "declined" | "cancelled";

export type SessionScope = "this" | "series";

export type SessionAttendee = {
  clientId: string;
  relationshipId: string;
  name: string | null;
  avatarUrl: string | null;
  status: AttendeeStatus;
  remindedAt: string | null;
};

export type CoachSession = {
  id: string;
  kind: SessionKind;
  startsAt: string;
  endsAt: string;
  durationMin: number;
  location: string | null;
  videoUrl: string | null;
  workout: { id: string; name: string } | null;
  seriesId: string | null;
  notes: string | null;
  reminderMinutes: number | null;
  cancelledAt: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
  attendees: SessionAttendee[];
};

export type CalendarFormDue = {
  requestId: string;
  formId: string;
  formTitle: string;
  client: { id: string; name: string | null; avatarUrl: string | null };
  dueAt: string;
  status: string;
  late: boolean;
};

/** `GET /trainers/me/calendar`'s `data`. */
export type CoachCalendarRange = {
  from: string;
  to: string;
  sessions: CoachSession[];
  formsDue: CalendarFormDue[];
  asOf: string;
};

/** The dates one read covered: `[from, to)`. */
export type CalendarSpan = Pick<CoachCalendarRange, "from" | "to">;

/** A queued edit or cancel, as the phone replays it over the server's copy. */
export type QueuedSessionWrite = {
  sessionId: string;
  scope: SessionScope;
  cancel: boolean;
  /** When the coach made it. */
  at: string;
  workoutName: string | null;
};

/**
 * What the phone keeps (`cached_coach_calendar`, one row per coach): one list
 * of sessions and forms, and the dates it is complete for. `from`/`to` are
 * the weeks the calendar last browsed; `today` is the weeks around today,
 * which Coach Today reads (PER-247). A date in neither isn't loaded, whatever
 * the list holds. `conflict` notes that a queued edit lost to a change made
 * on another device, so the calendar can say so once.
 */
export type CoachCalendarCache = CoachCalendarRange & {
  conflict?: boolean;
  /** Absent until Today has read, or in a row an older version wrote. */
  today?: CalendarSpan;
  /**
   * The server's copy of each session a queued write changes. `sessions`
   * holds what the phone shows: these with the queued writes replayed.
   */
  originals?: Record<string, CoachSession>;
  /** Queued edits and cancels by queue row id; not in older versions. */
  queued?: Record<string, QueuedSessionWrite>;
  /**
   * Per queued "this and later" edit that may already be on the server
   * (queue row id): the later occurrences the phone held when it was sent,
   * id → revision. Only these, still at these revisions, move on if the
   * replay turns out to be ours.
   */
  seriesBases?: Record<string, Record<string, number>>;
};

/** `POST /trainers/me/sessions` body. */
export type NewCoachSession = {
  kind: SessionKind;
  startsAt: string;
  durationMin: number;
  location?: string | null;
  videoUrl?: string | null;
  workoutId?: string | null;
  notes?: string | null;
  reminderMinutes?: number | null;
  clientIds?: string[];
  /**
   * `count` sessions in all. PER-195: `weekdays` (ISO, 1 = Monday … 7 =
   * Sunday) repeats on several days ("Weekly · Mon and Thu"); the start's
   * own day is always one of them. `timeZone` is the phone's IANA zone,
   * so the server lays the series out on the days the coach picked.
   */
  repeat?: {
    frequency: "weekly";
    count: number;
    weekdays?: number[];
    timeZone?: string;
  };
};

/** `PATCH /trainers/me/sessions/:id` body. */
export type CoachSessionPatch = Partial<Omit<NewCoachSession, "repeat">> & {
  /** PER-195: the phone's IANA zone, sent with a move. */
  timeZone?: string;
  expectedRevision?: number;
};

/** A create or edit the server accepted: the session and its series. */
export type CoachSessionWrite = {
  data: CoachSession;
  series: CoachSession[];
};

/** One of the athlete's own bookings (no notes, no other attendees). */
export type MyCoachSession = {
  id: string;
  kind: SessionKind;
  startsAt: string;
  endsAt: string;
  durationMin: number;
  location: string | null;
  videoUrl: string | null;
  workout: { id: string; name: string } | null;
  seriesId: string | null;
  reminderMinutes: number | null;
  cancelledAt: string | null;
  revision: number;
  updatedAt: string;
  status: AttendeeStatus;
  coach: { id: string; name: string | null; avatarUrl: string | null };
};

/** `GET /users/me/coach-sessions`'s `data` (`cached_my_coach_sessions`). */
export type MyCoachSessions = {
  sessions: MyCoachSession[];
  from: string;
  to: string;
  asOf: string;
};

export type SessionAnswer = "accepted" | "declined";

/**
 * A workout the coach made, for the sheet's "Workout" row. PER-195: `from`
 * names the client's programme it comes from ("Upper B · from Lean bulk").
 */
export type SessionWorkoutOption = { id: string; name: string; from?: string };
