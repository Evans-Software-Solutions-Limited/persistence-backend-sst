import { t } from "@persistence/i18n";
import { useCallback, useEffect, useRef } from "react";
import { getApiBaseUrl } from "@/adapters/api";
import {
  COACH_CALENDAR_TABLES,
  MY_COACH_SESSIONS_TABLES,
  SYNC_QUEUE_TABLES,
} from "@/adapters/storage/tables";
import {
  COACH_SESSION_ENTITY,
  MY_SESSION_ANSWER_ENTITY,
  calendarReadMark,
  hasQueuedWrites,
  liveEntries,
  queueAnswerCommand,
  queueCancelSessionCommand,
  queueCreateSessionCommand,
  queueEditSessionCommand,
  readCoachCalendar,
  reconcileAroundToday,
  reconcileCoachCalendar,
  reconcileMySessions,
  rememberCancelled,
  rememberServerCopy,
  rememberSessions,
  type CancelOutcome,
} from "@/application/commands/coachCalendar.command";
import { processSyncQueue } from "@/application/commands/sync.command";
import type {
  CoachCalendarCache,
  CoachSession,
  CoachSessionPatch,
  MyCoachSessions,
  NewCoachSession,
  SessionAnswer,
  SessionScope,
} from "@/domain/models/coachCalendar";
import type { CoachSessionWriteError } from "@/domain/ports/api.port";
import {
  calendarWindow,
  dayKey,
  weekStart,
} from "@/domain/services/coachCalendar.service";
import type { ApiError } from "@/shared/errors";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

/**
 * PER-144 part 2 (APP-I2 on iPhone): cache-first reads of the coach's
 * calendar and the athlete's upcoming sessions, and the writes behind them.
 * Screens render the SQLite cache at once (offline too) and refresh in the
 * background; a read never drops a write still queued.
 */

/**
 * The coach's calendar for the visible week ± 2 weeks. The range follows
 * `week` at call time, so the caller refreshes after moving to a week the
 * cache doesn't hold.
 */
export function useCoachCalendar(
  week: Date,
): CachedResourceState<CoachCalendarCache> {
  return useCalendarRead(week, reconcileCoachCalendar);
}

/**
 * The weeks around `day` for Coach Today, a span of its own beside the weeks
 * the calendar shows (`CoachCalendarCache.today`): whichever screen's read
 * lands last, neither takes away what the other needs.
 */
export function useCoachCalendarToday(
  day: Date,
): CachedResourceState<CoachCalendarCache> {
  const calendar = useCalendarRead(weekStart(day), reconcileAroundToday);
  // Left open past midnight: the weeks around today follow the day.
  const { refresh } = calendar;
  const key = dayKey(day);
  const read = useRef(key);
  useEffect(() => {
    if (read.current === key) return;
    read.current = key;
    void refresh({ silent: true, waitForInFlight: true }).catch(() => {});
  }, [key, refresh]);
  return calendar;
}

function useCalendarRead(
  week: Date,
  reconcile: typeof reconcileCoachCalendar,
): CachedResourceState<CoachCalendarCache> {
  const range = useRef(calendarWindow(week));
  range.current = calendarWindow(week);
  // The writes answered before this read was sent; one read runs at a time.
  const mark = useRef(0);
  const calendar = useCachedResource<CoachCalendarCache>({
    read: (s, uid) => ({ value: readCoachCalendar(s, uid), isStale: true }),
    fetcher: (api) => {
      mark.current = calendarReadMark();
      return api.getCoachCalendar(
        range.current.from.toISOString(),
        range.current.to.toISOString(),
      );
    },
    reconcile: (s, uid, v) => reconcile(s, uid, v, mark.current),
    pendingWrites: (s, uid) => liveEntries(s, COACH_SESSION_ENTITY, uid),
    write: (s, uid, v) => s.cacheCoachCalendar(uid, v),
    tables: COACH_CALENDAR_TABLES,
  });
  // Discarding a write on the sync screen undoes it here. Kept out of `tables`,
  // where a change with no calendar on the phone fetches one: every feature's
  // queued writes land in this table, so it only ever re-reads the phone.
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const { reload } = calendar;
  useEffect(() => {
    if (!userId) return;
    return storage.subscribe(SYNC_QUEUE_TABLES, () => {
      if (storage.getCachedCoachCalendar(userId)) reload();
    });
  }, [storage, userId, reload]);
  return calendar;
}

/** The athlete's upcoming sessions (Coach tab and Home). */
export function useMyCoachSessions(
  opts: { enabled?: boolean } = {},
): CachedResourceState<MyCoachSessions> {
  return useCachedResource<MyCoachSessions>({
    read: (s, uid) => ({
      value: s.getCachedMyCoachSessions(uid),
      isStale: true,
    }),
    fetcher: (api) => api.getMyCoachSessions(),
    reconcile: reconcileMySessions,
    preserveConcurrentCacheWrites: true,
    pendingWrites: (s, uid) => liveEntries(s, MY_SESSION_ANSWER_ENTITY, uid),
    write: (s, uid, v) => s.cacheMyCoachSessions(uid, v),
    tables: MY_COACH_SESSIONS_TABLES,
    enabled: opts.enabled,
  });
}

