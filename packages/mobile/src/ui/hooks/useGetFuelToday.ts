import { useCallback, useEffect, useRef, useState } from "react";
import { getApiBaseUrl } from "@/adapters/api";
import { processSyncQueue } from "@/application/commands/sync.command";
import { withQueuedEntryDeletes } from "@/application/commands/nutrition.command";
import { withQueuedWater } from "@/application/commands/waterLog.command";
import type { FuelToday } from "@/domain/models/nutrition";
import type { StoragePort } from "@/domain/ports/storage.port";
import type { ApiError } from "@/shared/errors";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";

/** Day aggregate is considered stale after 5 minutes (FRONTEND_BRIEF). */
export const FUEL_TODAY_STALE_AFTER_MS = 5 * 60 * 1000;

/** Queue entity types whose writes change the day aggregate. */
const FUEL_WRITE_TYPES = new Set([
  "nutrition_entry",
  "nutrition_target",
  "water_log",
  "meal_plan_log",
]);

/** The unsent day-changing writes, as a comparable key (+ any in flight). */
function fuelWrites(storage: StoragePort): { key: string; inFlight: boolean } {
  const rows = storage
    .getUncompletedMutations()
    .filter((m) => FUEL_WRITE_TYPES.has(m.entityType));
  return {
    key: rows
      .map((m) => `${m.id}:${m.status}`)
      .sort()
      .join(","),
    inFlight: rows.some((m) => m.status === "in_flight"),
  };
}

export type FuelTodayState = {
  data: FuelToday | null;
  isStale: boolean;
  isRefreshing: boolean;
  error: ApiError | null;
  /** Network refresh: drain the queue, fetch server-truth, reconcile cache.
   *  `{ silent: true }` skips the `isRefreshing` toggle (background/focus). */
  refresh: (opts?: { silent?: boolean }) => Promise<void>;
  /**
   * Synchronous re-read of the local cache into state — no network. The Fuel
   * container calls this immediately after an optimistic mutation so the ring /
   * log reflect the recomputed aggregate even offline (where `refresh`'s fetch
   * can't land). `refresh` still runs after for server reconciliation online.
   */
  reload: () => void;
};

/**
 * Cache-first read of the Fuel-screen day aggregate (`GET /nutrition/today`).
 *
 * Bespoke (not `useCachedResource`) because the cache key includes `date`:
 * day-navigation happens WITHIN one mounted screen, so a generic hook keyed
 * only on `userId` would not re-read when the user pages to another day. This
 * keys the synchronous cache read + the background refresh on `(userId, date)`,
 * drains the sync queue before fetching (so optimistic writes land first), and
 * guards a user/date flip mid-flight so a stale payload can't pollute the cache.
 *
 * `enabled` (default `true`) gates the mount auto-refresh — the always-mounted
 * WaterLogSheet passes its own `visible` flag (via `useGetWaterToday`) so the
 * request waits for a real open (launch fan-out reduction). `refresh()` still
 * works regardless.
 */
