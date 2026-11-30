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

function writeSessions(
  deps: CoachCalendarDeps,
  change: (sessions: CoachSession[]) => CoachSession[],
): void {
  const { storage, userId } = deps;
  const cached = storage.getCachedCoachCalendar(userId);
  if (!cached) return;
  storage.cacheCoachCalendar(userId, {
    ...cached,
    sessions: change(cached.sessions),
  });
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
 */
export function queueEditSessionCommand(
  deps: CoachCalendarDeps,
  session: CoachSession,
  patch: CoachSessionPatch,
  scope: SessionScope,
  workoutName: string | null,
): void {
  const { storage, userId } = deps;
  writeSessions(deps, (sessions) =>
    applyPatch(sessions, session.id, patch, scope, {
      workoutName,
      nowIso: nowIso(deps),
    }),
  );
  const endpoint = sessionEndpoint(session.id, scope);
  const { expectedRevision: _ignored, ...fields } = patch;
  const waiting = storage
    .getQueuedEntriesForEntity(COACH_SESSION_ENTITY, `${userId}:${session.id}`)
    .find(
      (e) => e.method === "PATCH" && e.endpoint === endpoint && isFoldable(e),
    );
  if (waiting) {
    const body = parseObject(waiting.payload) ?? {};
    storage.updateMutationPayload(waiting.id, { ...body, ...fields });
    return;
  }
  storage.enqueueMutation({
    entityType: COACH_SESSION_ENTITY,
    entityId: `${userId}:${session.id}`,
    operation: "update",
    payload: { ...fields, expectedRevision: session.revision },
    endpoint,
    method: "PATCH",
  });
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
    ? scopeIds(cached.sessions, session, scope)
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
    return true;
  }
  if (status !== 409) return false;
  const body = parseObject(bodyText);
  const current = body?.current as CoachSession | undefined;
  if (!current || typeof current.id !== "string") return false;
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
      ...cached,
      sessions: mergeSessions(cached.sessions, [current]),
      conflict: true,
    });
  }
  return true;
}

// ── Reads keep queued intent ───────────────────────────────────────────────

/**
 * A calendar read keeps the phone's copy of every session with a write still
 * queued (it's newer), and sessions booked offline that the server hasn't
 * seen, when they fall in the range read.
 */
export function reconcileCoachCalendar(
  storage: StoragePort,
  userId: string,
  server: CoachCalendarRange,
): CoachCalendarCache {
  const cached = storage.getCachedCoachCalendar(userId);
  const live = liveEntries(storage, COACH_SESSION_ENTITY, userId);
  const conflict = cached?.conflict ? { conflict: true } : {};
  if (!cached || live.length === 0) return { ...server, ...conflict };
  const pending = new Set(live.map(sessionOf));
  const touched = (s: CoachSession) =>
    pending.has(s.id) ||
    (isLocalSessionId(s.id) && pending.has(localBase(s.id)));
  const mine = cached.sessions.filter(touched);
  const mineIds = new Set(mine.map((s) => s.id));
  const inRange = mine.filter(
    (s) => s.startsAt >= server.from && s.startsAt < server.to,
  );
  // A queued session the phone doesn't hold keeps the server's copy.
  const sessions = mergeSessions(
    server.sessions.filter((s) => !mineIds.has(s.id)),
    inRange,
  );
  return { ...server, sessions, ...conflict };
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
