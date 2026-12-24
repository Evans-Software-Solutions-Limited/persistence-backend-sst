import { t } from "@persistence/i18n";
import type {
  AttendeeStatus,
  CalendarFormDue,
  CoachCalendarCache,
  CoachCalendarRange,
  CoachSession,
  CoachSessionPatch,
  MyCoachSession,
  NewCoachSession,
  SessionKind,
  SessionScope,
} from "@/domain/models/coachCalendar";

/**
 * Calendar rules and wording for the iPhone C4b day agenda, the C4c sheet
 * and the athlete's upcoming sessions (PER-144 part 2). Ported from the
 * web's `coach/calendar/lib.ts` (#581) so both say the same thing. Times
 * show in the phone's own time zone; the server works in instants.
 *
 * Pure: no React, no storage.
 */

const DAY_MS = 86_400_000;

export const KIND_LABEL: Record<SessionKind, string> = {
  get in_person() {
    return t("coach:kinds.inPerson");
  },
  get video() {
    return t("coach:kinds.video");
  },
  get check_in_call() {
    return t("coach:kinds.checkInCall");
  },
  get own_training() {
    return t("coach:kinds.ownTraining");
  },
};

/** The same kinds inside a line: "Cancelled · in person". */
const KIND_INLINE: Record<SessionKind, string> = {
  get in_person() {
    return t("coach:kindsInline.inPerson");
  },
  get video() {
    return t("coach:kindsInline.video");
  },
  get check_in_call() {
    return t("coach:kindsInline.checkInCall");
  },
  get own_training() {
    return t("coach:kindsInline.ownTraining");
  },
};

/** The five-colour key from the canvas (C4a/C4b). */
export const KIND_TONE: Record<SessionKind | "forms", string> = {
  in_person: "#A78BFA",
  video: "#60A5FA",
  check_in_call: "#FB923C",
  own_training: "#22D3EE",
  forms: "#8A8A98",
};

export const STATUS_LABEL: Record<AttendeeStatus, string> = {
  get invited() {
    return t("coach:calendar.status.invited");
  },
  get accepted() {
    return t("coach:calendar.status.accepted");
  },
  get declined() {
    return t("coach:calendar.status.declined");
  },
  get cancelled() {
    return t("coach:calendar.status.cancelled");
  },
};

/** Kinds a client session can be (C4c tabs from Client Detail). */
export const CLIENT_KINDS: SessionKind[] = [
  "in_person",
  "video",
  "check_in_call",
];
/** From the calendar the coach can also book their own training. */
export const ALL_KINDS: SessionKind[] = [...CLIENT_KINDS, "own_training"];

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
] as const;

const pad = (n: number) => String(n).padStart(2, "0");

// ── Dates ────────────────────────────────────────────────────────────────────

/** Local midnight on the Monday of `d`'s week. */
export function weekStart(d: Date): Date {
  const out = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  out.setDate(out.getDate() - ((out.getDay() + 6) % 7));
  return out;
}

export function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

/** Local midnight of `d`. */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** `YYYY-MM-DD` for the local day. */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A `YYYY-MM-DD` as local midnight; null when it isn't a real date. */
export function parseDay(raw: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw ?? "");
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dayKey(d) === raw ? d : null;
}

