import { t, translator } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver, type ServerFieldMap } from "@/shared/form";
import type {
  CoachSession,
  CoachSessionPatch,
  NewCoachSession,
  SessionKind,
} from "@/domain/models/coachCalendar";
import {
  addDays,
  clock,
  dayKey,
  isoWeekday,
  parseDay,
} from "@/domain/services/coachCalendar.service";

/**
 * The C4c schedule sheet on iPhone (PER-144 part 2) as a react-hook-form
 * with a TypeBox schema (PER-147 rule). Ported from the web's
 * `calendar/scheduleForm.ts` (#581) so both check the same things. The
 * limits mirror `POST /trainers/me/sessions` (#568): 5–720 minutes, a
 * 200-character place, an https video link, reminders of 15 minutes to
 * 7 days, up to 26 weekly occurrences and 50 clients. The server keeps the
 * final say; its 422/404 answers land on these fields.
 */

export const LOCATION_MAX = 200;
export const VIDEO_URL_MAX = 2000;
export const NOTES_MAX = 2000;
export const MAX_ATTENDEES = 50;
export const MAX_OCCURRENCES = 26;

export const LENGTH_OPTIONS = [15, 30, 45, 60, 75, 90, 120, 180];
/** 0 = no reminder. The scheduler runs every 15 minutes, so 15 is the least. */
export const REMINDER_OPTIONS = [0, 15, 30, 60, 120, 1440];
/** 1 = doesn't repeat. */
export const REPEAT_OPTIONS = [1, 2, 4, 6, 8, 12, MAX_OCCURRENCES];
/** PER-195: the sheet's times, every 15 minutes (phones have no time field). */
export const TIME_STEP_MIN = 15;

export interface ScheduleValues {
  kind: SessionKind;
  clientIds: string[];
  date: string;
  time: string;
  durationMin: number;
  location: string;
  videoUrl: string;
  workoutId: string;
  repeatWeeks: number;
  /**
   * PER-195 (C4c "Weekly · Mon and Thu"): the ISO weekdays (1 = Monday …
   * 7 = Sunday) a repeat falls on besides the date's own day.
   */
  repeatDays: number[];
  reminderMinutes: number;
  notes: string;
}

/** The English; the form shows its own language. */
export const TIME_MESSAGE = translator("en")("train:schedule.time");

const HTTPS = "^https://\\S+$";

export const scheduleSchema = Type.Object({
  kind: Type.Union([
    Type.Literal("in_person"),
    Type.Literal("video"),
    Type.Literal("check_in_call"),
    Type.Literal("own_training"),
  ]),
  clientIds: Type.Array(Type.String(), {
    maxItems: MAX_ATTENDEES,
    errorMessage: () => t("train:schedule.maxClients", { max: MAX_ATTENDEES }),
  }),
  date: Type.String({
    pattern: "^\\d{4}-\\d{2}-\\d{2}$",
    errorMessage: () => t("train:schedule.date"),
  }),
  time: Type.String({
    pattern: "^([01]\\d|2[0-3]):[0-5]\\d$",
    errorMessage: () => t("train:schedule.time"),
  }),
  durationMin: Type.Integer({
    minimum: 5,
    maximum: 720,
    errorMessage: () => t("train:schedule.length"),
  }),
  location: Type.String({
    maxLength: LOCATION_MAX,
    errorMessage: () => t("train:schedule.place"),
  }),
  videoUrl: Type.Union(
    [
      Type.Literal(""),
      Type.String({ pattern: HTTPS, maxLength: VIDEO_URL_MAX }),
    ],
    { errorMessage: () => t("train:schedule.videoUrl") },
  ),
  workoutId: Type.String(),
  repeatWeeks: Type.Integer({ minimum: 1, maximum: MAX_OCCURRENCES }),
  repeatDays: Type.Array(Type.Integer({ minimum: 1, maximum: 7 }), {
    maxItems: 7,
  }),
  reminderMinutes: Type.Integer({ minimum: 0, maximum: 10080 }),
  notes: Type.String({
    maxLength: NOTES_MAX,
    errorMessage: () => t("train:schedule.notes"),
  }),
});

/** "7:00" and "0700" are read as 07:00 (phones have no time input). */
export function normaliseTime(raw: string): string {
  const t = raw.trim().replace(".", ":");
  const m = /^(\d{1,2}):?(\d{2})$/.exec(t);
  if (!m) return t;
  return `${m[1]!.padStart(2, "0")}:${m[2]}`;
}

