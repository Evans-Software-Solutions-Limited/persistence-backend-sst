import { useCallback, useEffect, useRef } from "react";

import { getApiBaseUrl } from "@/adapters/api";
import { EXERCISE_TABLES } from "@/adapters/storage";
import { bootstrapSettled } from "@/application/bootstrap/gate";
import {
  BOOTSTRAP_FRESH_MS,
  recallBootstrapSection,
} from "@/application/bootstrap/freshness";
import { runBootstrap } from "@/application/commands/bootstrap.command";
import { noteLanguageChange } from "@/application/languageChange";
import { useUserMode } from "@/state/user-mode";
import { processSyncQueue } from "@/application/commands/sync.command";
import {
  isExerciseCacheStale,
  isLibraryInOldLanguage,
  refreshExerciseCache,
} from "@/application/queries/exercises.query";
import type { ApiPort } from "@/domain/ports/api.port";
import type { AuthPort } from "@/domain/ports/auth.port";
import type { StoragePort } from "@/domain/ports/storage.port";
import { localDayISO } from "@/shared/utils";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useExerciseLibrary } from "./useExerciseLibrary";
import { useLanguage } from "./useT";
import { liveUserMealEdits } from "./useUserMeals";
import { livePlanEdits } from "@/application/commands/nutritionPlans.command";
import {
  mergePlansResponse,
  readPlans,
} from "@/domain/services/nutritionPlans.service";

type WarmOfflineDataDeps = {
  api: ApiPort;
  auth: AuthPort;
  storage: StoragePort;
  userId: string;
  date?: string;
  shouldStop?: () => boolean;
};

const FUEL_MUTATION_TYPES = new Set([
  "nutrition_entry",
  "nutrition_target",
  "water_log",
  "meal_plan_log",
]);

function hasUnreconciledFuelMutations(storage: StoragePort): boolean {
  return storage
    .getUncompletedMutations()
    .some((entry) => FUEL_MUTATION_TYPES.has(entry.entityType));
}

/**
 * Populate the read models needed by Fuel, You/Progress and Exercises.
 *
 * These calls are deliberately sequential. A first login used to leave every
 * cache cold until its owning tab was opened; firing all of those previously
 * screen-owned requests at once would fix the gap by recreating the launch
 * fan-out that has caused cold-start 503s before. Each failure is isolated so
 * one unavailable endpoint never prevents the remaining caches from warming.
 */
