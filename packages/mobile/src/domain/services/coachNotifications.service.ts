import type {
  CoachChannel,
  CoachEvent,
  CoachEventClient,
  CoachFeedPage,
  CoachPracticeAdherence,
  CoachScheduleSession,
  CoachTodayItem,
  CoachTodayPayload,
} from "@/domain/models/coachNotifications";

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

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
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
const dayMonth = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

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
    if (mins < 1) return "now";
    if (mins < 60) return `${mins}m`;
    if (mins < 6 * 60) return `${Math.floor(mins / 60)}h`;
    return clock(d);
  }
  if (ago === 1) return "Yest.";
  if (ago > 1 && ago < 7) return WEEKDAYS[d.getDay()]!;
  return dayMonth(d);
}

/** A feed row's time: "Today 08:12", "Sun 10:14", "3 Nov". */
export function dayTime(isoString: string, now: Date): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const ago = daysAgo(d, now);
  if (ago === 0) return `Today ${clock(d)}`;
  if (ago > 0 && ago < 7) return `${WEEKDAYS[d.getDay()]} ${clock(d)}`;
  return dayMonth(d);
}

/** "Wed 28 Oct" for Today's header (C2b). */
export function shortDate(now: Date): string {
  return `${WEEKDAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]}`;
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
    const name = client.name ?? "A client";
    return {
      key: `client:${client.id}`,
      name,
      initials: initialsOfName(name),
      clientId: client.id,
      profileId: null,
    };
  }
  const profileId = str(payload.profileId);
  const name = str(payload.displayName) ?? "Your practice";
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
  in_person: "In person",
  video: "Video call",
  check_in_call: "Check-in call",
  own_training: "Your training",
};

export function sessionKindLabel(kind: string): string {
  return SESSION_KIND[kind] ?? "Session";
}

const join = (...bits: (string | null | false)[]) =>
  bits.filter((b): b is string => !!b).join(" · ");