export function useGetFuelToday(date: string, enabled = true): FuelTodayState {
  const { api, auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const readCache = useCallback((): {
    value: FuelToday | null;
    stale: boolean;
  } => {
    if (!userId) return { value: null, stale: true };
    const value = storage.getCachedFuelToday(userId, date);
    const age = storage.getFuelTodayAge(userId, date);
    const stale =
      age === null || Date.now() - Date.parse(age) > FUEL_TODAY_STALE_AFTER_MS;
    return { value, stale };
  }, [storage, userId, date]);

  const [data, setData] = useState<FuelToday | null>(() => readCache().value);
  const [isStale, setIsStale] = useState<boolean>(() => readCache().stale);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  // Re-sync local state on a (userId, date) change.
  const keyRef = useRef(`${userId}:${date}`);
  useEffect(() => {
    const key = `${userId}:${date}`;
    if (keyRef.current === key) return;
    keyRef.current = key;
    const c = readCache();
    setData(c.value);
    setIsStale(c.stale);
  }, [userId, date, readCache]);

  const latestKeyRef = useRef(`${userId}:${date}`);
  useEffect(() => {
    latestKeyRef.current = `${userId}:${date}`;
  }, [userId, date]);

  const inFlightRef = useRef(false);
  // A refresh asked for while one runs used to be dropped. The one that was
  // running could have read the day before a just-sent DELETE landed, so the
  // removed food came back on the log and stayed there — and removing it again
  // queued a second DELETE that 404'd `entry_not_found` for good on
  // "Sync issues". Now the request is remembered and runs once this one ends.
  const rerunRef = useRef(false);
  const refreshRef = useRef<
    (opts?: { silent?: boolean; settling?: boolean }) => Promise<void>
  >(async () => {});
  const refresh = useCallback(
    async (opts?: { silent?: boolean; settling?: boolean }) => {
      if (!userId) return;
      if (inFlightRef.current) {
        rerunRef.current = true;
        return;
      }
      const key = `${userId}:${date}`;
      inFlightRef.current = true;
      const showSpinner = !opts?.silent;
      if (showSpinner) setIsRefreshing(true);
      setError(null);
      try {
        try {
          await processSyncQueue(storage, auth, getApiBaseUrl());
        } catch (err) {
          console.error("[useGetFuelToday] queue flush failed:", err);
        }
        if (latestKeyRef.current !== key) return;
        const writesBefore = fuelWrites(storage);
        const result = await api.getFuelToday(date);
        if (!result.ok) {
          if (latestKeyRef.current === key) setError(result.error);
          return;
        }
        if (latestKeyRef.current !== key) return;
        // A day write that was in flight, or landed, while the GET ran may or
        // may not be in its answer: keep the optimistic day and read again
        // (once — a write stuck in flight must not loop the GET).
        const writesAfter = fuelWrites(storage);
        if (writesBefore.inFlight || writesAfter.key !== writesBefore.key) {
          if (!opts?.settling) rerunRef.current = true;
          return;
        }
        const day = withQueuedWater(
          storage,
          withQueuedEntryDeletes(storage, result.value),
        );
        storage.cacheFuelToday(userId, date, day);
        // Mirror the target into its own cache so the Targets editor reads it
        // offline even if the user never opened that screen online.
        if (day.targets) {
          storage.cacheNutritionTarget(userId, day.targets);
        }
        setData(day);
        setIsStale(false);
      } finally {
        if (showSpinner) setIsRefreshing(false);
        inFlightRef.current = false;
        if (rerunRef.current) {
          rerunRef.current = false;
          void refreshRef.current({ silent: true, settling: true });
        }
      }
    },
    [api, auth, storage, userId, date],
  );
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  const autoRefreshedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!userId) {
      autoRefreshedRef.current = null;
      return;
    }
    // Gated BEFORE the one-shot latch is armed, so a disabled (not-yet-open)
    // caller never marks it — a later `enabled` flip to `true` still finds
    // the latch unset and fires the auto-refresh exactly once.
    //
    // A `true → false` flip (sheet closed, NOT unmounted — the component
    // stays mounted) re-runs this effect because `enabled` is a dependency,
    // so this branch also un-arms the latch on the way out. Without it, a
    // failed fetch (e.g. the 503s launch fan-out produces) leaves
    // `autoRefreshedRef` set forever: closing and reopening the sheet would
    // find it already armed and never retry, silently stranding the caller
    // on whatever fallback it renders for a null `data`. Unlike
    // `useCachedResource`, this hook has no separate `cancelled`/in-flight
    // state to unwind here — `refresh()` above owns its own `inFlightRef` /
    // `isRefreshing` / `error` lifecycle and always settles them itself when
    // the fetch resolves, close or not — so resetting the latch is the only
    // thing this branch needs to do.
    if (!enabled) {
      autoRefreshedRef.current = null;
      return;
    }
    const key = `${userId}:${date}`;
    if (autoRefreshedRef.current === key) return;
    if (!readCache().stale) return;
    autoRefreshedRef.current = key;
    void refresh();
  }, [userId, date, readCache, refresh, enabled]);

  const reload = useCallback(() => {
    const c = readCache();
    setData(c.value);
    setIsStale(c.stale);
  }, [readCache]);

  return { data, isStale, isRefreshing, error, refresh, reload };
}
