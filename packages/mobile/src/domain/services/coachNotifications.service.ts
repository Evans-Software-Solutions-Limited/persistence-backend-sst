import type { CoachTextTranslation } from "@/domain/models/coachText";
import { t } from "@persistence/i18n";
import type {
  CoachChannel,
  CoachEvent,
  CoachEventClient,
  CoachEventRemoval,
  CoachFeedPage,
  CoachPracticeAdherence,
  CoachTodayItem,
  CoachTodayPayload,
} from "@/domain/models/coachNotifications";
import {
  clock,
  dayAndMonth,
  listOf,
  longDay,
  weekdayName,
} from "./coachCalendar.service";

export { clock } from "./coachCalendar.service";

/**
 * Pure rules for the iPhone coach Today (C2b), Notifications (C10k/l) and
 * notification settings (C6e) — PER-131 part 2. They follow the web part
 * (#578, `packages/web/src/coach/notifications/lib.ts`) so both platforms
 * read the same server data the same way. Where the API has no data for a
 * canvas line, the line is left out rather than invented.
 */

// ─── Text helpers ────────────────────────────────────────────────────────────

const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null;
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/**
 * A programme's end date is a calendar day ("2026-11-30"). `new Date()` reads
 * that as UTC midnight, a day early west of UTC, so build it from its parts
 * on the viewer's clock (as the web does, Inspector Brad #578).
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

function daysAgo(at: Date, now: Date): number {
  return Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);
}

/** The queue's right-hand time: "5m", "2h", "08:12", "Yest.", "Mon", "3 Nov". */
export function shortTime(isoString: string, now: Date): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const mins = Math.floor((now.getTime() - d.getTime()) / 60_000);
  const ago = daysAgo(d, now);
  if (ago === 0) {
    if (mins < 1) return t("coach:days.now");
    if (mins < 60) return t("coach:days.minutesAgo", { number: mins });
    if (mins < 6 * 60)
      return t("coach:days.hoursAgo", { number: Math.floor(mins / 60) });
    return clock(d);
  }
  if (ago === 1) return t("coach:days.yesterday");
  if (ago > 1 && ago < 7) return weekdayName(d);
  return dayAndMonth(d);
}

/** A feed row's time: "Today 08:12", "Sun 10:14", "3 Nov". */
export function dayTime(isoString: string, now: Date): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const ago = daysAgo(d, now);
  if (ago === 0) return t("coach:days.todayAt", { time: clock(d) });
  if (ago > 0 && ago < 7) return `${weekdayName(d)} ${clock(d)}`;
  return dayAndMonth(d);
}

/** "Wed 28 Oct" for Today's header (C2b). */
export function shortDate(now: Date): string {
  return longDay(now);
}

export function initialsOfName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]![0]!;
  const last = parts.length > 1 ? parts[parts.length - 1]![0]! : "";
  return `${first}${last}`.toUpperCase();
}

// ─── Who an event is about ───────────────────────────────────────────────────

export type Who = {
  /** Stable group key: the client, an invited profile, or the practice. */
  key: string;
  name: string;
  initials: string;
  clientId: string | null;
  profileId: string | null;
};

/** An expired invite has no client yet: it names the invited profile. */
export function whoOf(
  client: CoachEventClient | null,
  payload: Record<string, unknown>,
): Who {
  if (client) {
    const name = client.name ?? t("coach:events.aClient");
    return {
      key: `client:${client.id}`,
      name,
      initials: initialsOfName(name),
      clientId: client.id,
      profileId: null,
    };
  }
  const profileId = str(payload.profileId);
  const name = str(payload.displayName) ?? t("coach:events.yourPractice");
  return {
    key: profileId ? `profile:${profileId}` : "practice",
    name,
    initials: initialsOfName(name),
    clientId: null,
    profileId,
  };
}

/** Where a row's action, or a tap on a person, takes the coach. */
export type CoachTarget =
  | { screen: "client"; clientId: string; tab?: "check-ins" }
  | { screen: "invited"; profileId: string }
  | { screen: "thread"; clientId: string };

/** Where tapping a person goes, when anywhere. */
export function whoTarget(who: Who): CoachTarget | null {
  if (who.clientId) return { screen: "client", clientId: who.clientId };
  if (who.profileId) return { screen: "invited", profileId: who.profileId };
  return null;
}

