import type {
  CalendarSpan,
  CoachCalendarCache,
  CoachCalendarRange,
  CoachSession,
  CoachSessionPatch,
  MyCoachSession,
  MyCoachSessions,
  NewCoachSession,
  QueuedSessionWrite,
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

// ── The server's copies, with queued writes replayed ───────────────────────

/** The sessions as the server last gave them (or the phone booked them). */
function serverCopies(cached: CoachCalendarCache): CoachSession[] {
  return cached.sessions.map((s) => cached.originals?.[s.id] ?? s);
}

const scopeOf = (endpoint: string): SessionScope =>
  endpoint.endsWith("scope=series") ? "series" : "this";

/**
 * One queued write over `sessions`. A "this and later" edit that has been
 * sent may be on the server already: it reaches only the occurrences still at
 * the revisions noted when it was queued (`seriesBases`), so a copy that
 * already has it isn't moved twice.
 */
function replay(
  sessions: CoachSession[],
  entry: SyncQueueEntry,
  write: QueuedSessionWrite,
  bases: Record<string, number> | undefined,
): CoachSession[] {
  const { sessionId, scope, at, workoutName } = write;
  if (write.cancel) return applyCancel(sessions, sessionId, scope, at);
  const { expectedRevision: _sent, ...fields } =
    parseObject(entry.payload) ?? {};
  const patched = applyPatch(sessions, sessionId, fields, scope, {
    workoutName,
    nowIso: at,
  });
  if (!bases || entry.dispatchCount === 0) return patched;
  return patched.map((s, i) => {
    const before = sessions[i]!;
    return s.id === sessionId || bases[s.id] === before.revision ? s : before;
  });
}

/**
 * The cached row for these server copies: every queued write replayed in the
 * order it will be sent, and the server's copy kept of each session one
 * changes. So a refused write is undone by leaving it out, and the others
 * stand.
 */
function withQueued(
  cached: CoachCalendarCache,
  copies: CoachSession[],
  live: readonly SyncQueueEntry[],
): CoachCalendarCache {
  let shown = copies;
  for (const e of live) {
    const write = cached.queued?.[String(e.id)];
    if (write)
      shown = replay(shown, e, write, cached.seriesBases?.[String(e.id)]);
  }
  const originals = Object.fromEntries(
    copies.flatMap((s, i) => (shown[i] === s ? [] : [[s.id, s]])),
  );
  const { originals: _old, queued, ...rest } = cached;
  return {
    ...rest,
    sessions: mergeSessions(shown, []),
    ...(Object.keys(originals).length ? { originals } : {}),
    ...(queued && Object.keys(queued).length ? { queued } : {}),
  };
}

/** `cached` without its notes of these queue rows. */
function forgetRows(
  cached: CoachCalendarCache,
  rows: readonly number[],
): CoachCalendarCache {
  const without = <T>(notes: Record<string, T> | undefined) =>
    notes &&
    Object.fromEntries(
      Object.entries(notes).filter(([row]) => !rows.includes(Number(row))),
    );
  const { queued, seriesBases, ...rest } = cached;
  return {
    ...rest,
    ...(queued ? { queued: without(queued) } : {}),
    ...(seriesBases ? { seriesBases: without(seriesBases) } : {}),
  };
}

/** The server took this write: its change is in the server's copies now. */
function foldIn(
  storage: StoragePort,
  userId: string,
  copies: CoachSession[],
  entry: SyncQueueEntry,
  write: QueuedSessionWrite,
): CoachSession[] {
  const target = copies.find((s) => s.id === write.sessionId);
  if (!target) return copies;
  const ids = scopeIds(copies, target, write.scope);
  const next = replay(copies, entry, write, undefined);
  if (write.cancel) {
    noteCancelled(storage, userId, target, write.scope, write.at);
  }
  noteAnswered(
    storage,
    userId,
    next.filter((s) => ids.has(s.id)),
  );
  return next;
}

/**
 * The cached row and its server copies, without the notes of writes that have
 * left the queue. A write the server took is folded in as it is answered
 * (`applyCoachSessionSyncSuccess`), so a missing row was discarded: the
 * server's copies stand. A completed one still noted is one whose answer the
 * phone failed to save.
 */
function openCache(
  storage: StoragePort,
  userId: string,
): { cached: CoachCalendarCache; copies: CoachSession[] } | null {
  const cached = storage.getCachedCoachCalendar(userId);
  if (!cached) return null;
  let copies = serverCopies(cached);
  const gone: number[] = [];
  for (const [row, write] of Object.entries(cached.queued ?? {})) {
    const entry = storage.getMutationById(Number(row));
    if (entry && entry.status !== "completed") continue;
    gone.push(Number(row));
    if (entry) copies = foldIn(storage, userId, copies, entry, write);
  }
  return { cached: gone.length ? forgetRows(cached, gone) : cached, copies };
}

/**
 * The cached calendar for the screens. A write the coach discarded on the
 * sync screen is undone here at once, before anything rewrites the row.
 */
export function readCoachCalendar(
  storage: StoragePort,
  userId: string,
): CoachCalendarCache | null {
  const stored = storage.getCachedCoachCalendar(userId);
  const discarded = Object.keys(stored?.queued ?? {}).some(
    (row) => !storage.getMutationById(Number(row)),
  );
  const open = discarded ? openCache(storage, userId) : null;
  if (!open) return stored;
  const live = liveEntries(storage, COACH_SESSION_ENTITY, userId);
  return withQueued(open.cached, open.copies, live);
}

/** Changes the server's copies, then replays what is queued over them. */
function writeSessions(
  deps: Pick<CoachCalendarDeps, "storage" | "userId">,
  change: (copies: CoachSession[]) => CoachSession[],
  opts: {
    notes?: (cached: CoachCalendarCache) => CoachCalendarCache;
    /** A row that has just been answered, still marked in flight. */
    settled?: number;
  } = {},
): void {
  const { storage, userId } = deps;
  const open = openCache(storage, userId);
  if (!open) return;
  const live = liveEntries(storage, COACH_SESSION_ENTITY, userId).filter(
    (e) => e.id !== opts.settled,
  );
  const cached = opts.notes?.(open.cached) ?? open.cached;
  storage.cacheCoachCalendar(
    userId,
    withQueued(cached, change(open.copies), live),
  );
}

// ── Writes answered while a read is on its way ─────────────────────────────

/**
 * The writes the server has answered since the app opened, in order. A read
 * notes the count when it is sent (`calendarReadMark`), so one that lands
 * later knows which sessions changed behind it. Kept in memory: no read
 * outlives the app.
 */
let answers = 0;
const answered = new WeakMap<
  StoragePort,
  Map<string, { order: number; revision: number }>
>();

export const calendarReadMark = (): number => answers;

function noteAnswered(
  storage: StoragePort,
  userId: string,
  sessions: readonly CoachSession[],
): void {
  const seen = answered.get(storage) ?? new Map();
  answered.set(storage, seen);
  answers += 1;
  for (const s of sessions) {
    seen.set(`${userId}:${s.id}`, { order: answers, revision: s.revision });
  }
}

/** Series the server cancelled from a date on, with when it answered. */
const cancelledSeries = new WeakMap<
  StoragePort,
  { key: string; from: string; at: string; order: number }[]
>();

/**
 * A "this and later" cancel reaches occurrences the phone doesn't hold, and
 * its answer doesn't list them: a read already on its way may bring them.
 */
function noteCancelled(
  storage: StoragePort,
  userId: string,
  target: CoachSession,
  scope: SessionScope,
  at: string,
): void {
  if (scope !== "series" || !target.seriesId) return;
  const seen = cancelledSeries.get(storage) ?? [];
  cancelledSeries.set(storage, seen);
  answers += 1;
  const key = `${userId}:${target.seriesId}`;
  seen.push({ key, from: target.startsAt, at, order: answers });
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
  const sessions = storage.getCachedCoachCalendar(userId)?.sessions ?? [];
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
  noteAnswered(deps.storage, deps.userId, series);
  writeSessions(deps, (copies) => mergeSessions(copies, series));
}

/** A cancel the server accepted online. */
export function rememberCancelled(
  deps: CoachCalendarDeps,
  session: CoachSession,
  scope: SessionScope,
): void {
  noteCancelled(deps.storage, deps.userId, session, scope, nowIso(deps));
  writeSessions(deps, (copies) => {
    const ids = scopeIds(copies, session, scope);
    noteAnswered(
      deps.storage,
      deps.userId,
      copies.filter((s) => ids.has(s.id)),
    );
    return applyCancel(copies, session.id, scope, nowIso(deps));
  });
}

/** A 409 answered online: the server's copy replaces the phone's. */
export function rememberServerCopy(
  deps: CoachCalendarDeps,
  current: CoachSession,
): void {
  noteAnswered(deps.storage, deps.userId, [current]);
  writeSessions(deps, (copies) => mergeSessions(copies, [current]));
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
  const before = storage.getCachedCoachCalendar(userId)?.sessions ?? [];
  const bases = scope === "series" ? laterRevisions(before, session) : null;
  const at = nowIso(deps);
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
    const row = String(waiting.id);
    const note = storage.getCachedCoachCalendar(userId)?.queued?.[row];
    if (!note) {
      // Queued by a version that kept no notes: show it as that one did.
      writeSessions(deps, (copies) =>
        applyPatch(copies, session.id, patch, scope, {
          workoutName,
          nowIso: at,
        }),
      );
      return;
    }
    const name = patch.workoutId === undefined ? note.workoutName : workoutName;
    writeSessions(deps, (copies) => copies, {
      notes: (cached) => ({
        ...cached,
        queued: { ...cached.queued, [row]: { ...note, at, workoutName: name } },
      }),
    });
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
  noteQueued(deps, row.id, before, bases, {
    sessionId: session.id,
    scope,
    cancel: false,
    at,
    workoutName,
  });
}

/** Notes a write just queued, and shows it, if the phone has its session. */
function noteQueued(
  deps: CoachCalendarDeps,
  row: number,
  held: readonly CoachSession[],
  bases: Record<string, number> | null,
  write: QueuedSessionWrite,
): void {
  const known = held.some((s) => s.id === write.sessionId);
  writeSessions(deps, (copies) => copies, {
    notes: (cached) => ({
      ...cached,
      ...(known ? { queued: { ...cached.queued, [String(row)]: write } } : {}),
      ...(bases
        ? { seriesBases: { ...cached.seriesBases, [String(row)]: bases } }
        : {}),
    }),
  });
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
  if (stale.length > 0) {
    writeSessions(deps, (copies) => copies, {
      notes: (row) => forgetRows(row, stale),
    });
    storage.discardEntries(stale);
  }
  storage.enqueueMutation({
    entityType: COACH_SESSION_ENTITY,
    entityId: `${userId}:${session.id}`,
    operation: "delete",
    payload: {},
    endpoint: sessionEndpoint(session.id, scope),
    method: "DELETE",
  });
  const row = storage
    .getQueuedEntriesForEntity(COACH_SESSION_ENTITY, `${userId}:${session.id}`)
    .at(-1);
  if (row) {
    noteQueued(deps, row.id, cached?.sessions ?? [], null, {
      sessionId: session.id,
      scope,
      cancel: true,
      at: nowIso(deps),
      workoutName: null,
    });
  }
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
 * based on the revision just used move to the new one. A cancel, or an
 * answer that couldn't be read, brings no copies: the write itself is folded
 * into the phone's. Either way its note goes now, before the queue row does.
 * Non-fatal by contract: the request already succeeded.
 */
export function applyCoachSessionSyncSuccess(
  storage: StoragePort,
  entry: SyncQueueEntry,
  data: unknown,
): void {
  if (entry.entityType !== COACH_SESSION_ENTITY) return;
  const userId = userOf(entry);
  const id = sessionOf(entry);
  const body = data as { data?: CoachSession; series?: CoachSession[] } | null;
  const series = body?.series ?? (body?.data ? [body.data] : []);
  if (!userId || !id) return;
  const deps = { storage, userId };
  const settled = {
    settled: entry.id,
    notes: (cached: CoachCalendarCache) => forgetRows(cached, [entry.id]),
  };
  if (entry.method === "DELETE" || series.length === 0) {
    const noted =
      storage.getCachedCoachCalendar(userId)?.queued?.[String(entry.id)];
    // An older version's cancel has no note; its row says what it was.
    const write: QueuedSessionWrite | undefined =
      noted ??
      (entry.method === "DELETE"
        ? {
            sessionId: id,
            scope: scopeOf(entry.endpoint),
            cancel: true,
            at: new Date().toISOString(),
            workoutName: null,
          }
        : undefined);
    if (!write) return;
    writeSessions(
      deps,
      (copies) => foldIn(storage, userId, copies, entry, write),
      settled,
    );
    return;
  }
  noteAnswered(storage, userId, series);

  if (entry.method === "POST") {
    writeSessions(
      deps,
      (copies) =>
        mergeSessions(
          copies.filter((s) => localBase(s.id) !== id),
          series,
        ),
      settled,
    );
    return;
  }

  const live = liveEntries(storage, COACH_SESSION_ENTITY, userId).filter(
    (e) => e.id !== entry.id,
  );
  const from = sentRevision(entry);
  const noted = storage.getCachedCoachCalendar(userId)?.queued ?? {};
  // Sessions an edit queued by an older version still covers: the phone has
  // only its own copy of them, so just their revision moves.
  const unnoted = new Set<string>();
  for (const server of series) {
    for (const e of live) {
      if (sessionOf(e) !== server.id) continue;
      if (!noted[String(e.id)]) unnoted.add(server.id);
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
  writeSessions(
    deps,
    (copies) =>
      mergeSessions(
        copies,
        series.map((server) => {
          const mine = copies.find((s) => s.id === server.id);
          return mine && unnoted.has(server.id)
            ? { ...mine, revision: server.revision }
            : server;
        }),
      ),
    {
      settled: entry.id,
      notes: (row) => {
        const cached = forgetRows(row, [entry.id]);
        if (!cached.seriesBases) return cached;
        // Later series edits' notes move on by the same rule as their
        // revisions.
        const seriesBases = Object.fromEntries(
          Object.entries(cached.seriesBases).map(([key, bases]) => {
            const moved = { ...bases };
            for (const server of series) {
              const was = bases[server.id];
              const ours =
                server.id === id ? was === from : was === server.revision - 1;
              if (was !== undefined && ours) {
                moved[server.id] = server.revision;
              }
            }
            return [key, moved];
          }),
        );
        return { ...cached, seriesBases };
      },
    },
  );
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
    // Gone: a cancel has got its way, and an edit is undone.
    if (entry.method === "DELETE") {
      applyCoachSessionSyncSuccess(storage, entry, null);
    } else {
      writeSessions({ storage, userId }, (copies) => copies, {
        settled: entry.id,
        notes: (cached) => forgetRows(cached, [entry.id]),
      });
    }
    storage.discardEntries([entry.id]);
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
  const stale = storage
    .getQueuedEntriesForEntity(COACH_SESSION_ENTITY, `${userId}:${id}`)
    .filter(
      (e) =>
        e.id !== entry.id && e.status !== "in_flight" && e.method === "PATCH",
    )
    .map((e) => e.id);
  const dropped = [entry.id, ...stale];
  noteAnswered(storage, userId, [current]);
  // Every session these writes changed goes back; other queued writes stand.
  writeSessions(
    { storage, userId },
    (copies) => mergeSessions(copies, [current]),
    {
      settled: entry.id,
      notes: (cached) => ({ ...forgetRows(cached, dropped), conflict: true }),
    },
  );
  storage.discardEntries(dropped);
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
  const write = cached.queued?.[String(entry.id)];
  const copies = serverCopies(cached);
  // With this edit alone, not later ones still queued.
  const edited = write ? replay(copies, entry, write, bases) : cached.sessions;
  return edited
    .filter((s) => bases[s.id] === s.revision && !s.cancelledAt)
    .map((s) => ({ ...s, revision: s.revision + 1 }));
}

// ── Reads keep queued intent ───────────────────────────────────────────────

const within = (span: CalendarSpan, iso: string) =>
  Date.parse(span.from) <= Date.parse(iso) &&
  Date.parse(iso) < Date.parse(span.to);

/**
 * A read of some dates, laid into the cached row. Within those dates it has
 * the last word, except on:
 *   - sessions booked offline that the server hasn't seen;
 *   - sessions a write was answered for after the read was sent (`mark`),
 *     unless the read has a newer revision.
 * Queued writes are then replayed over the server's copies, so a read never
 * undoes one, wherever it moved the session. What neither span covers any
 * more goes, unless a queued write needs it.
 */
function layIn(
  storage: StoragePort,
  userId: string,
  server: CoachCalendarRange,
  spans: { browsed: CalendarSpan; today?: CalendarSpan },
  mark: number,
): CoachCalendarCache {
  const { cached, copies } = openCache(storage, userId)!;
  const live = liveEntries(storage, COACH_SESSION_ENTITY, userId);
  const notes = cached.queued ?? {};
  const theirs = new Map(server.sessions.map((s) => [s.id, s]));
  const covered = (iso: string) =>
    within(spans.browsed, iso) ||
    (spans.today !== undefined && within(spans.today, iso));
  const behind = (id: string) => {
    const a = answered.get(storage)?.get(`${userId}:${id}`);
    return a && a.order > mark ? a : null;
  };

  const queued = queuedSessionIds(live, cached.sessions);
  // Changed by an older version's queued write: the phone has only its copy.
  const unnoted = queuedSessionIds(
    live.filter((e) => e.method !== "POST" && !notes[String(e.id)]),
    cached.sessions,
  );
  const mineOnly = (s: CoachSession) =>
    isLocalSessionId(s.id) ? queued.has(localBase(s.id)) : unnoted.has(s.id);

  const held = new Set(copies.map((s) => s.id));
  const fresh: CoachSession[] = [];
  const next = copies.flatMap((mine) => {
    const read = theirs.get(mine.id);
    if (mineOnly(mine)) return [mine];
    const late = behind(mine.id);
    if (late && !(read && read.revision > late.revision)) return [mine];
    if (read) {
      fresh.push(read);
      return [read];
    }
    if (queued.has(mine.id) || cached.originals?.[mine.id]) return [mine];
    const stays = !within(server, mine.startsAt) && covered(mine.startsAt);
    return stays ? [mine] : [];
  });
  for (const read of server.sessions) {
    if (held.has(read.id)) continue;
    const late = behind(read.id);
    // Moved or cancelled out of the row since: this copy is the old one.
    if (late && read.revision <= late.revision) continue;
    const cancel = cancelledSeries
      .get(storage)
      ?.find(
        (c) =>
          c.order > mark &&
          c.key === `${userId}:${read.seriesId}` &&
          c.from <= read.startsAt,
      );
    const copy =
      cancel && !read.cancelledAt ? { ...read, cancelledAt: cancel.at } : read;
    fresh.push(copy);
    next.push(copy);
  }

  // A series edit not sent yet can't be on the server, so the occurrences
  // this read brings in are noted at the revisions it read.
  const seriesBases = { ...cached.seriesBases };
  for (const e of live) {
    if (e.method !== "PATCH" || e.dispatchCount > 0) continue;
    if (scopeOf(e.endpoint) !== "series") continue;
    const target = next.find((s) => s.id === sessionOf(e));
    if (!target) continue;
    const key = String(e.id);
    seriesBases[key] = {
      ...seriesBases[key],
      ...laterRevisions(fresh, target),
    };
  }

  const requests = new Set(server.formsDue.map((f) => f.requestId));
  const formsDue = [
    ...cached.formsDue.filter(
      (f) =>
        !requests.has(f.requestId) &&
        !within(server, f.dueAt) &&
        covered(f.dueAt),
    ),
    ...server.formsDue,
  ].sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  return withQueued(
    {
      from: spans.browsed.from,
      to: spans.browsed.to,
      asOf: server.asOf,
      sessions: [],
      formsDue,
      ...(spans.today
        ? { today: { from: spans.today.from, to: spans.today.to } }
        : {}),
      ...(cached.conflict ? { conflict: true } : {}),
      ...(cached.seriesBases || Object.keys(seriesBases).length
        ? { seriesBases }
        : {}),
      queued: cached.queued,
    },
    next,
    live,
  );
}

/**
 * The calendar read the weeks it shows. The weeks around today stay; the
 * first time the calendar leaves them, the weeks it showed become them.
 * `mark` is `calendarReadMark()` from when the read was sent.
 */
export function reconcileCoachCalendar(
  storage: StoragePort,
  userId: string,
  server: CoachCalendarRange,
  mark = calendarReadMark(),
): CoachCalendarCache {
  const cached = storage.getCachedCoachCalendar(userId);
  if (!cached) return { ...server };
  // Weeks that have passed are no longer the ones around today.
  const today = [cached.today, cached].find(
    (span) => span && within(span, server.asOf),
  );
  return layIn(storage, userId, server, { browsed: server, today }, mark);
}

/** Coach Today read the weeks around today. The browsed weeks stay. */
export function reconcileAroundToday(
  storage: StoragePort,
  userId: string,
  server: CoachCalendarRange,
  mark = calendarReadMark(),
): CoachCalendarCache {
  const cached = storage.getCachedCoachCalendar(userId);
  if (!cached) {
    return { ...server, today: { from: server.from, to: server.to } };
  }
  return layIn(
    storage,
    userId,
    server,
    { browsed: cached, today: server },
    mark,
  );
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