/** The server trims text before it checks it. */
const prepare = (v: ScheduleValues): ScheduleValues => ({
  ...v,
  time: normaliseTime(v.time),
  // Only the place field for this kind is checked (and sent). A hidden
  // field's leftover value can't block Schedule; the form keeps the raw
  // values, so switching back shows what was typed.
  location: v.kind === "in_person" ? v.location.trim() : "",
  videoUrl:
    v.kind === "video" ? v.videoUrl.trim().replace(/^https:/i, "https:") : "",
  notes: v.notes.trim(),
});

/** The local date and time as an instant; null when they don't parse. */
export function startsAtOf(
  v: Pick<ScheduleValues, "date" | "time">,
): Date | null {
  const day = parseDay(v.date);
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(normaliseTime(v.time));
  if (!day || !m) return null;
  day.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return day;
}

/**
 * Cross-field rules: your own training has no clients; a client session
 * needs one; a new session can't start in the past.
 */
export function scheduleRules(
  v: ScheduleValues,
  { isNew, now = new Date() }: { isNew: boolean; now?: Date },
): Partial<Record<string, string>> {
  const out: Partial<Record<string, string>> = {};
  if (v.kind === "own_training" && v.clientIds.length > 0) {
    out.clientIds = t("train:schedule.ownNoClients");
  }
  if (isNew && v.kind !== "own_training" && v.clientIds.length === 0) {
    out.clientIds = t("train:schedule.pickWho");
  }
  const start = startsAtOf(v);
  if (isNew && start && start.getTime() < now.getTime()) {
    out.time = t("train:schedule.past");
  }
  if (isNew && repeatCount(v) > MAX_OCCURRENCES) {
    out.repeatWeeks = t("train:schedule.seriesMax", { max: MAX_OCCURRENCES });
  }
  return out;
}

/**
 * The ISO weekdays a repeat falls on: the chosen ones and the date's own
 * day, in week order.
 */
export function repeatWeekdays(
  v: Pick<ScheduleValues, "date" | "repeatDays">,
): number[] {
  const day = parseDay(v.date);
  const days = new Set(v.repeatDays);
  if (day) days.add(isoWeekday(day));
  return [...days].sort((a, b) => a - b);
}

/** Sessions a repeat books in all: its weeks times its days. */
export function repeatCount(
  v: Pick<ScheduleValues, "date" | "repeatDays" | "repeatWeeks">,
): number {
  return v.repeatWeeks <= 1
    ? 1
    : v.repeatWeeks * Math.max(1, repeatWeekdays(v).length);
}

/** The weeks a repeat on `days` weekdays can run for (26 sessions at most). */
export function weekOptions(days: number): number[] {
  return REPEAT_OPTIONS.filter(
    (n) => n === 1 || n * Math.max(1, days) <= MAX_OCCURRENCES,
  );
}

