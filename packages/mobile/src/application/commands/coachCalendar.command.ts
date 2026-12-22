import type {
  CoachCalendarCache,
  CoachCalendarRange,
  CoachSession,
  CoachSessionPatch,
  MyCoachSession,
  MyCoachSessions,
  NewCoachSession,
  SessionAnswer,
  SessionScope,
} from "@/domain/models/coachCalendar";
import type { StoragePort, SyncQueueEntry } from "@/domain/ports/storage.port";
import { isAutoResolvableSyncEntry } from "@/domain/ports/sync.types";
import {
  applyCancel,
  applyPatch,
  isLocalSessionId,
  localSessions,
  mergeSessions,
  overlayRange,
  scopeIds,
} from "@/domain/services/coachCalendar.service";

/**
 * PER-144 part 2 (APP-I2 on iPhone): the offline side of the calendar and
 * bookings (design I, "Offline").
 *
 * | entity type              | request                                          |
 * | ------------------------ | ------------------------------------------------ |
 * | `coach_session`          | POST /trainers/me/sessions (Idempotency-Key)     |
 * |                          | PATCH /trainers/me/sessions/:id?scope= + revision |
 * |                          | DELETE /trainers/me/sessions/:id?scope=          |
 * | `my_coach_session_answer`| POST /users/me/coach-sessions/:id/respond        |
 *
 * Entity ids are `<userId>:<sessionId>`. Screens try a coach write online
 * first (so 422/404 land on the form) and queue it only when offline or the
 * request didn't get an answer; the athlete's answer is always queued, then
 * sent.
 *
 * A session booked offline gets a `local-…` id (repeats `<id>-2`, `<id>-3`…).
 * Until it syncs it can only be cancelled as a whole, which drops the queued
 * create; edits wait for the server's id.
 *
 * Revisions: an edit folds into a queued, never-sent edit of the same session
 * and scope. When an edit syncs, later queued edits based on the revision it
 * sent move to the server's new one (this phone's own chain). A 409 means
 * someone changed it elsewhere: the cache takes the server's copy, the
 * session's queued edits are dropped, and the calendar says so once.
 */

export const COACH_SESSION_ENTITY = "coach_session";
export const MY_SESSION_ANSWER_ENTITY = "my_coach_session_answer";

export const SESSIONS_ENDPOINT = "/trainers/me/sessions";

export type CoachCalendarDeps = {
  storage: StoragePort;
  userId: string;
  now?: () => Date;
};

function nowIso(deps: CoachCalendarDeps): string {
  return (deps.now?.() ?? new Date()).toISOString();
}