export async function warmOfflineData({
  api,
  auth,
  storage,
  userId,
  date = localDayISO(),
  shouldStop = () => false,
}: WarmOfflineDataDeps): Promise<void> {
  const run = async (work: () => Promise<void>) => {
    if (shouldStop()) return;
    try {
      await work();
    } catch {
      // Best-effort bootstrap. Screen-level refreshes remain the visible retry
      // path, and an offline→online transition retries this whole sequence.
    }
  };

  // Reconcile queued offline writes before snapshotting today's aggregate, or
  // a stale server GET can overwrite optimistic Fuel state in SQLite.
  let queueReconciled = false;
  await run(async () => {
    await processSyncQueue(storage, auth, getApiBaseUrl());
    queueReconciled = true;
  });

  await run(async () => {
    // Preserve optimistic Fuel state until all writes which contribute to the
    // aggregate have reached the server. A failed/backed-off/entitlement-
    // blocked mutation must not be replaced by an older server snapshot.
    if (!queueReconciled || hasUnreconciledFuelMutations(storage)) return;
    const result = await api.getFuelToday(date);
    if (!result.ok || shouldStop()) return;
    storage.cacheFuelToday(userId, date, result.value);
    if (result.value.targets) {
      storage.cacheNutritionTarget(userId, result.value.targets);
    }
  });

  // The full exercise catalogue is the other large, screen-blocking cache.
  // Prioritise it ahead of secondary labels and Progress enrichments so the
  // two primary offline tabs become usable as early in the sequence as possible.
  await run(async () => {
    if (!isExerciseCacheStale(storage)) return;
    await refreshExerciseCache(api, storage);
  });

  // Fuel entry rows store recipe/meal ids. Warm the small lookup libraries as
  // part of the same baseline so an offline day does not degrade to generic
  // labels merely because those library screens were never opened.
  await run(async () => {
    const result = await api.getRecipes();
    if (result.ok && !shouldStop()) storage.cacheRecipes(userId, result.value);
  });

  await run(async () => {
    const result = await api.getMeals();
    if (result.ok && !shouldStop()) storage.cacheMeals(userId, result.value);
  });

  // PER-132: Your meals, so Log shows (and can edit) the person's own meals
  // offline from the first launch. A live edit is newer than the server, and
  // so is an edit saved (even acknowledged) while this read was in flight:
  // compare the cache before and after (Inspector Brad, #550).
  await run(async () => {
    const before = JSON.stringify(storage.getCachedUserMeals(userId));
    if (liveUserMealEdits(storage, userId).length > 0) return;
    const result = await api.getUserMeals();
    if (!result.ok || shouldStop()) return;
    const changed =
      JSON.stringify(storage.getCachedUserMeals(userId)) !== before;
    if (changed || liveUserMealEdits(storage, userId).length > 0) return;
    storage.cacheUserMeals(userId, result.value.meals);
  });

  // PER-133: meal plans (mine and from coaches), so a plan can be added to
  // today offline from the first launch. Same guard as Your meals: a live or
  // concurrent local edit is newer than this read.
  await run(async () => {
    const before = JSON.stringify(storage.getCachedNutritionPlans(userId));
    if (livePlanEdits(storage).length > 0) return;
    const result = await readPlans(
      api,
      storage.getCachedNutritionPlans(userId),
    );
    if (!result.ok || shouldStop()) return;
    const current = storage.getCachedNutritionPlans(userId);
    if (JSON.stringify(current) !== before) return;
    if (livePlanEdits(storage).length > 0) return;
    storage.cacheNutritionPlans(
      userId,
      mergePlansResponse(current, result.value.response, result.value.isDelta),
    );
  });

  // Streaks, achievements, volume stats, body trend and recent PRs are
  // written by the cold-start bootstrap (specs/milestones/COLD-START-BOOTSTRAP).
  await run(async () => {
    if (recallBootstrapSection(userId, "streaks", BOOTSTRAP_FRESH_MS)) return;
    const result = await api.getStreaks();
    if (result.ok && !shouldStop()) storage.cacheStreaks(userId, result.value);
  });

  await run(async () => {
    if (recallBootstrapSection(userId, "achievements", BOOTSTRAP_FRESH_MS))
      return;
    const result = await api.getAchievements();
    if (result.ok && !shouldStop()) {
      storage.cacheAchievements(userId, result.value);
    }
  });

  await run(async () => {
    if (recallBootstrapSection(userId, "volumeStats", BOOTSTRAP_FRESH_MS))
      return;
    const result = await api.getVolumeStats("month");
    if (result.ok && !shouldStop()) {
      storage.cacheVolumeStats(userId, result.value);
    }
  });

  await run(async () => {
    if (recallBootstrapSection(userId, "bodyTrend", BOOTSTRAP_FRESH_MS)) return;
    const result = await api.getBodyTrend("30d");
    if (result.ok && !shouldStop()) {
      storage.cacheBodyTrend(userId, result.value);
    }
  });

  await run(async () => {
    if (recallBootstrapSection(userId, "recentPRs", BOOTSTRAP_FRESH_MS)) return;
    const result = await api.getRecentPRs(20);
    if (result.ok && !shouldStop()) {
      storage.cachePersonalRecords(userId, result.value);
    }
  });
}

/**
 * Warm critical offline read models once auth resolves, without requiring the
 * user to visit every tab first. A genuine offline→online transition retries
 * the sequence so a launch without connectivity self-heals on reconnect.
 */