/** What one feed event says, and where its action goes. */
export function describeEvent(e: CoachEvent, now: Date): EventView {
  const p = e.payload;
  const when = dayTime(e.occurredAt, now);
  const who = whoOf(e.client, p);
  switch (e.kind) {
    case "check_in_completed":
    case "form_completed":
      return {
        title: `${str(p.formTitle) ?? "A form"} done`,
        detail: join(when, p.late === true && "answered late"),
        tone: "done",
        pill: "Done",
        action: who.clientId
          ? {
              label: e.kind === "check_in_completed" ? "Review" : "Read",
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
        title: `${str(p.formTitle) ?? "A form"} not done`,
        detail: when,
        tone: "outstanding",
        // C10k's iPhone pill ("Not done"); the web's C10e says Outstanding.
        pill: "Not done",
        action: null,
      };
    case "workout_completed": {
      const rating = num(p.rating);
      const difficulty = num(p.difficulty);
      const note = str(p.note);
      return {
        title: `${str(p.workoutName) ?? "A workout"} done`,
        detail: join(
          when,
          rating !== null
            ? `rated ${rating}/5`
            : difficulty !== null && `difficulty ${difficulty}/10`,
          note && `“${note}”`,
        ),
        tone: "trained",
        pill: "Trained",
        action: null,
      };
    }
    case "record_hit": {
      const r = recordsText(p);
      return {
        title: r.count === 1 ? "New record" : `${r.count} new records`,
        detail: join(when, r.names || null),
        tone: "record",
        pill: "Record",
        action: null,
      };
    }
    case "client_accepted":
      return {
        title: "Accepted your invite",
        detail: when,
        tone: "info",
        pill: "Joined",
        action: null,
      };
    case "invite_expired":
      return {
        title: "Invite code expired",
        detail: join(when, "you can resend it"),
        tone: "outstanding",
        pill: "Expired",
        action: who.profileId
          ? {
              label: "Resend",
              target: { screen: "invited", profileId: who.profileId },
            }
          : null,
      };
    case "programme_ending": {
      const end = str(p.endDate);
      const left = num(p.remaining);
      return {
        title: `${str(p.programName) ?? "Programme"} ends soon`,
        detail: join(
          when,
          end && `ends ${dayMonth(calendarDate(end))}`,
          left !== null && `${left} workout${left === 1 ? "" : "s"} left`,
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
        title: "Behind on training",
        detail: join(
          when,
          str(p.label) ??
            (done !== null && target !== null
              ? `${done} of ${target} sessions`
              : null),
        ),
        tone: "outstanding",
        pill: "Behind",
        action: null,
      };
    }
    case "session_booked": {
      const action = str(p.action);
      const starts = str(p.startsAt);
      const verb =
        action === "cancelled"
          ? "cancelled"
          : action === "moved"
            ? "moved"
            : "booked";
      return {
        title: `${sessionKindLabel(str(p.sessionKind) ?? "")} ${verb}`,
        detail: join(when, starts && `for ${dayTime(starts, now)}`),
        tone: "info",
        pill: null,
        action: null,
      };
    }
    case "message_received":
      return {
        title: "New message",
        detail: when,
        tone: "info",
        pill: null,
        action: who.clientId
          ? {
              label: "Reply",
              target: { screen: "thread", clientId: who.clientId },
            }
          : null,
      };
    default:
      return {
        title: "A new update",
        detail: when,
        tone: "info",
        pill: null,
        action: null,
      };
  }
}

/** The C10k/C10l type filters. Kinds outside them show under All only. */
export const FEED_TYPES = [
  { id: "check-ins", label: "Check-ins", kinds: ["check_in_completed"] },
  { id: "forms", label: "Forms", kinds: ["form_completed"] },
  {
    id: "workouts",
    label: "Workouts",
    kinds: ["workout_completed", "record_hit"],
  },
  {
    id: "missed",
    label: "Missed and outstanding",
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

export function filterFeed(events: CoachEvent[], f: FeedFilter): CoachEvent[] {
  const kinds =
    f.types.length === 0
      ? null
      : new Set<string>(
          FEED_TYPES.filter((t) => f.types.includes(t.id)).flatMap(
            (t) => t.kinds,
          ),
        );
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
  if (g.unread > 0) bits.push(`${g.unread} new`);
  if (g.outstanding > 0) bits.push(`${g.outstanding} outstanding`);
  return bits.length > 0 ? bits.join(" · ") : "Nothing new";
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
      label = formTitle ?? "Form completed";
      facts = f.late === true ? "Answered late" : "New answers to review";
      break;
    case "form_missed":
      label = `Missed ${formTitle ?? "a form"}`;
      tone = "ember";
      facts = "Not answered by the due time";
      break;
    case "training_behind": {
      label = "Behind on training";
      tone = "ember";
      const done = num(f.done);
      const target = num(f.target);
      facts =
        str(f.label) ??
        (done !== null && target !== null
          ? `${done} of ${target} sessions in the last 7 days`
          : "Fewer sessions than their target");
      break;
    }
    case "programme_ending": {
      const end = str(f.endDate);
      const left = num(f.remaining);
      label = end
        ? `Programme ends ${dayMonth(calendarDate(end))}`
        : "Programme ends soon";
      facts = join(
        str(f.programName),
        left !== null && `${left} workout${left === 1 ? "" : "s"} left`,
      );
      break;
    }
    case "client_accepted":
      label = "Accepted your invite";
      facts = "Now on your client list";
      break;
    case "invite_expired":
      label = "Invite code expired";
      tone = "ember";
      facts = "Their personal code ran out";
      break;
    case "message_received":
      label = "New message";
      facts = str(f.preview) ?? "";
      break;
    default:
      label = "Needs you";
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
  const done = { kind: "done", label: "Done" } as const;
  if (action === "resend_invite") {
    return who.profileId
      ? {
          kind: "open",
          label: "Resend",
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
        label: "Review",
        target: { screen: "client", clientId, tab: "check-ins" },
      };
    case "reply":
      return {
        kind: "open",
        label: "Reply",
        target: { screen: "thread", clientId },
      };
    case "nudge_client":
    case "check_in_with_client":
    case "welcome_client":
      return {
        kind: "open",
        label: "Message",
        target: { screen: "thread", clientId },
      };
    case "plan_next_programme":
      return {
        kind: "open",
        label: "Plan next",
        target: { screen: "client", clientId },
      };
    default:
      return done;
  }
}

/**
 * The small type badge on a C2b queue row's avatar: a clipboard for answers
 * to review, a calendar for a missed form, a speech bubble for a message.
 */
export type TodayBadge =
  | "answers"
  | "missed"
  | "training"
  | "programme"
  | "client"
  | "message";

const TODAY_BADGE: Record<string, TodayBadge> = {
  check_in_completed: "answers",
  form_completed: "answers",
  form_missed: "missed",
  training_behind: "training",
  programme_ending: "programme",
  client_accepted: "client",
  invite_expired: "client",
  message_received: "message",
};

/** The row's badge, or null for a kind this build doesn't know. */
export function todayBadge(kind: string): TodayBadge | null {
  return TODAY_BADGE[kind] ?? null;
}

/** C2b chips. Records stay in Notifications: Today only holds actions. */
export const TODAY_FILTERS = [
  {
    id: "check-ins",
    label: "Check-ins",
    kinds: ["check_in_completed", "form_completed"],
  },
  {
    id: "flags",
    label: "Flags",
    kinds: ["form_missed", "training_behind", "programme_ending"],
  },
  { id: "messages", label: "Messages", kinds: ["message_received"] },
  {
    id: "clients",
    label: "Clients",
    kinds: ["client_accepted", "invite_expired"],
  },
] as const;
export type TodayFilterId = "all" | (typeof TODAY_FILTERS)[number]["id"];

export function todayFilterCounts(
  byKind: Record<string, number>,
  total: number,
): { id: TodayFilterId; label: string; count: number }[] {
  const out: { id: TodayFilterId; label: string; count: number }[] = [
    { id: "all", label: "All", count: total },
  ];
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
  check_in_completed: "a check-in",
  form_completed: "a form",
  form_missed: "a missed form",
  training_behind: "a client behind on training",
  programme_ending: "a programme ending",
  client_accepted: "a new client",
  invite_expired: "an expired invite",
  message_received: "a message",
  record_hit: "a record",
};

/**
 * The C2b "+2 more · a record and a programme ending" line for the rows past
 * the first five. Names at most three kinds; past that, just the count.
 */
export function moreSummary(hidden: CoachTodayItem[]): string {
  const head = `+${hidden.length} more`;
  const nouns = [
    ...new Set(hidden.map((i) => KIND_NOUN[i.kind] ?? "an update")),
  ];
  if (nouns.length > 3) return head;
  const list =
    nouns.length === 1
      ? nouns[0]!
      : `${nouns.slice(0, -1).join(", ")} and ${nouns[nouns.length - 1]}`;
  return `${head} · ${list}`;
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
    { key: "need", value: String(total), of: null, label: "Need you" },
  ];
  if (activeClients !== null) {
    cells.push({
      key: "clients",
      value: String(activeClients),
      of: clientLimit !== null && clientLimit > 0 ? `/${clientLimit}` : null,
      label: "Clients",
    });
  }
  if (strip.training && strip.training.target > 0) {
    cells.push({
      key: "training",
      value: String(strip.training.done),
      of: `/${strip.training.target}`,
      label: "Training",
    });
  }
  if (strip.calories && strip.calories.daysCounted > 0) {
    cells.push({
      key: "calories",
      value: String(strip.calories.daysOnTarget),
      of: `/${strip.calories.daysCounted}`,
      label: "Calories",
    });
  }
  return cells;
}

export type NextSession = {
  time: string;
  title: string;
  kind: string;
  /** A video call shows the canvas's camera icon; anything else a calendar. */
  video: boolean;
};

/**
 * The C2b "Next 12:30 · Priya Shah · Video call" line: today's first booking
 * that hasn't ended and isn't cancelled. Null when there's none.
 */
export function nextSession(
  sessions: CoachScheduleSession[],
  now: Date,
): NextSession | null {
  const next = sessions
    .filter(
      (s) => !s.cancelledAt && new Date(s.endsAt).getTime() > now.getTime(),
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  if (!next) return null;
  const own = next.kind === "own_training";
  const people = next.attendees
    .filter((a) => a.status !== "declined" && a.status !== "cancelled")
    .map((a) => a.name ?? "A client");
  return {
    time: clock(new Date(next.startsAt)),
    title: own
      ? (next.workout?.name ?? "Your training")
      : people.length > 0
        ? people.join(", ")
        : sessionKindLabel(next.kind),
    kind: sessionKindLabel(next.kind),
    video: next.kind === "video",
  };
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
  { kind: "check_in_completed", label: "Check-in submitted" },
  { kind: "form_missed", label: "Check-in overdue" },
  { kind: "workout_completed", label: "Workout completed" },
  { kind: "training_behind", label: "Workout missed" },
  { kind: "record_hit", label: "New record" },
  { kind: "progress_photos_added", label: "Progress photos added" },
  { kind: "message_received", label: "Message" },
  { kind: "form_completed", label: "Form completed" },
  { kind: "meal_plan_not_opened", label: "Meal plan not opened for 3 days" },
  { kind: "habit_streak_broken", label: "Habit streak broken" },
  { kind: "client_accepted", label: "Client joined" },
  { kind: "invite_expired", label: "Invite code expired" },
  { kind: "programme_ending", label: "Programme ending" },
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
  push: "Notification",
  email: "Email",
  both: "Notification and email",
  off: "Off",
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
  if (!q.enabled || !q.from || !q.until) return "Off";
  return `${q.from}–${q.until} · set by you`;
}