export function newLocalSessionId(): string {
  return `local-${Date.now().toString(36)}${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}

function parseObject(payload: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(payload) as unknown;
    return typeof v === "object" && v !== null && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function userOf(entry: SyncQueueEntry): string | null {
  return entry.entityId?.split(":")[0] || null;
}

function sessionOf(entry: SyncQueueEntry): string | null {
  return entry.entityId?.split(":")[1] || null;
}

/** `local-abc-3` → `local-abc` (the create that stands for it). */
export function localBase(id: string): string {
  return id.split("-").slice(0, 2).join("-");
}

/** A queued row nothing has sent yet: safe to fold into or drop. */
function isFoldable(e: SyncQueueEntry): boolean {
  return (
    (e.status === "pending" || e.status === "failed") &&
    e.retryCount < e.maxRetries &&
    e.dispatchCount === 0
  );
}

/** Rows of one type for this user that can still reach the server. */
export function liveEntries(
  storage: StoragePort,
  entityType: string,
  userId: string,
): SyncQueueEntry[] {
  return storage
    .getUncompletedMutations()
    .filter(
      (e) =>
        e.entityType === entityType &&
        e.entityId?.startsWith(`${userId}:`) === true &&
        isAutoResolvableSyncEntry(e),
    );
}

export function sessionEndpoint(id: string, scope: SessionScope): string {
  return `${SESSIONS_ENDPOINT}/${encodeURIComponent(id)}?scope=${scope}`;
}

/** Every session on the phone, in the browsed weeks or those around today. */
function heldSessions(cached: CoachCalendarCache | null): CoachSession[] {
  if (!cached) return [];
  const ids = new Set(cached.sessions.map((s) => s.id));
  const near = cached.aroundToday?.sessions ?? [];
  return [...cached.sessions, ...near.filter((s) => !ids.has(s.id))];
}

/** Changes both ranges the phone keeps, so Today and Calendar agree. */
function changeSessions(
  cached: CoachCalendarCache,
  change: (sessions: CoachSession[]) => CoachSession[],
): CoachCalendarCache {
  const near = cached.aroundToday;
  return {
    ...cached,
    sessions: change(cached.sessions),
    ...(near
      ? { aroundToday: { ...near, sessions: change(near.sessions) } }
      : {}),
  };
}

function writeSessions(
  deps: CoachCalendarDeps,
  change: (sessions: CoachSession[]) => CoachSession[],
): void {
  const { storage, userId } = deps;
  const cached = storage.getCachedCoachCalendar(userId);
  if (!cached) return;
  storage.cacheCoachCalendar(userId, changeSessions(cached, change));
}

// ── What the screens show and allow ─────────────────────────────────────────

/**
 * Where a session stands on this phone: `synced` (the server knows it),
 * `waiting` (booked offline, not sent yet) or `sending` (booked offline and
 * on its way, so it can't be changed until the answer arrives).
 */
export function sessionSyncState(
  storage: StoragePort,
  userId: string,
  sessionId: string,
): "synced" | "waiting" | "sending" {
  if (!isLocalSessionId(sessionId)) return "synced";
  const create = liveEntries(storage, COACH_SESSION_ENTITY, userId).find(
    (e) => e.method === "POST" && sessionOf(e) === localBase(sessionId),
  );
  if (!create) return "synced";
  return isFoldable(create) ? "waiting" : "sending";
}

/** Sessions a queued "this and later" write of `target` reaches. */
function seriesFrom(
  sessions: readonly CoachSession[],
  target: CoachSession,
): CoachSession[] {
  if (!target.seriesId) return [target];
  return sessions.filter(
    (s) =>
      s.id === target.id ||
      (s.seriesId === target.seriesId && s.startsAt >= target.startsAt),
  );
}

/**
 * Ids of the cached sessions a queued write still covers: the session each
 * row is keyed on and, for a "this and later" edit or cancel, the series'
 * later occurrences it already changed on the phone.
 */
function queuedSessionIds(
  live: readonly SyncQueueEntry[],
  sessions: readonly CoachSession[],
): Set<string> {
  const ids = new Set<string>();
  for (const e of live) {
    const id = sessionOf(e);
    if (!id) continue;
    ids.add(id);
    if (!e.endpoint.endsWith("scope=series")) continue;
    const target = sessions.find((s) => s.id === id);
    if (target) for (const s of seriesFrom(sessions, target)) ids.add(s.id);
  }
  return ids;
}

/**
 * Whether a write of `target` with `scope` overlaps one still queued. Then
 * the new write goes in the queue behind it, not straight to the API: an
 * online PATCH would carry the queued revision and miss the queued fields,
 * and its answer would overwrite them in the cache.
 */
export function hasQueuedWrites(
  storage: StoragePort,
  userId: string,
  target: CoachSession,
  scope: SessionScope,
): boolean {
  const live = liveEntries(storage, COACH_SESSION_ENTITY, userId);
  if (live.length === 0) return false;
  const sessions = heldSessions(storage.getCachedCoachCalendar(userId));
  const queued = queuedSessionIds(live, sessions);
  const reach = scope === "series" ? seriesFrom(sessions, target) : [];
  return [target, ...reach].some((s) => queued.has(s.id));
}

// ── The server answered online ─────────────────────────────────────────────

/** A create or edit the server accepted online: its copies go in the cache. */
export function rememberSessions(
  deps: CoachCalendarDeps,
  series: readonly CoachSession[],
): void {
  writeSessions(deps, (sessions) => mergeSessions(sessions, series));
}

/** A cancel the server accepted online. */
export function rememberCancelled(
  deps: CoachCalendarDeps,
  session: CoachSession,
  scope: SessionScope,
): void {
  writeSessions(deps, (sessions) =>
    applyCancel(sessions, session.id, scope, nowIso(deps)),
  );
}

/** A 409 answered online: the server's copy replaces the phone's. */
export function rememberServerCopy(
  deps: CoachCalendarDeps,
  current: CoachSession,
): void {
  writeSessions(deps, (sessions) => mergeSessions(sessions, [current]));
}

/** The calendar said "changed on another device"; don't say it again. */
export function dismissCalendarConflict(deps: CoachCalendarDeps): void {
  const { storage, userId } = deps;
  const cached = storage.getCachedCoachCalendar(userId);
  if (!cached?.conflict) return;
  storage.cacheCoachCalendar(userId, { ...cached, conflict: false });
}

// ── Queued writes ───────────────────────────────────────────────────────────

/**
 * Book a session offline (or after a request got no answer). Pass the key
 * the online attempt sent, so the replay can't book it twice. Returns the
 * sessions as the calendar shows them.
 */
export function queueCreateSessionCommand(
  deps: CoachCalendarDeps,
  input: NewCoachSession,
  opts: {
    idempotencyKey: string;
    names: Record<string, string>;
    workoutName: string | null;
  },
): CoachSession[] {
  const localId = newLocalSessionId();
  const sessions = localSessions(input, localId, {
    names: opts.names,
    workoutName: opts.workoutName,
    nowIso: nowIso(deps),
  });
  writeSessions(deps, (cached) => mergeSessions(cached, sessions));
  deps.storage.enqueueMutation({
    entityType: COACH_SESSION_ENTITY,
    entityId: `${deps.userId}:${localId}`,
    operation: "create",
    payload: input,
    endpoint: SESSIONS_ENDPOINT,
    method: "POST",
    idempotencyKey: opts.idempotencyKey,
  });
  return sessions;
}

/**
 * Edit a session offline. Folds into a never-sent edit of the same session
 * and scope (keeping that edit's revision); otherwise queues a PATCH with
 * the revision the phone has.
 *
 * `maybeSent`: an online attempt got no answer, so the server may already
 * hold this edit. The row is queued as sent: later edits don't fold into
 * it (its replay may 409 against itself, see `applyCoachSessionRefusal`)
 * and queue behind it instead.
 *
 * Every new "this and later" row notes the later occurrences the phone
 * holds and their revisions (`seriesBases`): any send of it, online or by
 * the drain, can commit without an answer, and its replay then needs them.
 */
export function queueEditSessionCommand(
  deps: CoachCalendarDeps,
  session: CoachSession,
  patch: CoachSessionPatch,
  scope: SessionScope,
  workoutName: string | null,
  opts: { maybeSent?: boolean } = {},
): void {
  const { storage, userId } = deps;
  const before = heldSessions(storage.getCachedCoachCalendar(userId));
  const bases = scope === "series" ? laterRevisions(before, session) : null;
  writeSessions(deps, (sessions) =>
    applyPatch(sessions, session.id, patch, scope, {
      workoutName,
      nowIso: nowIso(deps),
    }),
  );
  const endpoint = sessionEndpoint(session.id, scope);
  const { expectedRevision: _ignored, ...fields } = patch;
  const entityId = `${userId}:${session.id}`;
  const waiting = opts.maybeSent
    ? undefined
    : storage
        .getQueuedEntriesForEntity(COACH_SESSION_ENTITY, entityId)
        .find(
          (e) =>
            e.method === "PATCH" && e.endpoint === endpoint && isFoldable(e),
        );
  if (waiting) {
    const body = parseObject(waiting.payload) ?? {};
    storage.updateMutationPayload(waiting.id, { ...body, ...fields });
    return;
  }
  storage.enqueueMutation({
    entityType: COACH_SESSION_ENTITY,
    entityId,
    operation: "update",
    payload: { ...fields, expectedRevision: session.revision },
    endpoint,
    method: "PATCH",
  });
  const row = storage
    .getQueuedEntriesForEntity(COACH_SESSION_ENTITY, entityId)
    .at(-1);
  if (!row) return;
  if (opts.maybeSent) storage.markMutationDispatched(row.id);
  const cached = storage.getCachedCoachCalendar(userId);
  if (bases && cached) {
    storage.cacheCoachCalendar(userId, {
      ...cached,
      seriesBases: { ...cached.seriesBases, [String(row.id)]: bases },
    });
  }
}

/**
 * The uncancelled later occurrences of `target`'s series in `sessions`, by
 * id → revision.
 */
function laterRevisions(
  sessions: readonly CoachSession[],
  target: CoachSession,
): Record<string, number> {
  return Object.fromEntries(
    seriesFrom(sessions, target)
      .filter((s) => s.id !== target.id && !s.cancelledAt)
      .map((s) => [s.id, s.revision]),
  );
}

/** A queued row settled: its note of what the phone held goes. */
function forgetSeriesBase(
  storage: StoragePort,
  userId: string,
  entryId: number,
): void {
  const cached = storage.getCachedCoachCalendar(userId);
  const key = String(entryId);
  if (!cached?.seriesBases || !(key in cached.seriesBases)) return;
  const { [key]: _gone, ...rest } = cached.seriesBases;
  storage.cacheCoachCalendar(userId, { ...cached, seriesBases: rest });
}

export type CancelOutcome = "dropped" | "queued" | "busy";

/**
 * Cancel a session offline. A session booked offline and not sent yet is
 * simply dropped with its whole booking; one being sent can't be cancelled
 * until it lands (`busy`). Otherwise the DELETE is queued, and never-sent
 * edits of the sessions it cancels are dropped.
 */
export function queueCancelSessionCommand(
  deps: CoachCalendarDeps,
  session: CoachSession,
  scope: SessionScope,
): CancelOutcome {
  const { storage, userId } = deps;
  if (isLocalSessionId(session.id)) {
    const base = localBase(session.id);
    const create = liveEntries(storage, COACH_SESSION_ENTITY, userId).find(
      (e) => e.method === "POST" && sessionOf(e) === base,
    );
    if (create && !isFoldable(create)) return "busy";
    if (create) storage.discardEntries([create.id]);
    writeSessions(deps, (sessions) =>
      sessions.filter((s) => localBase(s.id) !== base),
    );
    return "dropped";
  }
  const cached = storage.getCachedCoachCalendar(userId);
  const touched = cached
    ? scopeIds(heldSessions(cached), session, scope)
    : new Set([session.id]);
  const stale = liveEntries(storage, COACH_SESSION_ENTITY, userId)
    .filter(
      (e) =>
        e.method === "PATCH" &&
        touched.has(sessionOf(e) ?? "") &&
        isFoldable(e) &&
        (scope === "series" || e.endpoint.endsWith("scope=this")),
    )
    .map((e) => e.id);
  if (stale.length > 0) storage.discardEntries(stale);
  writeSessions(deps, (sessions) =>
    applyCancel(sessions, session.id, scope, nowIso(deps)),
  );
  storage.enqueueMutation({
    entityType: COACH_SESSION_ENTITY,
    entityId: `${userId}:${session.id}`,
    operation: "delete",
    payload: {},
    endpoint: sessionEndpoint(session.id, scope),
    method: "DELETE",
  });
  return "queued";
}

// ── The athlete's answer ────────────────────────────────────────────────────

export function answerEndpoint(sessionId: string): string {
  return `/users/me/coach-sessions/${encodeURIComponent(sessionId)}/respond`;
}

/**
 * Accept or decline, offline too: shown at once and queued. A newer answer
 * replaces one that hasn't been sent.
 */
export function queueAnswerCommand(
  deps: CoachCalendarDeps,
  sessionId: string,
  status: SessionAnswer,
): void {
  const { storage, userId } = deps;
  const cached = storage.getCachedMyCoachSessions(userId);
  if (cached) {
    storage.cacheMyCoachSessions(userId, {
      ...cached,
      sessions: cached.sessions.map((s) =>
        s.id === sessionId ? { ...s, status } : s,
      ),
    });
  }
  const waiting = storage
    .getQueuedEntriesForEntity(
      MY_SESSION_ANSWER_ENTITY,
      `${userId}:${sessionId}`,
    )
    .find(isFoldable);
  if (waiting) {
    storage.updateMutationPayload(waiting.id, { status });
    return;
  }
  storage.enqueueMutation({
    entityType: MY_SESSION_ANSWER_ENTITY,
    entityId: `${userId}:${sessionId}`,
    operation: "update",
    payload: { status },
    endpoint: answerEndpoint(sessionId),
    method: "POST",
  });
}

/**
 * The server won't take an answer any more: the session was cancelled, has
 * started, or the athlete isn't booked on it (409), or it's gone (404).
 * Nothing left to send; the next read shows how it stands.
 */
export function isSettledAnswerRefusal(
  entry: SyncQueueEntry,
  status: number,
): boolean {
  return (
    entry.entityType === MY_SESSION_ANSWER_ENTITY &&
    (status === 404 || status === 409)
  );
}

// ── Queue replay: successes and refusals ───────────────────────────────────

function sentRevision(entry: SyncQueueEntry): number | null {
  const body = parseObject(entry.payload);
  return typeof body?.expectedRevision === "number"
    ? body.expectedRevision
    : null;
}

/**
 * A queued session write synced. A create's server copies replace its
 * `local-…` sessions; an edit's replace the phone's unless another edit of
 * them is still queued (then only the revision moves). Later queued edits
 * based on the revision just used move to the new one. Non-fatal by
 * contract: the request already succeeded.
 */
export function applyCoachSessionSyncSuccess(
  storage: StoragePort,
  entry: SyncQueueEntry,
  data: unknown,
): void {
  if (entry.entityType !== COACH_SESSION_ENTITY || entry.method === "DELETE") {
    return;
  }
  const userId = userOf(entry);
  const id = sessionOf(entry);
  const body = data as { data?: CoachSession; series?: CoachSession[] } | null;
  const series = body?.series ?? (body?.data ? [body.data] : []);
  if (!userId || !id || series.length === 0) return;
  const deps = { storage, userId };
  forgetSeriesBase(storage, userId, entry.id);

  if (entry.method === "POST") {
    writeSessions(deps, (sessions) =>
      mergeSessions(
        sessions.filter((s) => localBase(s.id) !== id),
        series,
      ),
    );
    return;
  }

  const live = liveEntries(storage, COACH_SESSION_ENTITY, userId).filter(
    (e) => e.id !== entry.id,
  );
  const from = sentRevision(entry);
  const busy = new Set<string>();
  for (const server of series) {
    for (const e of live) {
      if (sessionOf(e) !== server.id) continue;
      busy.add(server.id);
      if (e.method !== "PATCH") continue;
      const b = parseObject(e.payload);
      const was = b?.expectedRevision;
      // The edited session moves from the revision this phone sent; the
      // series' other sessions move only when ours was the one change.
      const ours =
        server.id === id ? was === from : was === server.revision - 1;
      if (b && ours) {
        storage.updateMutationPayload(e.id, {
          ...b,
          expectedRevision: server.revision,
        });
      }
    }
  }
  writeSessions(deps, (sessions) => {
    const keep = sessions.map((s) => {
      if (!busy.has(s.id)) return s;
      const server = series.find((x) => x.id === s.id)!;
      return { ...s, revision: server.revision };
    });
    return mergeSessions(
      keep,
      series.filter((s) => !busy.has(s.id)),
    );
  });
  // Later series edits' notes move on by the same rule as their revisions.
  const cached = storage.getCachedCoachCalendar(userId);
  if (!cached?.seriesBases) return;
  const seriesBases = Object.fromEntries(
    Object.entries(cached.seriesBases).map(([row, bases]) => {
      const moved = { ...bases };
      for (const server of series) {
        const was = bases[server.id];
        const ours =
          server.id === id ? was === from : was === server.revision - 1;
        if (was !== undefined && ours) moved[server.id] = server.revision;
      }
      return [row, moved];
    }),
  );
  storage.cacheCoachCalendar(userId, { ...cached, seriesBases });
}

/**
 * A queued edit or cancel the server refused in a way a retry can't fix:
 *   - 409 `revision_conflict` / `session_cancelled` with the server's copy:
 *     the cache takes it, the session's queued edits are dropped (each was
 *     based on the old revision) and the calendar says so once;
 *   - 404 `session_not_found`: the session is gone; the row is dropped.
 * Returns false for anything else (the drain's ordinary failure path).
 */
export function applyCoachSessionRefusal(
  storage: StoragePort,
  entry: SyncQueueEntry,
  status: number,
  bodyText: string,
): boolean {
  if (entry.entityType !== COACH_SESSION_ENTITY || entry.method === "POST") {
    return false;
  }
  const userId = userOf(entry);
  const id = sessionOf(entry);
  if (!userId || !id) return false;
  if (status === 404) {
    storage.discardEntries([entry.id]);
    forgetSeriesBase(storage, userId, entry.id);
    return true;
  }
  if (status !== 409) return false;
  const body = parseObject(bodyText);
  const current = body?.current as CoachSession | undefined;
  if (!current || typeof current.id !== "string") return false;
  if (body?.code === "revision_conflict" && alreadyApplied(entry, current)) {
    // Our own edit, already on the server (its first send got no answer):
    // it synced. Later edits move on from the revision it made.
    applyCoachSessionSyncSuccess(storage, entry, {
      data: current,
      series: [current, ...movedWith(storage, userId, entry)],
    });
    storage.markMutationCompleted(entry.id);
    return true;
  }
  forgetSeriesBase(storage, userId, entry.id);
  const stale = storage
    .getQueuedEntriesForEntity(COACH_SESSION_ENTITY, `${userId}:${id}`)
    .filter(
      (e) =>
        e.id !== entry.id && e.status !== "in_flight" && e.method === "PATCH",
    )
    .map((e) => e.id);
  storage.discardEntries([entry.id, ...stale]);
  const cached = storage.getCachedCoachCalendar(userId);
  if (cached) {
    storage.cacheCoachCalendar(userId, {
      ...changeSessions(cached, (all) => mergeSessions(all, [current])),
      conflict: true,
    });
  }
  return true;
}

/**
 * A PATCH that may already have reached the server (an earlier send got no
 * answer: queued "maybe sent", or dispatched before this send) whose 409
 * copy is exactly one revision on from the one it sent and already holds
 * every field it sent: the server took this edit before. On a first send
 * the same copy is another device's change, a real conflict.
 *
 * `entry` is the drain's copy read just before this send, so its
 * `dispatchCount` counts only the earlier sends.
 */
function alreadyApplied(entry: SyncQueueEntry, current: CoachSession): boolean {
  if (entry.method !== "PATCH" || current.cancelledAt) return false;
  if (entry.dispatchCount === 0) return false;
  const body = parseObject(entry.payload);
  const sent = sentRevision(entry);
  if (!body || sent === null || current.revision !== sent + 1) return false;
  const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);
  return Object.entries(body).every(([field, value]) => {
    switch (field) {
      case "expectedRevision":
        return true;
      case "startsAt":
        return (
          typeof value === "string" &&
          Date.parse(value) === Date.parse(current.startsAt)
        );
      case "workoutId":
        return same(value, current.workout?.id);
      case "clientIds": {
        if (!Array.isArray(value)) return false;
        const have = current.attendees.map((a) => a.clientId).sort();
        return [...(value as string[])].sort().join() === have.join();
      }
      case "kind":
      case "durationMin":
      case "location":
      case "videoUrl":
      case "notes":
      case "reminderMinutes":
        return same(value, current[field]);
      default:
        return false;
    }
  });
}

/**
 * The later occurrences a "this and later" edit also moved on the server.
 * A 409 carries only the named session, so they're the phone's copies (the
 * edit is already applied to them) one revision on, as the server's would
 * be. Only the occurrences noted when the edit was queued, and still at
 * the noted revision: anything a read brought in since is the server's
 * copy and already right.
 */
function movedWith(
  storage: StoragePort,
  userId: string,
  entry: SyncQueueEntry,
): CoachSession[] {
  const cached = storage.getCachedCoachCalendar(userId);
  const bases = cached?.seriesBases?.[String(entry.id)];
  if (!cached || !bases) return [];
  return heldSessions(cached)
    .filter((s) => bases[s.id] === s.revision && !s.cancelledAt)
    .map((s) => ({ ...s, revision: s.revision + 1 }));
}

// ── Reads keep queued intent ───────────────────────────────────────────────

/**
 * The phone's copy changed after this read was taken, so the read would undo
 * it: a write answered while a slower read was on its way. `asOf` passes it
 * within minutes, so nothing the server disagrees with is kept for long.
 */
function newerThanRead(
  mine: CoachSession,
  read: CoachCalendarRange,
  theirs: CoachSession | undefined,
): boolean {
  const changed = Date.parse(mine.updatedAt);
  if (!(changed > Date.parse(read.asOf))) return false;
  if (!theirs) return true;
  return mine.revision === theirs.revision
    ? changed > Date.parse(theirs.updatedAt)
    : mine.revision > theirs.revision;
}

/**
 * A calendar read keeps the phone's copy of every session with a write still
 * queued (it's newer), including the later occurrences a queued "this and
 * later" edit or cancel reaches, and sessions booked offline that the server
 * hasn't seen, when they fall in the range read. A write answered while the
 * read was on its way is kept too.
 */
function keepOurs(
  storage: StoragePort,
  userId: string,
  cached: CoachCalendarCache,
  server: CoachCalendarRange,
): {
  read: CoachCalendarRange;
  notes: Pick<CoachCalendarCache, "conflict" | "seriesBases">;
} {
  const held = heldSessions(cached);
  const live = liveEntries(storage, COACH_SESSION_ENTITY, userId);
  const conflict = cached.conflict ? { conflict: true } : {};
  const pending = queuedSessionIds(live, held);
  const theirs = new Map(server.sessions.map((s) => [s.id, s]));
  const mine = held.filter(
    (s) =>
      pending.has(s.id) ||
      (isLocalSessionId(s.id) && pending.has(localBase(s.id))) ||
      newerThanRead(s, server, theirs.get(s.id)),
  );
  const mineIds = new Set(mine.map((s) => s.id));
  const inRange = mine.filter(
    (s) => s.startsAt >= server.from && s.startsAt < server.to,
  );
  // A queued session the phone doesn't hold keeps the server's copy.
  const fresh = server.sessions.filter((s) => !mineIds.has(s.id));
  const read = {
    ...server,
    sessions: mine.length ? mergeSessions(fresh, inRange) : server.sessions,
  };
  if (live.length === 0) {
    const { seriesBases } = cached;
    return {
      read,
      notes: { ...conflict, ...(seriesBases && { seriesBases }) },
    };
  }
  // A series edit not sent yet can't be on the server, so the occurrences
  // this read brings in are noted at the revisions it read.
  const seriesBases = { ...cached.seriesBases };
  for (const e of live) {
    if (e.method !== "PATCH" || e.dispatchCount > 0) continue;
    if (!e.endpoint.endsWith("scope=series")) continue;
    const target = held.find((s) => s.id === sessionOf(e));
    if (!target) continue;
    const key = String(e.id);
    seriesBases[key] = {
      ...seriesBases[key],
      ...laterRevisions(fresh, target),
    };
  }
  return { read, notes: { ...conflict, seriesBases } };
}

/** Whether a range spans the day it is now, by the server's clock. */
const spansNow = (r: CoachCalendarRange, asOf: string) =>
  Date.parse(r.from) <= Date.parse(asOf) && Date.parse(asOf) < Date.parse(r.to);

/**
 * The calendar read the weeks it shows. They replace the weeks it showed
 * before; the weeks around today stay, with any days both hold brought up to
 * date. The first time it leaves today's weeks, those become the ones kept.
 */
export function reconcileCoachCalendar(
  storage: StoragePort,
  userId: string,
  server: CoachCalendarRange,
): CoachCalendarCache {
  const cached = storage.getCachedCoachCalendar(userId);
  if (!cached) return { ...server };
  const { read, notes } = keepOurs(storage, userId, cached, server);
  const near = cached.aroundToday;
  const keep =
    !(near && spansNow(near, server.asOf)) && spansNow(cached, server.asOf)
      ? cached
      : near;
  return {
    ...read,
    ...notes,
    ...(keep ? { aroundToday: overlayRange(keep, read) } : {}),
  };
}

/**
 * Coach Today read the weeks around today. The weeks the calendar shows stay,
 * with any days both hold brought up to date.
 */
export function reconcileAroundToday(
  storage: StoragePort,
  userId: string,
  server: CoachCalendarRange,
): CoachCalendarCache {
  const cached = storage.getCachedCoachCalendar(userId);
  if (!cached) return { ...server, aroundToday: server };
  const { read, notes } = keepOurs(storage, userId, cached, server);
  return { ...overlayRange(cached, read), ...notes, aroundToday: read };
}

/** The athlete's read keeps answers still waiting to be sent. */
export function reconcileMySessions(
  storage: StoragePort,
  userId: string,
  server: MyCoachSessions,
): MyCoachSessions {
  const live = liveEntries(storage, MY_SESSION_ANSWER_ENTITY, userId);
  if (live.length === 0) return server;
  const answers = new Map<string, MyCoachSession["status"]>();
  for (const e of live) {
    const status = parseObject(e.payload)?.status;
    if (status === "accepted" || status === "declined") {
      answers.set(sessionOf(e)!, status);
    }
  }
  return {
    ...server,
    sessions: server.sessions.map((s) =>
      answers.has(s.id) && s.status !== "cancelled" && !s.cancelledAt
        ? { ...s, status: answers.get(s.id)! }
        : s,
    ),
  };
}