export function useOfflineDataBootstrap(): void {
  const { api, auth, storage, netInfo } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const inFlightRef = useRef<{ userId: string; promise: Promise<void> } | null>(
    null,
  );

  // PER-246: true from a change of language until its exercises are cached.
  // An exercise left open behind the language page then re-reads its row,
  // whichever refresh brought the new names in, now or after a reconnect.
  const oldNamesRef = useRef(false);
  const showNewNames = useCallback(() => {
    if (!oldNamesRef.current || isExerciseCacheStale(storage)) return;
    oldNamesRef.current = false;
    useExerciseLibrary.getState().markChanged();
  }, [storage]);
  // The app can also start with the old names: German since the last run, or
  // from an update that brought it. Before the first refresh below.
  useEffect(() => {
    if (isLibraryInOldLanguage(storage)) oldNamesRef.current = true;
  }, [storage]);
  // The exercise list and the pickers refresh the exercises too.
  useEffect(
    () => storage.subscribe(EXERCISE_TABLES, showNewNames),
    [storage, showNewNames],
  );

  // PER-246: true from a change of language until Home, the workouts and the
  // records have been fetched in it: one request, the cold start's own.
  const oldRepliesRef = useRef(false);
  const refreshReplies = useCallback(
    async (activeUserId: string, shouldStop: () => boolean) => {
      while (oldRepliesRef.current && !shouldStop()) {
        oldRepliesRef.current = false;
        const result = await runBootstrap({
          api,
          auth,
          storage,
          userId: activeUserId,
          ownerLibraryOnly: useUserMode.getState().isTrainerEligible,
          include: ["home", "workouts", "recentPRs"],
        });
        // A reply can arrive with a section missing.
        if (result.ok && result.value.failed.length === 0) continue;
        // The next reconnect tries again.
        oldRepliesRef.current = true;
        return;
      }
    },
    [api, auth, storage],
  );

  const warm = useCallback(
    async (activeUserId: string, shouldStop: () => boolean) => {
      const existing = inFlightRef.current;
      if (existing?.userId === activeUserId) return existing.promise;

      const promise = (async () => {
        if (!(await netInfo.isConnected()) || shouldStop()) return;
        // Never compete with the single cold-start request.
        await bootstrapSettled(activeUserId);
        if (shouldStop()) return;
        await warmOfflineData({
          api,
          auth,
          storage,
          userId: activeUserId,
          shouldStop,
        });
        showNewNames();
        await refreshReplies(activeUserId, shouldStop);
      })()
        .catch(() => {
          // Connectivity probes are best-effort. A later NetInfo transition
          // retries the bootstrap; rejected probes must never escape as an
          // unhandled promise rejection during app startup.
        })
        .finally(() => {
          if (inFlightRef.current?.userId === activeUserId) {
            inFlightRef.current = null;
          }
        });
      inFlightRef.current = { userId: activeUserId, promise };
      return promise;
    },
    [api, auth, storage, netInfo, showNewNames, refreshReplies],
  );

  useEffect(() => {
    if (!userId) return;

    let cancelled = false;
    const shouldStop = () => cancelled;
    let previousConnected: boolean | null = null;
    let subscribeFired = false;
    const observeConnectivity = (connected: boolean) => {
      const wasConnected = previousConnected;
      previousConnected = connected;
      // Warm on the first confirmed-online observation and on every genuine
      // reconnect. A first offline observation only seeds the transition.
      if (connected && wasConnected !== true) {
        void warm(userId, shouldStop);
      }
    };
    const unsubscribe = netInfo.subscribe((connected) => {
      subscribeFired = true;
      observeConnectivity(connected);
    });
    // InMemoryNetInfo emits only transitions while RN NetInfo may emit an
    // initial value on subscribe. The explicit probe makes both contracts
    // behave identically; `warm` dedupes if both report online.
    void netInfo
      .isConnected()
      .then((connected) => {
        // A subscription event is newer than this async snapshot. Never let a
        // stale probe overwrite it and suppress the next genuine reconnect.
        if (!cancelled && !subscribeFired) observeConnectivity(connected);
      })
      .catch(() => {
        // The subscription remains the source of truth when a probe fails.
      });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [netInfo, userId, warm]);

  // PER-246: after a change of language, fetch the exercises again, once. One
  // at a time: a refresh still running moves to the new language by itself, so
  // the next in line finds nothing left to do. Offline or after a failure the
  // library stays stale, and the next warm-up picks it up.
  const language = useLanguage();
  const lastLanguageRef = useRef(language);
  const refreshingRef = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (lastLanguageRef.current === language) return;
    lastLanguageRef.current = language;
    oldNamesRef.current = true;
    oldRepliesRef.current = true;
    noteLanguageChange();
    if (!userId) return;
    let cancelled = false;
    refreshingRef.current = refreshingRef.current
      .then(async () => {
        await inFlightRef.current?.promise;
        if (cancelled) return;
        if (isExerciseCacheStale(storage)) {
          if (!(await netInfo.isConnected()) || cancelled) return;
          await refreshExerciseCache(api, storage);
        }
        showNewNames();
        if (!(await netInfo.isConnected())) return;
        await refreshReplies(userId, () => cancelled);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [api, language, netInfo, refreshReplies, showNewNames, storage, userId]);
}