/** A request that never got an answer: the write may go in the queue. */
export const isTransport = (e: ApiError) =>
  e.code === "network" || e.code === "timeout";

export type SessionWriteResult =
  | { ok: true; queued: boolean; sessions: CoachSession[] }
  | { ok: false; error: CoachSessionWriteError };

const SIGNED_OUT: CoachSessionWriteError = {
  kind: "api",
  code: "unauthorized",
  message: t("coach:words.signedOut"),
};

/**
 * The coach's session writes. Online they go straight to the API, so a 422
 * or 404 lands on the sheet's fields and a 409 shows at once; with no
 * connection (or no answer) they're queued and the calendar shows them
 * straight away.
 */
export function useCoachSessionActions(
  opts: { online: boolean; onLocalWrite?: () => void } = { online: true },
) {
  const { api, auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const onLocalWrite = useRef(opts.onLocalWrite);
  onLocalWrite.current = opts.onLocalWrite;
  const online = opts.online;

  const drain = useCallback(async () => {
    onLocalWrite.current?.();
    try {
      await processSyncQueue(storage, auth, getApiBaseUrl());
    } catch (err) {
      console.error("[useCoachSessionActions] queue flush failed:", err);
    }
  }, [auth, storage]);

  const create = useCallback(
    async (
      input: NewCoachSession,
      extra: {
        idempotencyKey: string;
        names: Record<string, string>;
        workoutName: string | null;
      },
    ): Promise<SessionWriteResult> => {
      if (!userId) return { ok: false, error: SIGNED_OUT };
      const deps = { storage, userId };
      if (online) {
        const result = await api.createCoachSession(
          input,
          extra.idempotencyKey,
        );
        if (result.ok) {
          rememberSessions(deps, result.value.series);
          onLocalWrite.current?.();
          return { ok: true, queued: false, sessions: result.value.series };
        }
        if (!isTransport(result.error)) {
          return { ok: false, error: result.error };
        }
      }
      const sessions = queueCreateSessionCommand(deps, input, extra);
      await drain();
      return { ok: true, queued: true, sessions };
    },
    [api, storage, userId, online, drain],
  );

  const edit = useCallback(
    async (
      target: CoachSession,
      patch: CoachSessionPatch,
      scope: SessionScope,
      workoutName: string | null,
    ): Promise<SessionWriteResult> => {
      if (!userId) return { ok: false, error: SIGNED_OUT };
      const deps = { storage, userId };
      // A write of this session still queued goes first: this edit queues
      // behind it rather than racing it with the same revision.
      const sendNow =
        online && !hasQueuedWrites(storage, userId, target, scope);
      if (sendNow) {
        const result = await api.updateCoachSession(target.id, patch, scope);
        if (result.ok) {
          rememberSessions(deps, result.value.series);
          onLocalWrite.current?.();
          return { ok: true, queued: false, sessions: result.value.series };
        }
        if (!isTransport(result.error)) {
          if (result.error.current) {
            rememberServerCopy(deps, result.error.current);
            onLocalWrite.current?.();
          }
          return { ok: false, error: result.error };
        }
      }
      // Sent but unanswered: the server may already hold it.
      queueEditSessionCommand(deps, target, patch, scope, workoutName, {
        maybeSent: sendNow,
      });
      await drain();
      return { ok: true, queued: true, sessions: [] };
    },
    [api, storage, userId, online, drain],
  );

  const cancel = useCallback(
    async (
      target: CoachSession,
      scope: SessionScope,
    ): Promise<
      | { ok: true; outcome: CancelOutcome | "sent" }
      | { ok: false; error: ApiError }
    > => {
      if (!userId) return { ok: false, error: SIGNED_OUT };
      const deps = { storage, userId };
      if (
        online &&
        !target.id.startsWith("local-") &&
        !hasQueuedWrites(storage, userId, target, scope)
      ) {
        const result = await api.cancelCoachSession(target.id, scope);
        if (result.ok) {
          rememberCancelled(deps, target, scope);
          onLocalWrite.current?.();
          return { ok: true, outcome: "sent" };
        }
        if (!isTransport(result.error))
          return { ok: false, error: result.error };
      }
      const outcome = queueCancelSessionCommand(deps, target, scope);
      if (outcome === "queued") await drain();
      else onLocalWrite.current?.();
      return { ok: true, outcome };
    },
    [api, storage, userId, online, drain],
  );

  return { create, edit, cancel };
}

/** The athlete accepts or declines: shown at once, queued, then sent. */
export function useAnswerCoachSession(
  opts: { onLocalWrite?: () => void } = {},
) {
  const { auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const onLocalWrite = useRef(opts.onLocalWrite);
  onLocalWrite.current = opts.onLocalWrite;
  return useCallback(
    async (sessionId: string, status: SessionAnswer) => {
      if (!userId) return;
      queueAnswerCommand({ storage, userId }, sessionId, status);
      onLocalWrite.current?.();
      try {
        await processSyncQueue(storage, auth, getApiBaseUrl());
      } catch (err) {
        console.error("[useAnswerCoachSession] queue flush failed:", err);
      }
    },
    [auth, storage, userId],
  );
}
