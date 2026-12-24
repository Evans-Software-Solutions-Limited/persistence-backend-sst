import { t } from "@persistence/i18n";
import { displayLocale, fixedNumber, plainNumber } from "@/lib/locale";
import type { TextTranslation } from "../api/types";
import { kindLabel } from "../calendar/lib";
import { initials } from "../lib/people";
import { weekdayName } from "../lib/schedule";
import type {
  Channel,
  CheckInHighlights,
  CoachEvent,
  EventClient,
  PracticeAdherence,
  ScheduleSession,
  ThisWeek,
  TodayItem,
  TodayPayload,
} from "./types";

/**
 * Pure helpers for Today (C2a), Notifications (C10e) and notification
 * settings (C6b) on the web (PER-131). Copy follows the canvas; where the API
 * has no data for a canvas line, the line is left out rather than invented.
 */

// ─── Text helpers ────────────────────────────────────────────────────────────

const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null;
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const pad = (n: number) => String(n).padStart(2, "0");
export const clock = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** "3 Nov"; German "3. Nov.". */
function dayMonth(d: Date): string {
  const locale = displayLocale();
  return locale
    ? d.toLocaleDateString(locale, { day: "numeric", month: "short" })
    : `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
/** "Mon", for a date (`weekdayName` counts 1 as Monday). */
const shortWeekday = (d: Date) =>
  weekdayName(((d.getDay() + 6) % 7) + 1, "abbr");

/**
 * A programme's end date is a calendar day ("2026-11-30"). `new Date()` reads
 * that as UTC midnight, a day early west of UTC, so build it from its parts
 * on the viewer's clock (Inspector Brad, #578). A full timestamp parses as is.
 */
export function calendarDate(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : new Date(value);
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole calendar days from `iso`'s day to `now`'s day (viewer's clock). */
function daysAgo(iso: Date, now: Date): number {
  return Math.round((startOfDay(now) - startOfDay(iso)) / 86_400_000);
}

/** The queue's right-hand time: "5m", "2h", "08:12", "Yest.", "Mon", "3 Nov". */
export function shortTime(isoString: string, now: Date): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const mins = Math.floor((now.getTime() - d.getTime()) / 60_000);
  const ago = daysAgo(d, now);
  if (ago === 0) {
    if (mins < 1) return t("webCoach:notifications.now");
    if (mins < 60) {
      return t("webCoach:notifications.minutesAgo", { count: mins });
    }
    if (mins < 6 * 60) {
      const hours = Math.floor(mins / 60);
      return t("webCoach:notifications.hoursAgo", { count: hours });
    }
    return clock(d);
  }
  if (ago === 1) return t("webCoach:notifications.yesterday");
  if (ago > 1 && ago < 7) return shortWeekday(d);
  return dayMonth(d);
}

/** A feed row's time: "Today 08:12", "Sun 10:14", "3 Nov". */
export function dayTime(isoString: string, now: Date): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const ago = daysAgo(d, now);
  if (ago === 0) {
    return t("webCoach:notifications.todayAt", { time: clock(d) });
  }
  if (ago > 0 && ago < 7) return `${shortWeekday(d)} ${clock(d)}`;
  return dayMonth(d);
}

/** "Wednesday 28 October" for Today's header. */
export function longDate(now: Date): string {
  const locale = displayLocale();
  if (locale) {
    return now.toLocaleDateString(locale, {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
  }
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const day = weekdayName(((now.getDay() + 6) % 7) + 1, "long");
  return `${day} ${now.getDate()} ${months[now.getMonth()]}`;
}

// ─── Who an event is about ───────────────────────────────────────────────────

export interface Who {
  /** Stable group key: the client, an invited profile, or the practice. */
  key: string;
  name: string;
  initials: string;
  clientId: string | null;
  profileId: string | null;
}

/** An expired invite has no client yet: it names the invited profile. */
export function whoOf(
  client: EventClient | null,
  payload: Record<string, unknown>,
): Who {
  if (client) {
    const name = client.name ?? t("webCoach:notifications.aClient");
    return {
      key: `client:${client.id}`,
      name,
      initials: initials(name),
      clientId: client.id,
      profileId: null,
    };
  }
  const profileId = str(payload.profileId);
  const name =
    str(payload.displayName) ?? t("webCoach:notifications.yourPractice");
  return {
    key: profileId ? `profile:${profileId}` : "practice",
    name,
    initials: initials(name),
    clientId: null,
    profileId,
  };
}

export const clientHref = (clientId: string) =>
  `/coach/clients/${encodeURIComponent(clientId)}`;
export const checkinsHref = (clientId: string) =>
  `${clientHref(clientId)}/check-ins`;
export const invitedHref = (profileId: string) =>
  `/coach/clients/invited/${encodeURIComponent(profileId)}`;

/** Where "Open client" goes for a group, when anywhere. */
export function whoHref(who: Who): string | null {
  if (who.clientId) return clientHref(who.clientId);
  if (who.profileId) return invitedHref(who.profileId);
  return null;
}

// ─── Feed (C10e) ─────────────────────────────────────────────────────────────

export type FeedTone = "done" | "outstanding" | "trained" | "record" | "info";

/**
 * The row's type icon (C10e): a clipboard for check-ins and forms, a dumbbell
 * for training, a person-plus for a new client and their joining forms.
 */
export type FeedIcon =
  | "checkin"
  | "workout"
  | "client"
  | "photo"
  | "meal"
  | "habit"
  | "seat"
  | "message"
  | "session";

export interface EventView {
  title: string;
  detail: string;
  /** `detail` with the client's note translated (PER-246). */
  detailTranslation?: TextTranslation;
  /** The client's own words in `detail`: a workout note. */
  typed?: string;
  tone: FeedTone;
  icon: FeedIcon;
  /** Pill text on the right ("Done", "Outstanding"…), if any. */
  pill: string | null;
  action: { label: string; href: string } | null;
}

function recordsText(payload: Record<string, unknown>): {
  count: number;
  names: string;
} {
  const list = Array.isArray(payload.records) ? payload.records : [];
  const names = [
    ...new Set(
      list
        .map((r) => str((r as Record<string, unknown>)?.exerciseName))
        .filter((n): n is string => n !== null),
    ),
  ];
  return { count: Math.max(list.length, 1), names: names.join(" · ") };
}

const SESSION_KINDS = [
  "in_person",
  "video",
  "check_in_call",
  "own_training",
] as const;

export function sessionKindLabel(kind: string): string {
  const known = SESSION_KINDS.find((k) => k === kind);
  return known ? kindLabel(known) : t("webCoach:notifications.session");
}

/** A form's icon: joining forms are about a new client (C10e person-plus). */
const formIcon = (p: Record<string, unknown>): FeedIcon =>
  p.trigger === "on_join" ? "client" : "checkin";

/**
 * What one feed event says, and where its action goes. A row shows its
 * action while there is one to take, else its status pill (C10e: "Review"
 * on a new check-in, "Done" on one already reviewed).
 */
export function describeEvent(e: CoachEvent, now: Date): EventView {
  const p = e.payload;
  const when = dayTime(e.occurredAt, now);
  const who = whoOf(e.client, p);
  const join = (...bits: (string | null | false)[]) =>
    bits.filter((b): b is string => !!b).join(" · ");
  switch (e.kind) {
    case "check_in_completed":
    case "form_completed":
      return {
        title: t("webCoach:notifications.done", {
          name: str(p.formTitle) ?? t("webCoach:notifications.aForm"),
        }),
        detail: join(
          when,
          p.late === true && t("webCoach:notifications.answeredLate"),
        ),
        tone: "done",
        icon: formIcon(p),
        pill: t("webCoach:say.done"),
        action:
          who.clientId && !e.actionedAt
            ? {
                label:
                  e.kind === "check_in_completed"
                    ? t("webCoach:notifications.review")
                    : t("webCoach:notifications.read"),
                href: checkinsHref(who.clientId),
              }
            : null,
      };
    case "form_missed":
      return {
        title: t("webCoach:notifications.notDone", {
          name: str(p.formTitle) ?? t("webCoach:notifications.aForm"),
        }),
        detail: when,
        tone: "outstanding",
        icon: formIcon(p),
        pill: t("webCoach:notifications.outstanding"),
        action: null,
      };
    case "workout_completed": {
      const rating = num(p.rating);
      const difficulty = num(p.difficulty);
      const detail = (note: string | null) =>
        join(
          when,
          rating !== null
            ? t("webCoach:notifications.rated", {
                rating: plainNumber(rating),
              })
            : difficulty !== null &&
                t("webCoach:notifications.difficulty", {
                  difficulty: plainNumber(difficulty),
                }),
          note && t("webCoach:notifications.note", { note }),
        );
      const translated = e.translations?.note;
      const typed = str(p.note);
      return {
        title: t("webCoach:notifications.done", {
          name: str(p.workoutName) ?? t("webCoach:notifications.aWorkout"),
        }),
        detail: detail(typed),
        ...(typed ? { typed } : {}),
        ...(translated
          ? {
              detailTranslation: {
                ...translated,
                text: detail(translated.text),
              },
            }
          : {}),
        tone: "trained",
        icon: "workout",
        pill: t("webCoach:notifications.trained"),
        action: null,
      };
    }
    case "record_hit": {
      const r = recordsText(p);
      return {
        title: t("webCoach:notifications.newRecords", { count: r.count }),
        detail: join(when, r.names || null),
        tone: "record",
        icon: "workout",
        pill: t("webCoach:notifications.record"),
        action: null,
      };
    }
    case "client_accepted":
      return {
        title: t("webCoach:notifications.acceptedInvite"),
        detail: when,
        tone: "info",
        icon: "client",
        pill: t("webCoach:notifications.joined"),
        action: null,
      };
    case "client_left":
      return {
        title: t("webCoach:notifications.leftCoaching"),
        detail: when,
        tone: "info",
        icon: "client",
        pill: t("webCoach:notifications.left"),
        action: null,
      };
    case "invite_expired":
      return {
        title: t("webCoach:notifications.inviteExpired"),
        detail: join(when, t("webCoach:notifications.canResend")),
        tone: "outstanding",
        icon: "client",
        pill: t("webCoach:notifications.expired"),
        action: who.profileId
          ? {
              label: t("webCoach:notifications.resend"),
              href: invitedHref(who.profileId),
            }
          : null,
      };
    case "programme_ending": {
      const end = str(p.endDate);
      const left = num(p.remaining);
      return {
        title: t("webCoach:notifications.endsSoon", {
          name: str(p.programName) ?? t("webCoach:say.programme"),
        }),
        detail: join(
          when,
          end &&
            t("webCoach:notifications.ends", {
              date: dayMonth(calendarDate(end)),
            }),
          left !== null &&
            t("webCoach:notifications.workoutsLeft", { count: left }),
        ),
        tone: "info",
        icon: "workout",
        pill: null,
        action: null,
      };
    }
    case "training_behind": {
      const done = num(p.done);
      const target = num(p.target);
      const missed =
        done !== null && target !== null && target > done
          ? target - done
          : null;
      return {
        title:
          missed !== null
            ? t("webCoach:notifications.missedSessions", { count: missed })
            : t("webCoach:notifications.missedSomeSessions"),
        detail: join(
          when,
          str(p.label) ??
            (done !== null && target !== null
              ? t("webCoach:notifications.doneOfSessions", { done, target })
              : null),
        ),
        tone: "outstanding",
        icon: "workout",
        pill: t("webCoach:notifications.outstanding"),
        action: null,
      };
    }
    case "progress_photos_added": {
      const n = num(p.photoCount);
      return {
        title: t("webCoach:notifications.photosAdded"),
        detail: join(
          when,
          n !== null && t("webCoach:notifications.photos", { count: n }),
        ),
        tone: "info",
        icon: "photo",
        pill: null,
        action: who.clientId
          ? {
              label: t("webCoach:notifications.view"),
              href: `${clientHref(who.clientId)}/photos`,
            }
          : null,
      };
    }
    case "meal_plan_not_opened": {
      const days = num(p.days) ?? 3;
      return {
        title: t("webCoach:notifications.planNotOpened", {
          name: str(p.planName) ?? t("webCoach:say.mealPlan"),
          count: days,
        }),
        detail: when,
        tone: "outstanding",
        icon: "meal",
        pill: t("webCoach:notifications.outstanding"),
        action: null,
      };
    }
    case "habit_streak_broken": {
      const streak = num(p.streak);
      return {
        title: t("webCoach:notifications.streakBroken", {
          name: str(p.habitName) ?? t("webCoach:notifications.habit"),
        }),
        // The habit streak counts weeks (Inspector Brad #622).
        detail: join(
          when,
          streak !== null &&
            t("webCoach:notifications.streakWas", { count: streak }),
        ),
        tone: "outstanding",
        icon: "habit",
        pill: t("webCoach:notifications.outstanding"),
        action: null,
      };
    }
    case "seat_limit_reached": {
      const used = num(p.used);
      const limit = num(p.limit);
      return {
        title: t("webCoach:notifications.seatLimit"),
        detail: join(
          when,
          used !== null &&
            limit !== null &&
            t("webCoach:notifications.seatsUsed", { used, limit }),
        ),
        tone: "outstanding",
        icon: "seat",
        pill: null,
        action: null,
      };
    }
    case "session_booked": {
      const action = str(p.action);
      const starts = str(p.startsAt);
      const verb =
        action === "cancelled"
          ? "webCoach:notifications.sessionCancelled"
          : action === "moved"
            ? "webCoach:notifications.sessionMoved"
            : "webCoach:notifications.sessionBooked";
      return {
        title: t(verb, {
          kind: sessionKindLabel(str(p.sessionKind) ?? ""),
        }),
        detail: join(
          when,
          starts &&
            t("webCoach:notifications.sessionFor", {
              time: dayTime(starts, now),
            }),
        ),
        tone: "info",
        icon: "session",
        pill: null,
        action: null,
      };
    }
    case "message_received":
      return {
        title: t("webCoach:notifications.newMessage"),
        detail: when,
        tone: "info",
        icon: "message",
        pill: null,
        action: null,
      };
    default:
      return {
        title: t("webCoach:notifications.newUpdate"),
        detail: when,
        tone: "info",
        icon: "checkin",
        pill: null,
        action: null,
      };
  }
}

/**
 * The C10e type filters: All, Check-ins, Forms, Workouts. A missed check-in
 * counts as a check-in and a missed form as a form, so what's outstanding
 * sits beside what's done. Kinds outside them show under All only.
 */
export const FEED_TYPES = [
  { id: "check-ins", labelKey: "webCoach:say.checkIns" },
  { id: "forms", labelKey: "webCoach:notifications.forms" },
  { id: "workouts", labelKey: "webCoach:say.workouts" },
] as const;
export type FeedTypeId = "all" | (typeof FEED_TYPES)[number]["id"];

const isCheckIn = (p: Record<string, unknown>) =>
  p.trigger === "weekly" || p.trigger === "daily";

/** Which type filter an event belongs to, if any. */
export function feedTypeOf(e: CoachEvent): FeedTypeId | null {
  switch (e.kind) {
    case "check_in_completed":
      return "check-ins";
    case "form_completed":
      return "forms";
    case "form_missed":
      return isCheckIn(e.payload) ? "check-ins" : "forms";
    case "workout_completed":
    case "record_hit":
    case "training_behind":
      return "workouts";
    default:
      return null;
  }
}

export interface FeedFilter {
  type: FeedTypeId;
  /** A `Who.key`, or null for every client. */
  who: string | null;
}

export function filterFeed(events: CoachEvent[], f: FeedFilter): CoachEvent[] {
  return events.filter(
    (e) =>
      (f.type === "all" || feedTypeOf(e) === f.type) &&
      (!f.who || whoOf(e.client, e.payload).key === f.who),
  );
}

/** Chip counts: unread events per type (C10e "All 9 · Check-ins 3…"). */
export function unreadByType(events: CoachEvent[]): Record<FeedTypeId, number> {
  const out = { all: 0 } as Record<FeedTypeId, number>;
  for (const t of FEED_TYPES) out[t.id] = 0;
  for (const e of events) {
    if (e.readAt) continue;
    out.all += 1;
    const type = feedTypeOf(e);
    if (type) out[type] += 1;
  }
  return out;
}

export interface FeedGroup {
  who: Who;
  events: CoachEvent[];
  unread: number;
  outstanding: number;
}

/** Group by person, newest person first; each keeps newest-first order. */
export function groupByClient(events: CoachEvent[]): FeedGroup[] {
  const groups = new Map<string, FeedGroup>();
  for (const e of events) {
    const who = whoOf(e.client, e.payload);
    let g = groups.get(who.key);
    if (!g) {
      g = { who, events: [], unread: 0, outstanding: 0 };
      groups.set(who.key, g);
    }
    g.events.push(e);
    if (!e.readAt) g.unread += 1;
    if (e.kind === "form_missed" && !e.readAt) g.outstanding += 1;
  }
  return [...groups.values()];
}

/** "3 new · 1 outstanding", "Nothing new". */
export function groupSummary(g: FeedGroup): string {
  const bits: string[] = [];
  if (g.unread > 0) {
    bits.push(t("webCoach:notifications.countNew", { count: g.unread }));
  }
  if (g.outstanding > 0) {
    const count = g.outstanding;
    bits.push(t("webCoach:notifications.countOutstanding", { count }));
  }
  return bits.length > 0
    ? bits.join(" · ")
    : t("webCoach:notifications.nothingNew");
}

/** The people in the feed, for the client filter, by name. */
export function feedPeople(events: CoachEvent[]): Who[] {
  const seen = new Map<string, Who>();
  for (const e of events) {
    const who = whoOf(e.client, e.payload);
    if (!seen.has(who.key)) seen.set(who.key, who);
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// ─── Today (C2a) ─────────────────────────────────────────────────────────────

export type TodayTone = "violet" | "ember";

export interface TodayRowView {
  label: string;
  tone: TodayTone;
  facts: string;
  /** A link action goes somewhere and marks the item done; "done" only marks. */
  action:
    | { kind: "link"; label: string; href: string }
    | { kind: "done"; label: string };
}

const signed = (n: number) =>
  `${n > 0 ? "+" : n < 0 ? "−" : "±"}${fixedNumber(Math.abs(n), 1)}`;

/**
 * K1a's check-in facts line, "82.4 kg (+0.4) · 4 of 4 sessions · energy
 * 4/5" (PER-200), from the event's highlights. The server only sends a fact
 * while its area is shared. null when there are none.
 */
export function checkInFacts(raw: unknown): string | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const h = raw as CheckInHighlights;
  const bits: string[] = [];
  const kg = num(h.weightKg);
  if (kg !== null) {
    const change = num(h.weightChangeKg);
    bits.push(
      `${fixedNumber(kg, 1)} kg${change !== null ? ` (${signed(change)})` : ""}`,
    );
  }
  const done = num(h.sessions?.done);
  if (done !== null) {
    const target = num(h.sessions?.target);
    bits.push(
      target !== null
        ? t("webCoach:notifications.doneOfSessions", { done, target })
        : t("webCoach:today.sessionCount", { count: done }),
    );
  }
  const scaleValue = num(h.scale?.value);
  const scaleLabel = str(h.scale?.label);
  if (scaleValue !== null && scaleLabel) {
    const max = num(h.scale?.max) ?? 5;
    bits.push(`${scaleLabel} ${plainNumber(scaleValue)}/${plainNumber(max)}`);
  }
  return bits.length > 0 ? bits.join(" · ") : null;
}

export function describeToday(item: TodayItem): TodayRowView {
  const f = item.facts;
  const who = whoOf(item.client, f);
  const formTitle = str(f.formTitle);
  let label: string;
  let tone: TodayTone = "violet";
  let facts: string;
  switch (item.kind) {
    case "check_in_completed":
    case "form_completed": {
      label = formTitle ?? t("webCoach:today.formCompleted");
      const highlights = checkInFacts(f.highlights);
      facts = highlights
        ? [
            highlights,
            f.late === true ? t("webCoach:notifications.answeredLate") : null,
          ]
            .filter(Boolean)
            .join(" · ")
        : f.late === true
          ? t("webCoach:today.answeredLate")
          : t("webCoach:today.newAnswers");
      break;
    }
    case "form_missed":
      label = t("webCoach:today.missed", {
        name: formTitle ?? t("webCoach:today.missedForm"),
      });
      tone = "ember";
      facts = t("webCoach:today.notAnswered");
      break;
    case "training_behind": {
      label = t("webCoach:today.behind");
      tone = "ember";
      const done = num(f.done);
      const target = num(f.target);
      facts =
        str(f.label) ??
        (done !== null && target !== null
          ? t("webCoach:today.doneLastWeek", { done, target })
          : t("webCoach:today.fewerSessions"));
      break;
    }
    case "programme_ending": {
      const end = str(f.endDate);
      const left = num(f.remaining);
      label = end
        ? t("webCoach:today.programmeEndsOn", {
            date: dayMonth(calendarDate(end)),
          })
        : t("webCoach:today.programmeEndsSoon");
      facts = [
        str(f.programName),
        left !== null
          ? t("webCoach:notifications.workoutsLeft", { count: left })
          : null,
      ]
        .filter(Boolean)
        .join(" · ");
      break;
    }
    case "client_accepted":
      label = t("webCoach:notifications.acceptedInvite");
      facts = t("webCoach:today.onClientList");
      break;
    case "invite_expired":
      label = t("webCoach:notifications.inviteExpired");
      tone = "ember";
      facts = t("webCoach:today.codeRanOut");
      break;
    case "message_received":
      label = t("webCoach:notifications.newMessage");
      facts = str(f.preview) ?? "";
      break;
    default:
      label = t("webCoach:today.needsYou");
      facts = "";
  }
  let action: TodayRowView["action"] = {
    kind: "done",
    label: t("webCoach:say.done"),
  };
  if (item.action === "review_response" && who.clientId) {
    action = {
      kind: "link",
      label: t("webCoach:notifications.review"),
      href: checkinsHref(who.clientId),
    };
  } else if (item.action === "resend_invite" && who.profileId) {
    action = {
      kind: "link",
      label: t("webCoach:notifications.resend"),
      href: invitedHref(who.profileId),
    };
  }
  return { label, tone, facts, action };
}

/** C2a chips. Records stay in Notifications: Today only holds actions. */
export const TODAY_FILTERS = [
  {
    id: "check-ins",
    labelKey: "webCoach:say.checkIns",
    kinds: ["check_in_completed", "form_completed"],
  },
  {
    id: "flags",
    labelKey: "webCoach:today.flags",
    kinds: ["form_missed", "training_behind", "programme_ending"],
  },
  {
    id: "messages",
    labelKey: "webCoach:say.messages",
    kinds: ["message_received"],
  },
  {
    id: "clients",
    labelKey: "webCoach:say.clients",
    kinds: ["client_accepted", "invite_expired"],
  },
] as const;
export type TodayFilterId = "all" | (typeof TODAY_FILTERS)[number]["id"];

export function todayFilterCounts(
  byKind: Record<string, number>,
  total: number,
): { id: TodayFilterId; label: string; count: number }[] {
  const out: { id: TodayFilterId; label: string; count: number }[] = [
    { id: "all", label: t("webCoach:notifications.all"), count: total },
  ];
  for (const f of TODAY_FILTERS) {
    const count = f.kinds.reduce((n, k) => n + (byKind[k] ?? 0), 0);
    if (count > 0) out.push({ id: f.id, label: t(f.labelKey), count });
  }
  return out;
}

export function filterToday(
  queue: TodayItem[],
  filter: TodayFilterId,
): TodayItem[] {
  if (filter === "all") return queue;
  const kinds = TODAY_FILTERS.find((f) => f.id === filter)?.kinds as
    | readonly string[]
    | undefined;
  return kinds ? queue.filter((i) => kinds.includes(i.kind)) : queue;
}

/** Today without one item, its counts lowered to match. */
export function withoutItem(
  today: TodayPayload,
  eventId: string,
): TodayPayload {
  const item = today.queue.find((i) => i.eventId === eventId);
  if (!item) return today;
  const byKind = { ...today.counts.byKind };
  byKind[item.kind] = Math.max(0, (byKind[item.kind] ?? 0) - 1);
  return {
    ...today,
    queue: today.queue.filter((i) => i.eventId !== eventId),
    counts: { total: Math.max(0, today.counts.total - 1), byKind },
  };
}

export interface StripCell {
  key: string;
  value: string;
  of: string | null;
  label: string;
  /** K1a draws "Client PRs this week" in gold. */
  tone?: "gold";
}

/**
 * The C2a / K1a strip. Adherence is one cell per tracked area, never one
 * blended score (product rule, design B; K1a's "Avg adherence" cell is drawn
 * as Training and Calories, Brad 3 Dec); an area no client tracks is left
 * out. Active clients shows the plan's client cap ("14/20", PER-200) when
 * the roster sends one.
 */
export function stripCells(
  total: number,
  activeClients: number | null,
  strip: PracticeAdherence,
  seatLimit: number | null = null,
  clientPrs: number | null = null,
): StripCell[] {
  const cells: StripCell[] = [
    {
      key: "need",
      value: String(total),
      of: null,
      label: t("webCoach:today.needYou"),
    },
  ];
  if (activeClients !== null) {
    cells.push({
      key: "clients",
      value: String(activeClients),
      of: seatLimit !== null ? `/${seatLimit}` : null,
      label: t("webCoach:today.activeClients"),
    });
  }
  if (strip.training && strip.training.target > 0) {
    cells.push({
      key: "training",
      value: String(strip.training.done),
      of: `/${strip.training.target}`,
      label: t("webCoach:today.trainingSessions"),
    });
  }
  if (strip.calories && strip.calories.daysCounted > 0) {
    cells.push({
      key: "calories",
      value: String(strip.calories.daysOnTarget),
      of: `/${strip.calories.daysCounted}`,
      label: t("webCoach:today.caloriesDays"),
    });
  }
  // K1a's gold cell (PER-200): records clients sharing Workouts set in the
  // last 7 days. Left out when the server sent none.
  if (clientPrs !== null) {
    cells.push({
      key: "prs",
      value: String(clientPrs),
      of: null,
      label: t("webCoach:today.clientPrs"),
      tone: "gold",
    });
  }
  return cells;
}

export interface ScheduleRow {
  id: string;
  time: string;
  title: string;
  sub: string;
  own: boolean;
  state: "done" | "next" | null;
}

/** Today's schedule list (C2a), not cancelled, by start time. */
export function scheduleRows(
  sessions: ScheduleSession[],
  now: Date,
): ScheduleRow[] {
  let nextGiven = false;
  return sessions
    .filter((s) => !s.cancelledAt)
    .slice()
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((s) => {
      const own = s.kind === "own_training";
      const people = s.attendees
        .filter((a) => a.status !== "declined" && a.status !== "cancelled")
        .map((a) => a.name ?? t("webCoach:notifications.aClient"));
      const title = own
        ? t("webCoach:calendar.ownTraining")
        : people.length > 0
          ? people.join(", ")
          : sessionKindLabel(s.kind);
      const sub = [
        own ? (s.workout?.name ?? null) : sessionKindLabel(s.kind),
        s.location ??
          t("webCoach:calendar.minutes", { minutes: s.durationMin }),
      ]
        .filter(Boolean)
        .join(" · ");
      let state: ScheduleRow["state"] = null;
      if (new Date(s.endsAt).getTime() <= now.getTime()) state = "done";
      else if (!nextGiven) {
        state = "next";
        nextGiven = true;
      }
      return {
        id: s.id,
        time: clock(new Date(s.startsAt)),
        title,
        sub,
        own,
        state,
      };
    });
}

// ─── Settings (C6b) ──────────────────────────────────────────────────────────

/**
 * The C6b rows, in the canvas's order, one choice per row. A row can cover
 * more than one server kind ("Client joined or left"); a change saves the
 * same channel for each, and the row shows its first kind's channel.
 * "Check-in overdue" is any missed check-in or form; "Workout missed" is the
 * daily behind-on-training check. A booking never pushes the coach (they
 * made it), so it has no row; nor do invite expiry and programme ending,
 * which the canvas leaves out (they keep their defaults).
 */
const row = <K extends string>(kinds: string[], labelKey: K) => ({
  kinds,
  labelKey,
});

export const SETTINGS_ROWS = [
  row(["check_in_completed"], "webCoach:notificationSettings.checkInSubmitted"),
  row(["form_missed"], "webCoach:notificationSettings.checkInOverdue"),
  row(["workout_completed"], "webCoach:notificationSettings.workoutCompleted"),
  row(["training_behind"], "webCoach:notificationSettings.workoutMissed"),
  row(["record_hit"], "webCoach:notificationSettings.newRecord"),
  row(["progress_photos_added"], "webCoach:notificationSettings.photosAdded"),
  row(["message_received"], "webCoach:notificationSettings.message"),
  row(["form_completed"], "webCoach:notificationSettings.formCompleted"),
  row(
    ["meal_plan_not_opened"],
    "webCoach:notificationSettings.mealPlanNotOpened",
  ),
  row(["habit_streak_broken"], "webCoach:notificationSettings.habitBroken"),
  row(
    ["client_accepted", "client_left"],
    "webCoach:notificationSettings.joinedOrLeft",
  ),
  row(["seat_limit_reached"], "webCoach:notificationSettings.seatLimit"),
];

const CHANNEL_KEY = {
  push: "webCoach:notificationSettings.push",
  email: "webCoach:notificationSettings.email",
  both: "webCoach:notificationSettings.both",
  off: "webCoach:notificationSettings.off",
} as const;

export const channelLabel = (channel: Channel) => t(CHANNEL_KEY[channel]);

/**
 * The dropdown's choices: the canvas's four. The server says
 * `emailAvailable: true` once coach emails can go out (PER-201); on a stage
 * with no email provider set up, Email stays hidden so a choice never
 * silently does nothing. A channel already stored is kept in the list so the
 * dropdown never misreports it.
 */
export function channelOptions(
  emailAvailable: boolean,
  current: Channel,
): Channel[] {
  const base: Channel[] = emailAvailable
    ? ["push", "email", "both", "off"]
    : ["push", "off"];
  return base.includes(current) ? base : [...base, current];
}

// ─── K1a This week (PER-223) ────────────────────────────────────────────────

export interface WeekRow {
  key: string;
  label: string;
  value: string;
  /** "ok" draws the value green, as the canvas does for clients on track. */
  tone: "ok" | "idle" | null;
}

/** The on-track areas in panel order, with their row names. */
const ON_TRACK_AREAS = [
  ["training", "webCoach:say.training"],
  ["calories", "webCoach:today.calories"],
  ["gym", "webCoach:today.gymHabit"],
  ["steps", "webCoach:today.stepsHabit"],
  ["water", "webCoach:today.waterHabit"],
  ["sleep", "webCoach:today.sleepHabit"],
] as const;

/**
 * The This week panel under Schedule (canvas K1a). "Clients on track" is one
 * row per area the coach set a target for, never one blended number (product
 * rule, 3 Dec); with none it says "Not tracked".
 */
export function weekRows(week: ThisWeek): WeekRow[] {
  const rows: WeekRow[] = [
    {
      key: "checkIns",
      label: t("webCoach:today.checkInsReviewed"),
      value: t("webCoach:today.ofTotal", {
        done: week.checkIns.reviewed,
        total: week.checkIns.total,
      }),
      tone: null,
    },
    {
      key: "sessions",
      label: t("webCoach:today.sessionsLogged"),
      value: String(week.sessionsLogged),
      tone: null,
    },
  ];
  let anyArea = false;
  for (const [key, area] of ON_TRACK_AREAS) {
    const figure = week.onTrack[key];
    if (!figure) continue;
    anyArea = true;
    rows.push({
      key: `onTrack-${key}`,
      label: t("webCoach:today.onTrackArea", { area: t(area) }),
      value: t("webCoach:today.ofTotal", {
        done: figure.onTrack,
        total: figure.clients,
      }),
      tone: "ok",
    });
  }
  if (!anyArea) {
    rows.push({
      key: "onTrack",
      label: t("webCoach:today.onTrack"),
      value: t("webCoach:today.notTracked"),
      tone: "idle",
    });
  }
  rows.push({
    key: "programmes",
    label: t("webCoach:today.programmesEnding"),
    value: String(week.programmesEnding),
    tone: null,
  });
  return rows;
}