/** `HH:MM`, local. */
export function clock(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "Thu 30 Oct". */
export function longDay(d: Date): string {
  return t("coach:days.weekdayDate", {
    weekday: weekdayName(d),
    date: dayAndMonth(d),
  });
}

/** "30 Oct". */
export function dayAndMonth(d: Date): string {
  return t("coach:days.dayMonth", { day: d.getDate(), month: monthShort(d) });
}

/** "Oct". */
export function monthShort(d: Date): string {
  return t(`coach:months.${MONTHS[d.getMonth()]!}`);
}

/** "October". */
export function monthLong(d: Date): string {
  return t(`coach:monthsLong.${MONTHS[d.getMonth()]!}`);
}

/** "Mon" (the week strip's letters). */
export function weekdayName(d: Date): string {
  return t(`coach:days.${WEEKDAYS[d.getDay()]!}`);
}

/** "Monday" for an ISO weekday (1 = Monday … 7 = Sunday). */
export function weekdayLong(isoDay: number): string {
  return t(`coach:days.long.${WEEKDAYS[isoDay % 7]!}`);
}

/** ISO weekday of the local day: 1 = Monday … 7 = Sunday. */
export function isoWeekday(d: Date): number {
  return d.getDay() === 0 ? 7 : d.getDay();
}

/** "a, b and c". */
export function listOf(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return t("coach:words.listEnd", {
    start: names.slice(0, -1).join(", "),
    last: names[names.length - 1],
  });
}

/** "Mon", "Mon and Thu", "Mon, Wed and Fri" (ISO weekdays, week order). */
export function weekdaysLabel(isoDays: readonly number[]): string {
  const names = [...new Set(isoDays)]
    .filter((d) => d >= 1 && d <= 7)
    .sort((a, b) => a - b)
    .map((d) => t(`coach:days.${WEEKDAYS[d % 7]!}`));
  return listOf(names);
}

/** C4c "Weekly · Mon and Thu". */
export function weeklyLabel(isoDays: readonly number[]): string {
  return t("coach:calendar.weekly", { days: weekdaysLabel(isoDays) });
}

/**
 * The weekdays a session's series falls on, from the live occurrences the
 * phone holds; just its own day when it doesn't repeat.
 */
export function seriesWeekdays(
  session: CoachSession,
  sessions: readonly CoachSession[],
): number[] {
  const own = isoWeekday(new Date(session.startsAt));
  if (!session.seriesId) return [own];
  const days = sessions
    .filter((s) => s.seriesId === session.seriesId && !s.cancelledAt)
    .map((s) => isoWeekday(new Date(s.startsAt)));
  return [...new Set([own, ...days])].sort((a, b) => a - b);
}

/**
 * The starts of a repeat as the phone shows it before the server answers:
 * `count` in all, on the given ISO weekdays (the first's own day always
 * among them), each at the first one's local time. The server works the
 * same out in the coach's zone (`weeklyDayStarts`).
 */
export function repeatStarts(
  first: Date,
  count: number,
  weekdays: readonly number[] = [],
): Date[] {
  const days = new Set([isoWeekday(first), ...weekdays]);
  const starts = [first];
  for (let i = 1; starts.length < count && i < 7 * count; i += 1) {
    const next = addDays(first, i);
    if (days.has(isoWeekday(next))) starts.push(next);
  }
  return starts;
}

export function sameDay(a: Date, b: Date): boolean {
  return dayKey(a) === dayKey(b);
}

/** ISO week number (weeks start on Monday). */
export function isoWeek(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(t.getUTCFullYear(), 0, 1);
  return Math.ceil(((t.getTime() - yearStart) / DAY_MS + 1) / 7);
}

/** "Week 44 · 27 Oct – 2 Nov". */
export function weekTitle(start: Date): string {
  const end = addDays(start, 6);
  return t("coach:calendar.weekTitle", {
    week: isoWeek(start),
    from: dayAndMonth(start),
    to: dayAndMonth(end),
  });
}

/** The seven days of the week starting `start`. */
export function weekDays(start: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** "45 min", "1 h", "1 h 30 min". */
export function lengthLabel(min: number): string {
  if (min < 60) return t("coach:days.minutes", { number: min });
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m
    ? t("coach:days.hoursMinutes", { hours: h, minutes: m })
    : t("coach:days.hours", { number: h });
}

/** "15 min", "2 h", "1 day". */
export function reminderLabel(min: number): string {
  if (min % 1440 === 0) {
    return t("coach:days.count", { count: min / 1440 });
  }
  return lengthLabel(min);
}

// ── The cached range (visible week ± 2 weeks) ───────────────────────────────

/** Weeks either side of the visible one that are read and kept (design I). */
export const CALENDAR_MARGIN_DAYS = 14;

/** The range read for a visible week: that week ± 2 weeks (35 days ≤ 62). */
export function calendarWindow(week: Date): { from: Date; to: Date } {
  const start = weekStart(week);
  return {
    from: addDays(start, -CALENDAR_MARGIN_DAYS),
    to: addDays(start, 7 + CALENDAR_MARGIN_DAYS),
  };
}

/** True when a cached range holds every day of `[from, to)`. */
export function rangeCovers(
  range: Pick<CoachCalendarRange, "from" | "to"> | null,
  from: Date,
  to: Date,
): boolean {
  if (!range) return false;
  return (
    new Date(range.from).getTime() <= from.getTime() &&
    new Date(range.to).getTime() >= to.getTime()
  );
}

/**
 * What the phone holds for `[from, to)`, or null when neither the weeks last
 * browsed nor the weeks around today cover all of it.
 */
export function cachedRange(
  cache: CoachCalendarCache | null,
  from: Date,
  to: Date,
): CoachCalendarRange | null {
  if (!cache) return null;
  const { sessions, formsDue, asOf } = cache;
  const span = [cache, cache.today].find((s) =>
    rangeCovers(s ?? null, from, to),
  );
  return span
    ? { from: span.from, to: span.to, sessions, formsDue, asOf }
    : null;
}

// ── Sessions ─────────────────────────────────────────────────────────────────

/** The booked people on a session (not cancelled by ending coaching). */
export function bookedAttendees(s: CoachSession) {
  return s.attendees.filter((a) => a.status !== "cancelled");
}

export function personName(name: string | null | undefined): string {
  return name?.trim() || t("coach:calendar.client");
}

export function firstNameOf(name: string | null | undefined): string {
  return personName(name).split(/\s+/)[0]!;
}

/** Row title: the client, a group, or "Your training". */
export function sessionTitle(s: CoachSession): string {
  if (s.kind === "own_training") return KIND_LABEL.own_training;
  const people = bookedAttendees(s);
  if (people.length === 1) return personName(people[0]!.name);
  if (people.length > 1)
    return t("coach:today.groupBooked", { number: people.length });
  return KIND_LABEL[s.kind];
}

/**
 * C4b row subtitle: "In person · Studio A · 1 h", "Video call · 45 min",
 * "Lower A" for your own training, "Cancelled · in person".
 */
export function agendaSubtitle(s: CoachSession): string {
  if (s.cancelledAt) {
    return t("coach:calendar.cancelledKind", { kind: KIND_INLINE[s.kind] });
  }
  if (s.kind === "own_training") {
    return s.workout?.name ?? t("coach:words.training");
  }
  const parts: string[] = [KIND_LABEL[s.kind]];
  if (s.kind === "in_person" && s.location) parts.push(s.location);
  parts.push(lengthLabel(s.durationMin));
  return parts.join(" · ");
}

/** Edit and Cancel are offered until a session starts (as on the web). */
export function canChange(s: CoachSession, now: Date): boolean {
  return !s.cancelledAt && new Date(s.startsAt).getTime() > now.getTime();
}

export type AgendaPill = "done" | "next" | "cancelled" | "declined" | null;

export const PILL_LABEL: Record<Exclude<AgendaPill, null>, string> = {
  get done() {
    return t("coach:events.done");
  },
  get next() {
    return t("coach:calendar.next");
  },
  get cancelled() {
    return t("coach:calendar.status.cancelled");
  },
  get declined() {
    return t("coach:calendar.status.declined");
  },
};

export type AgendaSessionItem = {
  type: "session";
  key: string;
  session: CoachSession;
  time: string;
  tone: string;
  title: string;
  subtitle: string;
  pill: AgendaPill;
};

export type AgendaFormsItem = {
  type: "forms";
  key: string;
  /** "Daily check-ins" / "Weekly check-in". */
  title: string;
  /** "3 clients". */
  detail: string;
  late: number;
  clients: { id: string; name: string; late: boolean }[];
};

export type AgendaItem = AgendaSessionItem | AgendaFormsItem;

export function clientsLabel(n: number): string {
  return t("coach:words.clients", { count: n });
}

/** "Daily check-in" with more than one client reads "Daily check-ins". */
function formsTitle(title: string, n: number): string {
  if (n < 2 || /s$/i.test(title)) return title;
  return t("coach:calendar.formTitles", { title });
}

/** Forms due on one day, one row per form. */
export function formsDueForDay(
  forms: readonly CalendarFormDue[],
  day: Date,
): AgendaFormsItem[] {
  const groups = new Map<string, CalendarFormDue[]>();
  for (const f of forms) {
    if (!sameDay(new Date(f.dueAt), day)) continue;
    const list = groups.get(f.formId) ?? [];
    list.push(f);
    groups.set(f.formId, list);
  }
  return [...groups.entries()].map(([formId, items]) => ({
    type: "forms" as const,
    key: `forms|${dayKey(day)}|${formId}`,
    title: formsTitle(items[0]!.formTitle, items.length),
    detail: clientsLabel(items.length),
    late: items.filter((i) => i.late).length,
    clients: items.map((i) => ({
      id: i.client.id,
      name: personName(i.client.name),
      late: i.late,
    })),
  }));
}

/**
 * One day of the C4b agenda: sessions by start time (the next one today
 * marked Next, finished ones Done), then that day's forms due.
 */
export function agendaForDay(
  range: Pick<CoachCalendarRange, "sessions" | "formsDue"> | null,
  day: Date,
  now: Date,
): AgendaItem[] {
  if (!range) return [];
  const sessions = range.sessions
    .filter((s) => sameDay(new Date(s.startsAt), day))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const next = sessions.find(
    (s) => !s.cancelledAt && new Date(s.startsAt).getTime() > now.getTime(),
  );
  const isToday = sameDay(day, now);
  const items: AgendaItem[] = sessions.map((s) => {
    const people = bookedAttendees(s);
    let pill: AgendaPill = null;
    if (s.cancelledAt) pill = "cancelled";
    else if (people.length === 1 && people[0]!.status === "declined") {
      pill = "declined";
    } else if (new Date(s.endsAt).getTime() <= now.getTime()) pill = "done";
    else if (isToday && next?.id === s.id) pill = "next";
    return {
      type: "session",
      key: s.id,
      session: s,
      time: clock(new Date(s.startsAt)),
      tone: KIND_TONE[s.kind],
      title: sessionTitle(s),
      subtitle: agendaSubtitle(s),
      pill,
    };
  });
  return [...items, ...formsDueForDay(range.formsDue, day)];
}

/** Up to three dots under a day in the week strip: its kinds, then forms. */
export function dayDots(
  range: Pick<CoachCalendarRange, "sessions" | "formsDue"> | null,
  day: Date,
): string[] {
  if (!range) return [];
  const tones: string[] = [];
  const sorted = range.sessions
    .filter((s) => !s.cancelledAt && sameDay(new Date(s.startsAt), day))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  for (const s of sorted) {
    const tone = KIND_TONE[s.kind];
    if (!tones.includes(tone)) tones.push(tone);
  }
  if (range.formsDue.some((f) => sameDay(new Date(f.dueAt), day))) {
    tones.push(KIND_TONE.forms);
  }
  return tones.slice(0, 3);
}

// ── Optimistic writes (what the phone shows before the server answers) ─────

/** `local-…` ids for sessions made offline. */
export function isLocalSessionId(id: string): boolean {
  return id.startsWith("local-");
}

/**
 * The sessions a queued create stands for: one per weekly occurrence, the
 * first with the local id, the rest `<id>-2`, `<id>-3`…, sharing it as
 * their series. Attendee names come from the coach's roster.
 */
export function localSessions(
  input: NewCoachSession,
  localId: string,
  opts: {
    names: Record<string, string>;
    workoutName: string | null;
    nowIso: string;
  },
): CoachSession[] {
  const count = input.repeat?.count ?? 1;
  const first = new Date(input.startsAt);
  const starts = repeatStarts(first, count, input.repeat?.weekdays);
  return starts.map((start, i) => {
    return {
      id: i === 0 ? localId : `${localId}-${i + 1}`,
      kind: input.kind,
      startsAt: start.toISOString(),
      endsAt: new Date(
        start.getTime() + input.durationMin * 60_000,
      ).toISOString(),
      durationMin: input.durationMin,
      location: input.location ?? null,
      videoUrl: input.videoUrl ?? null,
      workout:
        input.workoutId && opts.workoutName
          ? { id: input.workoutId, name: opts.workoutName }
          : null,
      seriesId: count > 1 ? localId : null,
      notes: input.notes ?? null,
      reminderMinutes: input.reminderMinutes ?? null,
      cancelledAt: null,
      revision: 1,
      createdAt: opts.nowIso,
      updatedAt: opts.nowIso,
      attendees: (input.clientIds ?? []).map((clientId) => ({
        clientId,
        relationshipId: "",
        name: opts.names[clientId] ?? null,
        avatarUrl: null,
        status: "invited" as const,
        remindedAt: null,
      })),
    };
  });
}

/** The ids a write with this scope touches: one, or this and later in the series. */
export function scopeIds(
  sessions: readonly CoachSession[],
  target: CoachSession,
  scope: SessionScope,
): Set<string> {
  if (scope === "this" || !target.seriesId) return new Set([target.id]);
  return new Set(
    sessions
      .filter(
        (s) =>
          s.seriesId === target.seriesId &&
          !s.cancelledAt &&
          s.startsAt >= target.startsAt,
      )
      .map((s) => s.id)
      .concat(target.id),
  );
}

/**
 * An edit as the phone shows it before the server answers. A series edit
 * moves each later occurrence by the same amount (the server does the same
 * in the coach's local time, and its answer replaces this).
 */
export function applyPatch(
  sessions: readonly CoachSession[],
  targetId: string,
  patch: CoachSessionPatch,
  scope: SessionScope,
  extra: { workoutName?: string | null; nowIso: string },
): CoachSession[] {
  const target = sessions.find((s) => s.id === targetId);
  if (!target) return [...sessions];
  const ids = scopeIds(sessions, target, scope);
  const shift =
    patch.startsAt !== undefined
      ? new Date(patch.startsAt).getTime() - new Date(target.startsAt).getTime()
      : 0;
  return sessions.map((s) => {
    if (!ids.has(s.id)) return s;
    const start = new Date(new Date(s.startsAt).getTime() + shift);
    const durationMin = patch.durationMin ?? s.durationMin;
    const next: CoachSession = {
      ...s,
      kind: patch.kind ?? s.kind,
      startsAt: start.toISOString(),
      endsAt: new Date(start.getTime() + durationMin * 60_000).toISOString(),
      durationMin,
      updatedAt: extra.nowIso,
    };
    if (patch.location !== undefined) next.location = patch.location;
    if (patch.videoUrl !== undefined) next.videoUrl = patch.videoUrl;
    if (patch.notes !== undefined) next.notes = patch.notes;
    if (patch.reminderMinutes !== undefined) {
      next.reminderMinutes = patch.reminderMinutes;
    }
    if (patch.workoutId !== undefined) {
      next.workout =
        patch.workoutId === null
          ? null
          : {
              id: patch.workoutId,
              name:
                extra.workoutName ??
                s.workout?.name ??
                t("coach:calendar.workout"),
            };
    }
    return next;
  });
}

/** A cancel as the phone shows it before the server answers. */
export function applyCancel(
  sessions: readonly CoachSession[],
  targetId: string,
  scope: SessionScope,
  nowIso: string,
): CoachSession[] {
  const target = sessions.find((s) => s.id === targetId);
  if (!target) return [...sessions];
  const ids = scopeIds(sessions, target, scope);
  return sessions.map((s) =>
    ids.has(s.id) && !s.cancelledAt
      ? { ...s, cancelledAt: nowIso, updatedAt: nowIso }
      : s,
  );
}

/** Put the server's copies in place of the phone's (and add new ones). */
export function mergeSessions(
  sessions: readonly CoachSession[],
  server: readonly CoachSession[],
): CoachSession[] {
  const byId = new Map(server.map((s) => [s.id, s]));
  const out = sessions.map((s) => byId.get(s.id) ?? s);
  for (const s of server) {
    if (!sessions.some((x) => x.id === s.id)) out.push(s);
  }
  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

// ── The athlete's upcoming sessions ─────────────────────────────────────────

/** Rows shown in the Coach tab and on Home before "+N more". */
export const UPCOMING_LIMIT = 5;

/**
 * The athlete's sessions that haven't ended, soonest first. Pass a coach id
 * to keep one coach's (the Coach tab shows the selected coach).
 */
export function upcomingSessions(
  sessions: readonly MyCoachSession[],
  now: Date,
  coachId?: string | null,
): MyCoachSession[] {
  return sessions
    .filter(
      (s) =>
        new Date(s.endsAt).getTime() > now.getTime() &&
        s.status !== "cancelled" &&
        (coachId == null || s.coach.id === coachId),
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** "Thu 17:30 · in person" within a week, "Thu 30 Oct 17:30 · video call" after. */
export function planSessionTitle(s: MyCoachSession, now: Date): string {
  const d = new Date(s.startsAt);
  const day = sameDay(d, now)
    ? t("coach:days.today")
    : sameDay(d, addDays(now, 1))
      ? t("coach:days.tomorrow")
      : d.getTime() < startOfDay(addDays(now, 7)).getTime()
        ? weekdayName(d)
        : longDay(d);
  return `${day} ${clock(d)} · ${KIND_INLINE[s.kind]}`;
}

/** "Lower Body B · Studio A · 1 hour". */
export function planSessionDetail(s: MyCoachSession): string {
  const hours = s.durationMin / 60;
  return [
    s.workout?.name,
    s.kind === "in_person" ? s.location : null,
    s.durationMin > 0 && Number.isInteger(hours)
      ? t("coach:days.fullHours", { count: hours })
      : lengthLabel(s.durationMin),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Accept or decline is offered until the session starts (the server's rule). */
export function canAnswer(s: MyCoachSession, now: Date): boolean {
  return !s.cancelledAt && new Date(s.startsAt).getTime() > now.getTime();
}
