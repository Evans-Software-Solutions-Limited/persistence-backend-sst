import {
  and,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  ne,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  coachDataSharingAreas,
  coachEvents,
  coachNotificationSettings,
  profiles,
  ptClientRelationships,
  type CoachEvent,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { DEFAULT_LANGUAGE, type Language } from "@persistence/i18n";
import { translatedNames } from "../../repositories/exerciseRepository";
import { withEventTranslations } from "../../translation/clientTextReads";
import {
  type ShownTranslation,
  translatedSince,
} from "../../translation/contentTranslations";
import { hhmm } from "../forms/scheduleRepository";
import { loadCoachPrefs } from "./coachEvents";
import { emailAvailable, publicPayload } from "./coachEmail";
import { gateHighlights } from "../forms/checkInHighlights";
import {
  sharingForRelationships,
  type SharingAreas,
} from "../../relationships/sharingAreas";
import {
  CHANNELS,
  COACH_EVENT_KINDS,
  DEFAULT_CHANNELS,
  TODAY_ACTIONS,
  TODAY_KINDS,
  isCoachEventKind,
  kindsForArea,
  type Channel,
  type CoachEventKind,
} from "./kinds";

/**
 * Reads and marks for the coach's notifications feed, Today and settings
 * (PER-117, design C D4). Every query is filtered by `trainer_id = caller`,
 * so coach B never sees coach A's events. An event about a client is only
 * shown while that coaching relationship is active and the client's account
 * isn't deleted; the one exception is an exit form's response, which stays
 * visible after coaching ends (Brad, 20 Nov).
 */

const clientProfile = profiles;

/**
 * An exit form's response, or the exit form going unanswered: the coach still
 * sees these after coaching ends (Brad, 20 Nov; Inspector Brad, #548). So
 * does the client leaving (PER-201, "Client joined or left"), which is only
 * ever written once the coaching has ended.
 */
const exitForm = sql`((${coachEvents.kind} in ('form_completed', 'form_missed')
  and coalesce(${coachEvents.payload} ->> 'trigger', '') = 'on_end')
  or ${coachEvents.kind} = 'client_left')`;

/**
 * PER-212: the event is about an area the client no longer shares with this
 * coach (a workout, a record, training behind, photos, a habit streak).
 */
function aboutUnsharedArea(): SQL {
  const a = coachDataSharingAreas;
  const off = (area: "workouts" | "photos" | "habits") =>
    and(inArray(coachEvents.kind, kindsForArea(area)), eq(a[area], false))!;
  return and(
    eq(a.relationshipId, coachEvents.relationshipId),
    or(off("workouts"), off("photos"), off("habits")),
  )!;
}

function visible(trainerId: string): SQL {
  return and(
    eq(coachEvents.trainerId, trainerId),
    notExists(
      getDb()
        .select({ one: sql`1` })
        .from(coachDataSharingAreas)
        .where(aboutUnsharedArea()),
    ),
    or(
      isNull(coachEvents.relationshipId),
      and(
        eq(ptClientRelationships.status, "active"),
        isNull(clientProfile.deletedAt),
      ),
      and(exitForm, isNull(clientProfile.deletedAt)),
    ),
  )!;
}

/** The Notifications page also leaves out what the coach removed (PER-242). */
const onPage = (trainerId: string) =>
  and(visible(trainerId), isNull(coachEvents.dismissedAt))!;

/** Further down the page than the cursor. */
const below = (cursor: FeedCursor) =>
  or(
    lt(coachEvents.occurredAt, cursor.occurredAt),
    and(
      eq(coachEvents.occurredAt, cursor.occurredAt),
      lt(coachEvents.id, cursor.id),
    ),
  )!;

const columns = {
  event: coachEvents,
  clientName: clientProfile.fullName,
  clientAvatarUrl: clientProfile.avatarUrl,
};

function base() {
  return getDb()
    .select(columns)
    .from(coachEvents)
    .leftJoin(
      ptClientRelationships,
      eq(ptClientRelationships.id, coachEvents.relationshipId),
    )
    .leftJoin(clientProfile, eq(clientProfile.id, coachEvents.clientId));
}

type Row = {
  event: CoachEvent;
  clientName: string | null;
  clientAvatarUrl: string | null;
};

export interface CoachEventDTO {
  id: string;
  kind: string;
  client: { id: string; name: string | null; avatarUrl: string | null } | null;
  relationshipId: string | null;
  entityType: string | null;
  entityId: string | null;
  payload: Record<string, unknown>;
  occurredAt: string;
  readAt: string | null;
  actionedAt: string | null;
  /** True when Today offers an action for this kind. */
  actionable: boolean;
  /** PER-246: of `payload.note`, in the coach's language. */
  translations?: { note?: ShownTranslation };
}

/**
 * PER-200: the areas each row's relationship shares now, for the rows whose
 * payload carries check-in highlights (the only facts that need it).
 */
async function highlightSharing(
  rows: Row[],
): Promise<Map<string, SharingAreas>> {
  const ids = rows
    .filter((r) => r.event.relationshipId && "highlights" in r.event.payload)
    .map((r) => r.event.relationshipId!);
  return sharingForRelationships(getDb(), ids);
}

function dto(row: Row, sharing: Map<string, SharingAreas>): CoachEventDTO {
  const e = row.event;
  return {
    id: e.id,
    kind: e.kind,
    client: e.clientId
      ? { id: e.clientId, name: row.clientName, avatarUrl: row.clientAvatarUrl }
      : null,
    relationshipId: e.relationshipId,
    entityType: e.entityType,
    entityId: e.entityId,
    // Check-in highlights follow what the client shares now (PER-200).
    payload: gateHighlights(
      publicPayload(e.payload),
      (e.relationshipId && sharing.get(e.relationshipId)) || null,
    ),
    occurredAt: e.occurredAt.toISOString(),
    readAt: e.readAt ? e.readAt.toISOString() : null,
    actionedAt: e.actionedAt ? e.actionedAt.toISOString() : null,
    actionable: e.kind in TODAY_ACTIONS,
  };
}

/** A new-record event's saved records; anything else has none. */
const savedRecords = (e: { kind: string; payload: Record<string, unknown> }) =>
  e.kind === "record_hit" && Array.isArray(e.payload.records)
    ? (e.payload.records as { exerciseId?: string; exerciseName?: string }[])
    : [];

/**
 * PER-246: the event keeps the English names it was saved with. They are
 * looked up by exercise here, once for the page, so the coach reads them in
 * their own language. A client's custom exercise keeps its saved name.
 */
async function withExerciseNames(
  events: CoachEventDTO[],
  language: Language,
): Promise<CoachEventDTO[]> {
  const names = await translatedNames(
    getDb(),
    events.flatMap((e) =>
      savedRecords(e).flatMap((r) => (r.exerciseId ? [r.exerciseId] : [])),
    ),
    language,
  );
  if (names.size === 0) return events;
  return events.map((e) => {
    const records = savedRecords(e);
    if (records.length === 0) return e;
    return {
      ...e,
      payload: {
        ...e.payload,
        records: records.map((r) => ({
          ...r,
          exerciseName: names.get(r.exerciseId ?? "") ?? r.exerciseName,
        })),
      },
    };
  });
}

// ─── Feed ────────────────────────────────────────────────────────────────────

export const FEED_DEFAULT_LIMIT = 50;
export const FEED_MAX_LIMIT = 200;

export function encodeCursor(e: { occurredAt: Date; id: string }): string {
  return Buffer.from(`${e.occurredAt.toISOString()}|${e.id}`).toString(
    "base64url",
  );
}

export type FeedCursor = { occurredAt: Date; id: string };

export function decodeCursor(raw: string): FeedCursor | null {
  const [at, id] = Buffer.from(raw, "base64url").toString("utf8").split("|");
  const occurredAt = new Date(at ?? "");
  if (!id || Number.isNaN(occurredAt.getTime())) return null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return { occurredAt, id };
}

export interface FeedQuery {
  kinds?: CoachEventKind[];
  clientId?: string;
  since?: Date;
  cursor?: FeedCursor;
  limit: number;
  /** Of the exercise names in new-record events. English when absent. */
  language?: Language;
}

export interface FeedPage {
  data: CoachEventDTO[];
  nextCursor: string | null;
  unreadCount: number;
  /** With `since`: hidden since then (coaching ended, or the coach removed it). */
  deletedIds?: string[];
}

export async function listFeed(
  trainerId: string,
  q: FeedQuery,
): Promise<FeedPage> {
  const filters: SQL[] = [onPage(trainerId)];
  if (q.kinds && q.kinds.length > 0) {
    filters.push(inArray(coachEvents.kind, q.kinds));
  }
  if (q.clientId) filters.push(eq(coachEvents.clientId, q.clientId));
  if (q.since) {
    filters.push(
      or(
        gt(coachEvents.updatedAt, q.since),
        translatedSince(q.since, coachEvents.id),
      )!,
    );
  }
  if (q.cursor) filters.push(below(q.cursor));
  const rows = (await base()
    .where(and(...filters))
    .orderBy(desc(coachEvents.occurredAt), desc(coachEvents.id))
    .limit(q.limit + 1)) as Row[];
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  const sharing = await highlightSharing(page);
  const unread = await getDb()
    .select({ n: count() })
    .from(coachEvents)
    .leftJoin(
      ptClientRelationships,
      eq(ptClientRelationships.id, coachEvents.relationshipId),
    )
    .leftJoin(clientProfile, eq(clientProfile.id, coachEvents.clientId))
    .where(and(onPage(trainerId), isNull(coachEvents.readAt)));
  const out: FeedPage = {
    data: await withEventTranslations(
      trainerId,
      await withExerciseNames(
        page.map((r) => dto(r, sharing)),
        q.language ?? DEFAULT_LANGUAGE,
      ),
    ),
    nextCursor: rows.length > q.limit && last ? encodeCursor(last.event) : null,
    unreadCount: Number(unread[0]?.n ?? 0),
  };
  if (q.since) {
    const hidden = await getDb()
      .select({ id: coachEvents.id })
      .from(coachEvents)
      .leftJoin(
        ptClientRelationships,
        eq(ptClientRelationships.id, coachEvents.relationshipId),
      )
      .where(
        and(
          eq(coachEvents.trainerId, trainerId),
          ...(q.clientId ? [eq(coachEvents.clientId, q.clientId)] : []),
          or(
            gt(coachEvents.dismissedAt, q.since),
            and(
              ne(ptClientRelationships.status, "active"),
              gt(ptClientRelationships.updatedAt, q.since),
              // `exitForm` coalesces the trigger, so the NOT is never NULL.
              sql`not ${exitForm}`,
            ),
          ),
        ),
      )
      .limit(FEED_MAX_LIMIT * 5);
    out.deletedIds = hidden.map((h) => h.id);
  }
  return out;
}

/** `{ids}` or every unread event. Idempotent: returns how many changed. */
export async function markRead(
  trainerId: string,
  ids: string[] | "all",
  now: Date = new Date(),
): Promise<number> {
  if (ids !== "all" && ids.length === 0) return 0;
  const updated = await getDb()
    .update(coachEvents)
    .set({ readAt: now, updatedAt: now })
    .where(
      and(
        eq(coachEvents.trainerId, trainerId),
        isNull(coachEvents.readAt),
        ...(ids === "all" ? [] : [inArray(coachEvents.id, ids)]),
      ),
    )
    .returning({ id: coachEvents.id });
  return updated.length;
}

/** What "Clear all" covers beyond the events the phone has loaded. */
export interface OlderEvents {
  /** The last event the phone has loaded. */
  than: FeedCursor;
  /** The filter on screen. */
  kinds?: CoachEventKind[];
  clientIds?: string[];
}

/**
 * PER-242: takes events off the Notifications page. Today and the other coach
 * screens keep them. A push or email still waiting (quiet hours) isn't sent
 * any more. Idempotent: returns how many changed.
 */
export async function dismissEvents(
  trainerId: string,
  ids: string[],
  older?: OlderEvents,
  now: Date = new Date(),
): Promise<number> {
  const olderIds =
    older &&
    getDb()
      .select({ id: coachEvents.id })
      .from(coachEvents)
      .leftJoin(
        ptClientRelationships,
        eq(ptClientRelationships.id, coachEvents.relationshipId),
      )
      .leftJoin(clientProfile, eq(clientProfile.id, coachEvents.clientId))
      .where(
        and(
          onPage(trainerId),
          below(older.than),
          older.kinds && inArray(coachEvents.kind, older.kinds),
          older.clientIds && inArray(coachEvents.clientId, older.clientIds),
        ),
      );
  const updated = await getDb()
    .update(coachEvents)
    .set({
      dismissedAt: now,
      updatedAt: now,
      pushState: sql`case when ${coachEvents.pushState} in ('pending', 'held') then 'skipped' else ${coachEvents.pushState} end`,
      payload: sql`${coachEvents.payload} - 'emailPending'`,
    })
    .where(
      and(
        eq(coachEvents.trainerId, trainerId),
        isNull(coachEvents.dismissedAt),
        or(
          inArray(coachEvents.id, ids),
          olderIds && inArray(coachEvents.id, olderIds),
        ),
      ),
    )
    .returning({ id: coachEvents.id });
  return updated.length;
}

// ─── Today ───────────────────────────────────────────────────────────────────

export const TODAY_LIMIT = 100;

export interface TodayItem {
  eventId: string;
  kind: string;
  client: CoachEventDTO["client"];
  facts: Record<string, unknown>;
  action: string;
  occurredAt: string;
  readAt: string | null;
}

export async function todayQueue(trainerId: string): Promise<{
  queue: TodayItem[];
  counts: { total: number; byKind: Record<string, number> };
}> {
  // Today only offers actions that can still be taken. After coaching ends,
  // visible() lets only exit forms through: an answered one can still be
  // reviewed, but a client who left can't be nudged (Inspector Brad, #548).
  const filter = and(
    visible(trainerId),
    or(
      isNull(coachEvents.relationshipId),
      eq(ptClientRelationships.status, "active"),
      ne(coachEvents.kind, "form_missed"),
    ),
    inArray(coachEvents.kind, TODAY_KINDS),
    isNull(coachEvents.actionedAt),
  );
  const rows = (await base()
    .where(filter)
    .orderBy(desc(coachEvents.occurredAt), desc(coachEvents.id))
    .limit(TODAY_LIMIT)) as Row[];
  const grouped = await getDb()
    .select({ kind: coachEvents.kind, n: count() })
    .from(coachEvents)
    .leftJoin(
      ptClientRelationships,
      eq(ptClientRelationships.id, coachEvents.relationshipId),
    )
    .leftJoin(clientProfile, eq(clientProfile.id, coachEvents.clientId))
    .where(filter)
    .groupBy(coachEvents.kind);
  const sharing = await highlightSharing(rows);
  const byKind: Record<string, number> = {};
  let total = 0;
  for (const g of grouped) {
    byKind[g.kind] = Number(g.n);
    total += Number(g.n);
  }
  return {
    queue: rows.map((r) => {
      const d = dto(r, sharing);
      return {
        eventId: d.id,
        kind: d.kind,
        client: d.client,
        facts: publicPayload(d.payload),
        action: TODAY_ACTIONS[d.kind as CoachEventKind]!,
        occurredAt: d.occurredAt,
        readAt: d.readAt,
      };
    }),
    counts: { total, byKind },
  };
}

/**
 * Marks a Today item done (and read). Idempotent: a second call returns the
 * first time. null when the event isn't the caller's.
 */
export async function markActioned(
  trainerId: string,
  eventId: string,
  now: Date = new Date(),
): Promise<{ eventId: string; actionedAt: string } | null> {
  const updated = await getDb()
    .update(coachEvents)
    .set({
      actionedAt: sql`coalesce(${coachEvents.actionedAt}, ${now.toISOString()}::timestamptz)`,
      readAt: sql`coalesce(${coachEvents.readAt}, ${now.toISOString()}::timestamptz)`,
      updatedAt: now,
    })
    .where(
      and(eq(coachEvents.id, eventId), eq(coachEvents.trainerId, trainerId)),
    )
    .returning({ actionedAt: coachEvents.actionedAt });
  const row = updated[0];
  if (!row?.actionedAt) return null;
  return { eventId, actionedAt: new Date(row.actionedAt).toISOString() };
}

// ─── Settings (C6) ───────────────────────────────────────────────────────────

export interface NotificationSettingsDTO {
  /** Every kind with its channel (the coach's choice, else the default). */
  channels: Record<CoachEventKind, Channel>;
  defaults: Record<CoachEventKind, Channel>;
  quietHours: { enabled: boolean; from: string | null; until: string | null };
  /** The coach's profile time zone, which quiet hours use. */
  timeZone: string;
  /** True when this stage can send coach emails (PER-201: a Resend key). */
  emailAvailable: boolean;
  revision: number;
  updatedAt: string | null;
}

export async function getSettings(
  trainerId: string,
): Promise<NotificationSettingsDTO> {
  const db = getDb();
  const prefs = await loadCoachPrefs(db, trainerId);
  const rows = await db
    .select({
      revision: coachNotificationSettings.revision,
      updatedAt: coachNotificationSettings.updatedAt,
    })
    .from(coachNotificationSettings)
    .where(eq(coachNotificationSettings.trainerId, trainerId))
    .limit(1);
  const channels = {} as Record<CoachEventKind, Channel>;
  for (const kind of COACH_EVENT_KINDS) {
    const chosen = prefs.channels[kind];
    channels[kind] =
      chosen && (CHANNELS as readonly string[]).includes(chosen)
        ? chosen
        : DEFAULT_CHANNELS[kind];
  }
  return {
    channels,
    defaults: { ...DEFAULT_CHANNELS },
    quietHours: {
      enabled: prefs.quietEnabled,
      from: prefs.quietFrom,
      until: prefs.quietUntil,
    },
    timeZone: prefs.timeZone,
    emailAvailable: emailAvailable(),
    revision: rows[0]?.revision ?? 0,
    updatedAt: rows[0]?.updatedAt ? rows[0].updatedAt.toISOString() : null,
  };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface SettingsInput {
  channels?: Record<string, string>;
  quietHours?: {
    enabled: boolean;
    from?: string | null;
    until?: string | null;
  };
  expectedRevision?: number;
}

export type SettingsResult =
  | { ok: true; settings: NotificationSettingsDTO }
  | { ok: false; status: 400; code: "invalid_settings"; message: string }
  | {
      ok: false;
      status: 409;
      code: "revision_conflict";
      current: NotificationSettingsDTO;
    };

export function checkSettings(input: SettingsInput): string | null {
  for (const [kind, channel] of Object.entries(input.channels ?? {})) {
    if (!isCoachEventKind(kind)) return `unknown event kind: ${kind}`;
    if (!(CHANNELS as readonly string[]).includes(channel)) {
      return `channel must be one of ${CHANNELS.join(", ")}`;
    }
  }
  const q = input.quietHours;
  if (q) {
    for (const t of [q.from, q.until]) {
      if (t !== undefined && t !== null && !TIME.test(t)) {
        return "quiet hours must be HH:MM";
      }
    }
    if (q.enabled && (!q.from || !q.until)) {
      return "quiet hours need from and until";
    }
    if (q.enabled && q.from === q.until) {
      return "quiet hours from and until must differ";
    }
  }
  return null;
}

/** PUT: merges `channels` into the stored map; replaces quiet hours. */
export async function putSettings(
  trainerId: string,
  input: SettingsInput,
  now: Date = new Date(),
): Promise<SettingsResult> {
  const invalid = checkSettings(input);
  if (invalid) {
    return {
      ok: false,
      status: 400,
      code: "invalid_settings",
      message: invalid,
    };
  }
  const conflict = await getDb().transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(coachNotificationSettings)
      .where(eq(coachNotificationSettings.trainerId, trainerId))
      .limit(1)
      .for("update");
    const row = rows[0];
    const current = row?.revision ?? 0;
    if (
      input.expectedRevision !== undefined &&
      input.expectedRevision !== current
    ) {
      return true;
    }
    const channels = { ...(row?.channels ?? {}), ...(input.channels ?? {}) };
    const q = input.quietHours;
    const quiet = q
      ? {
          quietEnabled: q.enabled,
          quietFrom: q.from ?? null,
          quietUntil: q.until ?? null,
        }
      : {
          quietEnabled: row?.quietEnabled ?? false,
          quietFrom: hhmm(row?.quietFrom),
          quietUntil: hhmm(row?.quietUntil),
        };
    if (!row) {
      const inserted = await tx
        .insert(coachNotificationSettings)
        .values({ trainerId, channels, ...quiet, revision: 1, updatedAt: now })
        .onConflictDoNothing()
        .returning({ trainerId: coachNotificationSettings.trainerId });
      // Another first save won the race: the caller's view is stale.
      return inserted.length === 0;
    }
    await tx
      .update(coachNotificationSettings)
      .set({ channels, ...quiet, revision: current + 1, updatedAt: now })
      .where(eq(coachNotificationSettings.trainerId, trainerId));
    return false;
  });
  const settings = await getSettings(trainerId);
  if (conflict) {
    return {
      ok: false,
      status: 409,
      code: "revision_conflict",
      current: settings,
    };
  }
  return { ok: true, settings };
}