/** The sheet's times: every 15 minutes, plus the current one off the grid. */
export function timeOptions(current: string): string[] {
  const out: string[] = [];
  for (let m = 0; m < 24 * 60; m += TIME_STEP_MIN) {
    out.push(`${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`);
  }
  const now = normaliseTime(current);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(now) && !out.includes(now)
    ? [...out, now].sort()
    : out;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

export function scheduleResolver(
  isNew: boolean,
  now: () => Date = () => new Date(),
) {
  return schemaResolver<ScheduleValues>(scheduleSchema, {
    prepare,
    refine: (v: ScheduleValues) => scheduleRules(v, { isNew, now: now() }),
  });
}

/** 422 `invalid_session` and Elysia's schema errors land on fields. */
export const SCHEDULE_SERVER_FIELDS: ServerFieldMap<ScheduleValues> = {
  videoUrl: {
    field: "videoUrl",
    get message() {
      return t("train:schedule.videoUrl");
    },
  },
  startsAt: {
    field: "time",
    get message() {
      return t("train:schedule.startsAt");
    },
  },
  durationMin: {
    field: "durationMin",
    get message() {
      return t("train:schedule.length");
    },
  },
  location: {
    field: "location",
    get message() {
      return t("train:schedule.place");
    },
  },
  notes: {
    field: "notes",
    get message() {
      return t("train:schedule.notes");
    },
  },
  reminderMinutes: { field: "reminderMinutes" },
  clientIds: { field: "clientIds" },
};

/** The route's 422 names a field only in its message. */
export const SCHEDULE_MESSAGE_FIELDS = ["videoUrl", "startsAt"] as const;

/** Refusals that aren't about one field (#568). */
export const SCHEDULE_REFUSALS: Record<string, string> = {
  get not_your_client() {
    return t("train:schedule.notYourClient");
  },
  get revision_conflict() {
    return t("train:schedule.conflict");
  },
  get session_cancelled() {
    return t("train:schedule.cancelled");
  },
  get session_not_found() {
    return t("train:schedule.notFound");
  },
};

export const WORKOUT_GONE = "That workout isn't in your library any more.";

/** Next whole hour, as the sheet's starting point. */
export function nextHour(now: Date): Date {
  const d = new Date(now);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

/** A start on `day` at the next whole hour (or 09:00 on a later day). */
export function suggestedStart(day: Date, now: Date): Date {
  if (dayKey(day) === dayKey(now)) return nextHour(now);
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9);
  return start.getTime() < now.getTime() ? nextHour(now) : start;
}

export function blankValues({
  kind = "in_person",
  clientIds = [],
  start,
}: {
  kind?: SessionKind;
  clientIds?: string[];
  start: Date;
}): ScheduleValues {
  return {
    kind,
    clientIds,
    date: dayKey(start),
    time: clock(start),
    durationMin: 60,
    location: "",
    videoUrl: "",
    workoutId: "",
    repeatWeeks: 1,
    repeatDays: [],
    reminderMinutes: kind === "own_training" ? 0 : 120,
    notes: "",
  };
}

/** The sheet filled from a session, for Edit. */
export function sessionValues(s: CoachSession): ScheduleValues {
  const start = new Date(s.startsAt);
  return {
    kind: s.kind,
    clientIds: s.attendees
      .filter((a) => a.status !== "cancelled")
      .map((a) => a.clientId),
    date: dayKey(start),
    time: clock(start),
    durationMin: s.durationMin,
    location: s.location ?? "",
    videoUrl: s.videoUrl ?? "",
    workoutId: s.workout?.id ?? "",
    repeatWeeks: 1,
    repeatDays: [],
    reminderMinutes: s.reminderMinutes ?? 0,
    notes: s.notes ?? "",
  };
}

/** The phone's IANA zone ("Australia/Sydney"), or undefined if unknown. */
export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * `timeZone` is where the date, time and weekdays were picked (the phone):
 * the server lays a repeat out there, not in the profile's zone (PER-195).
 */
export function toNewSession(
  v: ScheduleValues,
  timeZone: string | undefined = deviceTimeZone(),
): NewCoachSession {
  const start = startsAtOf(v)!;
  const p = prepare(v);
  const weekdays = repeatWeekdays(v);
  return {
    kind: v.kind,
    startsAt: start.toISOString(),
    durationMin: v.durationMin,
    location: p.kind === "in_person" ? p.location || null : null,
    videoUrl: p.kind === "video" ? p.videoUrl || null : null,
    workoutId: v.workoutId || null,
    notes: p.notes || null,
    reminderMinutes:
      v.kind === "own_training" || v.reminderMinutes === 0
        ? null
        : v.reminderMinutes,
    clientIds: v.kind === "own_training" ? [] : v.clientIds,
    ...(v.repeatWeeks > 1
      ? {
          repeat: {
            frequency: "weekly" as const,
            count: repeatCount(v),
            // One day is the plain weekly repeat the server always took.
            ...(weekdays.length > 1 ? { weekdays } : {}),
            ...(timeZone ? { timeZone } : {}),
          },
        }
      : {}),
  };
}

/**
 * Only what changed is sent, so a series edit moves just those fields. A
 * move carries the phone's zone, so the server shifts a series' later
 * occurrences keeping their local time where the coach is (PER-195).
 */
export function toPatch(
  before: CoachSession,
  v: ScheduleValues,
  timeZone: string | undefined = deviceTimeZone(),
): CoachSessionPatch {
  const next = toNewSession({ ...v, repeatWeeks: 1 });
  const was = toNewSession({ ...sessionValues(before), repeatWeeks: 1 });
  const patch: CoachSessionPatch = { expectedRevision: before.revision };
  const keys = [
    "kind",
    "startsAt",
    "durationMin",
    "location",
    "videoUrl",
    "workoutId",
    "notes",
    "reminderMinutes",
  ] as const;
  for (const k of keys) {
    if (next[k] !== was[k]) (patch as Record<string, unknown>)[k] = next[k];
  }
  if (patch.startsAt !== undefined && timeZone) patch.timeZone = timeZone;
  return patch;
}

/** True when the patch has nothing to send. */
export function isEmptyPatch(p: CoachSessionPatch): boolean {
  return Object.keys(p).every((k) => k === "expectedRevision");
}

/** The usual choices, plus the current one when it isn't among them. */
export function withCurrent(options: number[], current: number): number[] {
  return options.includes(current) || !Number.isFinite(current)
    ? options
    : [...options, current].sort((a, b) => a - b);
}

/** Dates the sheet offers (DateCalendarModal's minimum) for a new session. */
export function earliestDay(now: Date): string {
  return dayKey(now);
}

/** The last day a new session can start: the calendar shows a year ahead. */
export function latestDay(now: Date): string {
  return dayKey(addDays(now, 365));
}