// ─── Feed (C10k) ─────────────────────────────────────────────────────────────

export type FeedTone = "done" | "outstanding" | "trained" | "record" | "info";

export type EventView = {
  title: string;
  detail: string;
  /** `detail` with the client's note translated (PER-246). */
  detailTranslation?: CoachTextTranslation;
  tone: FeedTone;
  /** Pill text on the right ("Done", "Not done"…), if any. */
  pill: string | null;
  action: { label: string; target: CoachTarget } | null;
};

function recordsText(payload: Record<string, unknown>): {
  count: number;
  names: string;
} {
  const list = Array.isArray(payload.records) ? payload.records : [];
  const names = [
    ...new Set(
      list
        .map((r) => str((r as Record<string, unknown> | null)?.exerciseName))
        .filter((n): n is string => n !== null),
    ),
  ];
  return { count: Math.max(list.length, 1), names: names.join(" · ") };
}

const SESSION_KIND: Record<string, string> = {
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

export function sessionKindLabel(kind: string): string {
  return SESSION_KIND[kind] ?? t("coach:kinds.session");
}

const join = (...bits: (string | null | false)[]) =>
  bits.filter((b): b is string => !!b).join(" · ");

/** What the client typed for this event, if anything: a workout note. */
export const clientNote = (e: CoachEvent): string | null =>
  e.kind === "workout_completed" ? str(e.payload.note) : null;

/** What one feed event says, and where its action goes. */
export function describeEvent(e: CoachEvent, now: Date): EventView {
  const p = e.payload;
  const when = dayTime(e.occurredAt, now);
  const who = whoOf(e.client, p);
  switch (e.kind) {
    case "check_in_completed":
    case "form_completed":
      return {
        title: t("coach:events.nameDone", {
          name: str(p.formTitle) ?? t("coach:events.aForm"),
        }),
        detail: join(when, p.late === true && t("coach:events.answeredLate")),
        tone: "done",
        pill: t("coach:events.done"),
        action: who.clientId
          ? {
              label:
                e.kind === "check_in_completed"
                  ? t("coach:events.review")
                  : t("coach:events.read"),
              target: {
                screen: "client",
                clientId: who.clientId,
                tab: "check-ins",
              },
            }
          : null,
      };
    case "form_missed":
      return {
        title: t("coach:events.nameNotDone", {
          name: str(p.formTitle) ?? t("coach:events.aForm"),
        }),
        detail: when,
        tone: "outstanding",
        // C10k's iPhone pill ("Not done"); the web's C10e says Outstanding.
        pill: t("coach:events.notDone"),
        action: null,
      };
    case "workout_completed": {
      const rating = num(p.rating);
      const difficulty = num(p.difficulty);
      const detail = (note: string | null) =>
        join(
          when,
          rating !== null
            ? t("coach:events.rated", { rating })
            : difficulty !== null &&
                t("coach:events.difficulty", { difficulty }),
          note && t("coach:events.note", { note }),
        );
      const translated = e.translations?.note;
      return {
        title: t("coach:events.nameDone", {
          name: str(p.workoutName) ?? t("coach:events.aWorkout"),
        }),
        detail: detail(str(p.note)),
        ...(translated
          ? {
              detailTranslation: {
                ...translated,
                text: detail(translated.text),
              },
            }
          : {}),
        tone: "trained",
        pill: t("coach:events.trained"),
        action: null,
      };
    }
    case "record_hit": {
      const r = recordsText(p);
      return {
        title:
          r.count === 1
            ? t("coach:events.newRecord")
            : t("coach:events.newRecords", { number: r.count }),
        detail: join(when, r.names || null),
        tone: "record",
        pill: t("coach:events.record"),
        action: null,
      };
    }
    case "client_accepted":
      return {
        title: t("coach:events.acceptedInvite"),
        detail: when,
        tone: "info",
        pill: t("coach:events.joined"),
        action: null,
      };
    case "invite_expired":
      return {
        title: t("coach:events.codeExpired"),
        detail: join(when, t("coach:events.canResend")),
        tone: "outstanding",
        pill: t("coach:events.expired"),
        action: who.profileId
          ? {
              label: t("coach:events.resend"),
              target: { screen: "invited", profileId: who.profileId },
            }
          : null,
      };
    case "programme_ending": {
      const end = str(p.endDate);
      const left = num(p.remaining);
      return {
        title: t("coach:events.endsSoon", {
          name: str(p.programName) ?? t("coach:events.programme"),
        }),
        detail: join(
          when,
          end &&
            t("coach:events.ends", { date: dayAndMonth(calendarDate(end)) }),
          left !== null && t("coach:events.workoutsLeft", { count: left }),
        ),
        tone: "info",
        pill: null,
        action: null,
      };
    }
    case "training_behind": {
      const done = num(p.done);
      const target = num(p.target);
      return {
        title: t("coach:events.behindOnTraining"),
        detail: join(
          when,
          str(p.label) ??
            (done !== null && target !== null
              ? t("coach:events.sessionsOf", { done, target })
              : null),
        ),
        tone: "outstanding",
        pill: t("coach:adherence.behind"),
        action: null,
      };
    }
    case "session_booked": {
      const action = str(p.action);
      const starts = str(p.startsAt);
      const kind = sessionKindLabel(str(p.sessionKind) ?? "");
      return {
        title:
          action === "cancelled"
            ? t("coach:events.kindCancelled", { kind })
            : action === "moved"
              ? t("coach:events.kindMoved", { kind })
              : t("coach:events.kindBooked", { kind }),
        detail: join(
          when,
          starts &&
            t("coach:events.sessionFor", { time: dayTime(starts, now) }),
        ),
        tone: "info",
        pill: null,
        action: null,
      };
    }
    case "message_received":
      return {
        title: t("coach:events.newMessage"),
        detail: when,
        tone: "info",
        pill: null,
        action: who.clientId
          ? {
              label: t("coach:events.reply"),
              target: { screen: "thread", clientId: who.clientId },
            }
          : null,
      };
    default:
      return {
        title: t("coach:events.newUpdate"),
        detail: when,
        tone: "info",
        pill: null,
        action: null,
      };
  }
}

/** The C10k/C10l type filters. Kinds outside them show under All only. */
export const FEED_TYPES = [
  {
    id: "check-ins",
    get label() {
      return t("coach:events.checkIns");
    },
    kinds: ["check_in_completed"],
  },
  {
    id: "forms",
    get label() {
      return t("coach:adherence.forms");
    },
    kinds: ["form_completed"],
  },
  {
    id: "workouts",
    get label() {
      return t("coach:events.workouts");
    },
    kinds: ["workout_completed", "record_hit"],
  },
  {
    id: "missed",
    get label() {
      return t("coach:events.missedOutstanding");
    },
    kinds: ["form_missed", "training_behind"],
  },
] as const;
export type FeedTypeId = (typeof FEED_TYPES)[number]["id"];

/**
 * The C10l filter: no types means every type, no people means every client.
 * It stays until the coach resets it.
 */
export type FeedFilter = {
  types: FeedTypeId[];
  who: string[];
};

export const NO_FEED_FILTER: FeedFilter = { types: [], who: [] };

export function isFiltered(f: FeedFilter): boolean {
  return f.types.length > 0 || f.who.length > 0;
}

const kindsOf = (types: FeedTypeId[]): string[] =>
  FEED_TYPES.filter((t) => types.includes(t.id)).flatMap((t) => [...t.kinds]);

export function filterFeed(events: CoachEvent[], f: FeedFilter): CoachEvent[] {
  const kinds = f.types.length === 0 ? null : new Set(kindsOf(f.types));
  const people = f.who.length === 0 ? null : new Set(f.who);
  return events.filter(
    (e) =>
      (!kinds || kinds.has(e.kind)) &&
      (!people || people.has(whoOf(e.client, e.payload).key)),
  );
}

/** Chip counts: unread events per type ("All 9 · Check-ins 3…"). */
export function unreadByType(
  events: CoachEvent[],
): Record<"all" | FeedTypeId, number> {
  const out = { all: 0 } as Record<"all" | FeedTypeId, number>;
  for (const t of FEED_TYPES) out[t.id] = 0;
  for (const e of events) {
    if (e.readAt) continue;
    out.all += 1;
    for (const t of FEED_TYPES) {
      if ((t.kinds as readonly string[]).includes(e.kind)) out[t.id] += 1;
    }
  }
  return out;
}

export type FeedGroup = {
  who: Who;
  events: CoachEvent[];
  unread: number;
  outstanding: number;
};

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
  if (g.unread > 0) bits.push(t("coach:events.countNew", { number: g.unread }));
  if (g.outstanding > 0)
    bits.push(t("coach:events.countOutstanding", { number: g.outstanding }));
  return bits.length > 0 ? bits.join(" · ") : t("coach:events.nothingNew");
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

/**
 * The feed with these events read. `"all"` reads every event (and the
 * server's count); ids lower the count by the unread ones they hit.
 */
export function withRead(
  feed: CoachFeedPage,
  ids: ReadonlySet<string> | "all",
  stamp: string,
): CoachFeedPage {
  let changed = 0;
  const data = feed.data.map((e) => {
    if (e.readAt || (ids !== "all" && !ids.has(e.id))) return e;
    changed += 1;
    return { ...e, readAt: stamp };
  });
  if (changed === 0 && ids !== "all") return feed;
  return {
    ...feed,
    data,
    unreadCount: ids === "all" ? 0 : Math.max(0, feed.unreadCount - changed),
  };
}

/** The feed without these events, and its unread count to match. */
export function withoutEvents(
  feed: CoachFeedPage,
  { ids, older }: CoachEventRemoval,
): CoachFeedPage {
  const gone = new Set(ids);
  // Older ones too: they can move up onto the page before this is sent.
  const isOlder = (e: CoachEvent) =>
    !!older &&
    (e.occurredAt < older.than.occurredAt ||
      (e.occurredAt === older.than.occurredAt && e.id < older.than.id)) &&
    (!older.kinds || older.kinds.includes(e.kind)) &&
    (!older.clientIds || older.clientIds.includes(e.client?.id ?? ""));
  const data = feed.data.filter((e) => !gone.has(e.id) && !isOlder(e));
  const unread = (events: CoachEvent[]) =>
    events.filter((e) => !e.readAt).length;
  // Every older event goes too, so what is left here is all there is.
  if (older && !older.kinds && !older.clientIds)
    return { ...feed, data, nextCursor: null, unreadCount: unread(data) };
  if (data.length === feed.data.length) return feed;
  return {
    ...feed,
    data,
    unreadCount: Math.max(
      0,
      feed.unreadCount - (unread(feed.data) - unread(data)),
    ),
  };
}

/**
 * "Clear all" for the filter on screen (PER-242). It names the loaded events,
 * so one that arrives meanwhile stays, and points at the older ones, which
 * would otherwise move up and take their place. Null with nothing to clear.
 */
export function clearTarget(
  feed: CoachFeedPage,
  f: FeedFilter,
): CoachEventRemoval | null {
  const ids = filterFeed(feed.data, f).map((e) => e.id);
  if (ids.length === 0) return null;
  const clientIds = f.who.flatMap((key) =>
    key.startsWith("client:") ? [key.slice("client:".length)] : [],
  );
  // The server can't pick out people who aren't clients yet, so their older
  // events stay. Rather that than clearing more than the filter shows.
  const isNoClient = f.who.length > 0 && clientIds.length === 0;
  if (!feed.nextCursor || isNoClient) return { ids };
  const { occurredAt, id } = feed.data.at(-1)!;
  return {
    ids,
    older: {
      than: { occurredAt, id },
      ...(f.types.length > 0 ? { kinds: kindsOf(f.types) } : {}),
      ...(clientIds.length > 0 ? { clientIds } : {}),
    },
  };
}

/**
 * Mark all read (kept as built on the web, Brad 29 Nov): when every unread
 * event is loaded, send their ids, so an event arriving meanwhile stays
 * unread; when some are older than the 200 loaded, ids alone can never
 * clear them, so send `all`. Null when there's nothing to mark.
 */
export function markAllTarget(feed: CoachFeedPage): string[] | "all" | null {
  const ids = feed.data.filter((e) => !e.readAt).map((e) => e.id);
  if (feed.unreadCount > ids.length) return "all";
  return ids.length > 0 ? ids : null;
}

// ─── Today (C2b) ─────────────────────────────────────────────────────────────

export type TodayTone = "violet" | "ember";

export type TodayRowView = {
  label: string;
  tone: TodayTone;
  facts: string;
  /**
   * `open` goes somewhere to act and marks the item done alongside; `done`
   * only marks it.
   */
  action:
    | { kind: "open"; label: string; target: CoachTarget }
    | { kind: "done"; label: string };
};

export function describeToday(item: CoachTodayItem): TodayRowView {
  const f = item.facts;
  const who = whoOf(item.client, f);
  const formTitle = str(f.formTitle);
  let label: string;
  let tone: TodayTone = "violet";
  let facts: string;
  switch (item.kind) {
    case "check_in_completed":
    case "form_completed":
      label = formTitle ?? t("coach:today.formCompleted");
      facts =
        f.late === true
          ? t("coach:today.answeredLate")
          : t("coach:today.newAnswers");
      break;
    case "form_missed":
      label = t("coach:today.missed", {
        name: formTitle ?? t("coach:today.aForm"),
      });
      tone = "ember";
      facts = t("coach:today.notAnswered");
      break;
    case "training_behind": {
      label = t("coach:events.behindOnTraining");
      tone = "ember";
      const done = num(f.done);
      const target = num(f.target);
      facts =
        str(f.label) ??
        (done !== null && target !== null
          ? t("coach:today.sessionsLast7", { done, target })
          : t("coach:today.fewerSessions"));
      break;
    }
    case "programme_ending": {
      const end = str(f.endDate);
      const left = num(f.remaining);
      label = end
        ? t("coach:today.programmeEnds", {
            date: dayAndMonth(calendarDate(end)),
          })
        : t("coach:today.programmeEndsSoon");
      facts = join(
        str(f.programName),
        left !== null && t("coach:events.workoutsLeft", { count: left }),
      );
      break;
    }
    case "client_accepted":
      label = t("coach:events.acceptedInvite");
      facts = t("coach:today.onClientList");
      break;
    case "invite_expired":
      label = t("coach:events.codeExpired");
      tone = "ember";
      facts = t("coach:today.codeRanOut");
      break;
    case "message_received":
      label = t("coach:events.newMessage");
      facts = str(f.preview) ?? "";
      break;
    default:
      label = t("coach:today.needsYou");
      facts = "";
  }
  return { label, tone, facts, action: todayAction(item.action, who) };
}

/**
 * One action per row (C2b). The iPhone has Messages (PER-136), so the
 * message-type actions open the client's thread; Plan next opens the client.
 * Anything else, or an action whose person is missing, is a plain Done.
 */
function todayAction(action: string, who: Who): TodayRowView["action"] {
  const done = { kind: "done", label: t("coach:events.done") } as const;
  if (action === "resend_invite") {
    return who.profileId
      ? {
          kind: "open",
          label: t("coach:events.resend"),
          target: { screen: "invited", profileId: who.profileId },
        }
      : done;
  }
  if (!who.clientId) return done;
  const clientId = who.clientId;
  switch (action) {
    case "review_response":
      return {
        kind: "open",
        label: t("coach:events.review"),
        target: { screen: "client", clientId, tab: "check-ins" },
      };
    case "reply":
      return {
        kind: "open",
        label: t("coach:events.reply"),
        target: { screen: "thread", clientId },
      };
    case "nudge_client":
    case "check_in_with_client":
    case "welcome_client":
      return {
        kind: "open",
        label: t("coach:today.message"),
        target: { screen: "thread", clientId },
      };
    case "plan_next_programme":
      return {
        kind: "open",
        label: t("coach:today.planNext"),
        target: { screen: "client", clientId },
      };
    default:
      return done;
  }
}

/** C2b chips. Records stay in Notifications: Today only holds actions. */
export const TODAY_FILTERS = [
  {
    id: "check-ins",
    get label() {
      return t("coach:events.checkIns");
    },
    kinds: ["check_in_completed", "form_completed"],
  },
  {
    id: "flags",
    get label() {
      return t("coach:today.flags");
    },
    kinds: ["form_missed", "training_behind", "programme_ending"],
  },
  {
    id: "messages",
    get label() {
      return t("coach:today.messages");
    },
    kinds: ["message_received"],
  },
  {
    id: "clients",
    get label() {
      return t("coach:words.clientsLabel");
    },
    kinds: ["client_accepted", "invite_expired"],
  },
] as const;
export type TodayFilterId =
  | "all"
  | "sessions"
  | (typeof TODAY_FILTERS)[number]["id"];

/** `total` counts everything in Today, its booked `sessions` included. */
export function todayFilterCounts(
  byKind: Record<string, number>,
  total: number,
  sessions = 0,
): { id: TodayFilterId; label: string; count: number }[] {
  const out: { id: TodayFilterId; label: string; count: number }[] = [
    { id: "all", label: t("coach:today.all"), count: total },
  ];
  if (sessions > 0) {
    out.push({
      id: "sessions",
      label: t("coach:today.sessions"),
      count: sessions,
    });
  }
  for (const f of TODAY_FILTERS) {
    const count = f.kinds.reduce((n, k) => n + (byKind[k] ?? 0), 0);
    if (count > 0) out.push({ id: f.id, label: f.label, count });
  }
  return out;
}

export function filterToday(
  queue: CoachTodayItem[],
  filter: TodayFilterId,
): CoachTodayItem[] {
  if (filter === "all") return queue;
  // Booked sessions come from the calendar, not the event queue.
  if (filter === "sessions") return [];
  const kinds = TODAY_FILTERS.find((f) => f.id === filter)?.kinds as
    | readonly string[]
    | undefined;
  return kinds ? queue.filter((i) => kinds.includes(i.kind)) : queue;
}

/** Today without these items, its counts lowered to match. */
export function withoutItems(
  today: CoachTodayPayload,
  eventIds: ReadonlySet<string>,
): CoachTodayPayload {
  const gone = today.queue.filter((i) => eventIds.has(i.eventId));
  if (gone.length === 0) return today;
  const byKind = { ...today.counts.byKind };
  for (const item of gone) {
    byKind[item.kind] = Math.max(0, (byKind[item.kind] ?? 0) - 1);
  }
  return {
    ...today,
    queue: today.queue.filter((i) => !eventIds.has(i.eventId)),
    counts: {
      total: Math.max(0, today.counts.total - gone.length),
      byKind,
    },
  };
}

/** Rows shown before "+N more" (C2b shows five). */
export const TODAY_VISIBLE_ROWS = 5;

const KIND_NOUN: Record<string, string> = {
  get check_in_completed() {
    return t("coach:today.noun.checkIn");
  },
  get form_completed() {
    return t("coach:today.noun.form");
  },
  get form_missed() {
    return t("coach:today.noun.missedForm");
  },
  get training_behind() {
    return t("coach:today.noun.behind");
  },
  get programme_ending() {
    return t("coach:today.noun.programme");
  },
  get client_accepted() {
    return t("coach:today.noun.client");
  },
  get invite_expired() {
    return t("coach:today.noun.invite");
  },
  get message_received() {
    return t("coach:today.noun.message");
  },
  get record_hit() {
    return t("coach:today.noun.record");
  },
};

/**
 * The C2b "+2 more · a record and a programme ending" line for the rows past
 * the first five. Names at most three kinds; past that, just the count.
 */
export function moreSummary(
  hidden: CoachTodayItem[],
  hiddenSessions = 0,
): string {
  const head = t("coach:today.moreCount", {
    number: hidden.length + hiddenSessions,
  });
  const nouns = [
    ...(hiddenSessions > 0 ? [t("coach:today.noun.session")] : []),
    ...new Set(
      hidden.map((i) => KIND_NOUN[i.kind] ?? t("coach:today.noun.update")),
    ),
  ];
  if (nouns.length > 3) return head;
  return `${head} · ${listOf(nouns)}`;
}

export type StripCell = {
  key: string;
  value: string;
  of: string | null;
  label: string;
};

/**
 * The C2b strip. Adherence is one cell per tracked area, never one blended
 * score (product rule, design B; Brad, 3 Dec: the canvas "Adherence" cell
 * becomes Training x/y and Calories x/y); an area no client tracks is left
 * out. Clients shows the seat cap ("14/20") when the plan has one.
 */
export function stripCells(
  total: number,
  activeClients: number | null,
  strip: CoachPracticeAdherence,
  clientLimit: number | null = null,
): StripCell[] {
  const cells: StripCell[] = [
    {
      key: "need",
      value: String(total),
      of: null,
      label: t("coach:today.needYou"),
    },
  ];
  if (activeClients !== null) {
    cells.push({
      key: "clients",
      value: String(activeClients),
      of: clientLimit !== null && clientLimit > 0 ? `/${clientLimit}` : null,
      label: t("coach:words.clientsLabel"),
    });
  }
  if (strip.training && strip.training.target > 0) {
    cells.push({
      key: "training",
      value: String(strip.training.done),
      of: `/${strip.training.target}`,
      label: t("coach:words.training"),
    });
  }
  if (strip.calories && strip.calories.daysCounted > 0) {
    cells.push({
      key: "calories",
      value: String(strip.calories.daysOnTarget),
      of: `/${strip.calories.daysCounted}`,
      label: t("coach:words.calories"),
    });
  }
  return cells;
}

// ─── Settings (C6e) ──────────────────────────────────────────────────────────

/**
 * The C6e rows, in the canvas's order and words (PER-187). "Check-in
 * overdue" is `form_missed` and "Workout missed" is `training_behind`.
 * Photos, meal plan not opened and habit streak are on the canvas but the
 * server has no event for them yet: `settingsRows` shows a row only once
 * the server reports its kind. The last three are events the server
 * records that the canvas doesn't draw; they stay so the coach can still
 * turn them off. A booking never pushes the coach (they made it), so it
 * has no row.
 */
export const SETTINGS_ROWS: { kind: string; label: string }[] = [
  {
    kind: "check_in_completed",
    get label() {
      return t("coach:settings.checkInSubmitted");
    },
  },
  {
    kind: "form_missed",
    get label() {
      return t("coach:settings.checkInOverdue");
    },
  },
  {
    kind: "workout_completed",
    get label() {
      return t("coach:settings.workoutCompleted");
    },
  },
  {
    kind: "training_behind",
    get label() {
      return t("coach:settings.workoutMissed");
    },
  },
  {
    kind: "record_hit",
    get label() {
      return t("coach:events.newRecord");
    },
  },
  {
    kind: "progress_photos_added",
    get label() {
      return t("coach:settings.photosAdded");
    },
  },
  {
    kind: "message_received",
    get label() {
      return t("coach:today.message");
    },
  },
  {
    kind: "form_completed",
    get label() {
      return t("coach:today.formCompleted");
    },
  },
  {
    kind: "meal_plan_not_opened",
    get label() {
      return t("coach:settings.planNotOpened");
    },
  },
  {
    kind: "habit_streak_broken",
    get label() {
      return t("coach:settings.habitBroken");
    },
  },
  {
    kind: "client_accepted",
    get label() {
      return t("coach:settings.clientJoined");
    },
  },
  {
    kind: "invite_expired",
    get label() {
      return t("coach:events.codeExpired");
    },
  },
  {
    kind: "programme_ending",
    get label() {
      return t("coach:settings.programmeEnding");
    },
  },
];

/**
 * The rows the server can save: a kind it doesn't report would be refused
 * (`unknown event kind`), so its row waits until the server adds it.
 */
export function settingsRows(
  known: Record<string, unknown>,
): { kind: string; label: string }[] {
  return SETTINGS_ROWS.filter((r) => r.kind in known);
}

export const CHANNEL_LABELS: Record<CoachChannel, string> = {
  get push() {
    return t("coach:settings.push");
  },
  get email() {
    return t("coach:settings.email");
  },
  get both() {
    return t("coach:settings.both");
  },
  get off() {
    return t("coach:settings.off");
  },
};

/**
 * The choices for one event. Email stays hidden while the server says
 * `emailAvailable: false` (Brad, 20 Nov); a channel already stored is kept
 * so the row never misreports it.
 */
export function channelOptions(
  emailAvailable: boolean,
  current: CoachChannel,
): CoachChannel[] {
  const base: CoachChannel[] = emailAvailable
    ? ["push", "email", "both", "off"]
    : ["push", "off"];
  return base.includes(current) ? base : [...base, current];
}

/** "21:00–07:00 · set by you", or "Off". */
export function quietSummary(q: {
  enabled: boolean;
  from: string | null;
  until: string | null;
}): string {
  if (!q.enabled || !q.from || !q.until) return t("coach:settings.off");
  return t("coach:settings.quietSetByYou", { from: q.from, until: q.until });
}
