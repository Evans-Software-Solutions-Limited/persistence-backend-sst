import type { Exercise, ExerciseFilters } from "@/domain/models/exercise";
import type { ApiPort } from "@/domain/ports/api.port";
import type { StoragePort } from "@/domain/ports/storage.port";
import { fail, ok, type ApiError, type Result } from "@/shared/errors";
import {
  type Language,
  SUPPORTED_LANGUAGES,
  currentLanguage,
  onLanguageChange,
  t,
} from "@persistence/i18n";

/**
 * `sync_metadata` key for the last full refresh in a language (PER-246).
 * English keeps the key it always had, so installed apps stay fresh.
 */
export const exerciseSyncKey = (language: Language) =>
  language === "en" ? "exercises" : `exercises:${language}`;
/** Marks a language whose rows another one has started to replace. */
const NEVER = new Date(0).toISOString();

/** Counts changes of language, so a switch and a switch back both show. */
let languageChanges = 0;
onLanguageChange(() => {
  languageChanges += 1;
});

function lastRefresh(storage: StoragePort, language: Language): string | null {
  const at = storage.getLastSyncedAt(exerciseSyncKey(language));
  return at === NEVER ? null : at;
}

/**
 * Whether the library on this phone is still in another language: German was
 * never fetched, or a change was cut short. False on a first English start,
 * which has nothing saved to show again.
 */
export function isLibraryInOldLanguage(storage: StoragePort): boolean {
  const language = currentLanguage();
  const at = storage.getLastSyncedAt(exerciseSyncKey(language));
  return at === NEVER || (at === null && language !== "en");
}

/**
 * Exercise cache is considered stale after 24h.
 * Callers (UI containers) use this to decide whether to show a
 * "refreshing" indicator and trigger a background `refreshExerciseCache`.
 */
export const EXERCISE_CACHE_STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export type GetExercisesQueryResult = {
  exercises: Exercise[];
  /**
   * ISO timestamp of the last completed full refresh of the exercise
   * library, or null if no full refresh has ever succeeded. Matches
   * `sync_metadata.last_synced_at` for the language on screen.
   *
   * This is specifically the sync-complete marker, not the per-row cache
   * age. A progressively-cached library from a truncated or failed
   * refresh will have fresh per-row timestamps but a null `lastSyncedAt`,
   * and must be treated as stale until a full refresh completes.
   */
  lastSyncedAt: string | null;
  /**
   * True when no full refresh has ever completed, OR the last completed
   * refresh is older than `EXERCISE_CACHE_STALE_AFTER_MS`.
   */
  isStale: boolean;
};

/**
 * Cache-first read of the exercise library.
 *
 * Reads from the local SQLite cache, applying filters locally via the
 * domain `filterExercises` service. Returns immediately — the caller is
 * responsible for invoking `refreshExerciseCache` when the returned
 * `isStale` is true (e.g. on app foreground or pull-to-refresh).
 *
 * Staleness is determined from `sync_metadata.last_synced_at` (written
 * only after a full paginated walk completes), NOT from the oldest
 * cached row. A progressive cache from a failed or truncated refresh
 * therefore remains stale — the UI will keep attempting to refresh
 * rather than silently sitting on a partial library for 24h.
 *
 * Designed to be synchronous for instant UI response: a few thousand
 * cached exercises filter in sub-10ms, well under a frame.
 *
 * @param now — injectable clock; defaults to Date.now. Used to determine
 *   staleness deterministically in tests.
 */
export function getExercisesQuery(
  storage: StoragePort,
  filters?: ExerciseFilters,
  now: () => number = Date.now,
): GetExercisesQueryResult {
  const exercises = storage.getCachedExercises(filters);
  const lastSyncedAt = lastRefresh(storage, currentLanguage());
  return {
    exercises,
    lastSyncedAt,
    isStale: isExerciseCacheStale(storage, now),
  };
}

/** Whether the library needs a refresh, without reading its rows. */
export function isExerciseCacheStale(
  storage: StoragePort,
  now: () => number = Date.now,
): boolean {
  const at = lastRefresh(storage, currentLanguage());
  return at === null || now() - Date.parse(at) > EXERCISE_CACHE_STALE_AFTER_MS;
}

/**
 * Fetch a single exercise. Reads from cache first; if missing, falls
 * through to the API and writes the result into the cache on success.
 *
 * Returns a not_found error only when both cache and API lack the id.
 */
export async function getExerciseQuery(
  api: ApiPort,
  storage: StoragePort,
  id: string,
): Promise<Result<Exercise, ApiError>> {
  const cached = storage.getCachedExercise(id);
  if (cached) return ok(cached);

  const result = await api.getExercise(id);
  if (!result.ok) return result;

  storage.cacheExercises([result.value]);
  return ok(result.value);
}

/**
 * Upper bound on pages fetched in a single refresh to stop runaway loops
 * if the backend ever mis-reports `hasMore`. At `REFRESH_PAGE_SIZE` per
 * page this covers libraries of ~50k rows, well above expected scale.
 * If the cap is hit while the server still reports more pages, the walk
 * is treated as incomplete — see `refreshExerciseCache`.
 */
export const REFRESH_MAX_PAGES = 100;

/**
 * Page size of the full-library refresh walk (PER-246).
 *
 * The library is ~2.3k rows, so this takes two requests. In one, German is
 * 4.4 MB as Lambda returns it, too close to its 6 MB limit; each page here is
 * about 2.4 MB. Smaller pages would only add round trips.
 */
export const REFRESH_PAGE_SIZE = 1250;

/**
 * Refresh the full cached exercise library from the API and update
 * `last_synced_at` metadata. Triggers only on explicit events: pull-to-refresh,
 * app foreground, or post-mutation (debounced). No background polling.
 *
 * Walks paginated responses until `hasMore` is false (or no cursor is
 * returned). Caches each page as it arrives so a long refresh makes
 * progressive data available, and records `last_synced_at` only when the
 * walk reaches the server's reported end.
 *
 * If the walk hits `REFRESH_MAX_PAGES` while the server still reports
 * `hasMore: true`, the refresh is considered truncated: rows fetched so
 * far stay in the cache (progressive caching), but `last_synced_at` is
 * NOT written — otherwise the 24h freshness window would suppress the
 * next refresh and leave the user on a partial library. A truncated
 * result returns an api/server error so the caller can surface the
 * problem (and logging/telemetry can flag it).
 *
 * Returns the merged list on success; returns the API error unchanged on
 * upstream failure. On any failure the existing cache rows are untouched,
 * so callers can still read stale-but-usable data via `getExercisesQuery`.
 *
 * Reads the language on screen (PER-246). The other language's rows stay
 * readable until their replacements arrive. If the language changes during the
 * walk, even if it changes back, the walk starts again: another refresh may
 * have written the other language's rows meanwhile.
 */
export async function refreshExerciseCache(
  api: ApiPort,
  storage: StoragePort,
  filters?: ExerciseFilters,
): Promise<Result<Exercise[], ApiError>> {
  const language = currentLanguage();
  const changesAtStart = languageChanges;
  const all: Exercise[] = [];
  let offset = 0;
  let reachedEnd = false;

  for (let page = 0; page < REFRESH_MAX_PAGES; page++) {
    const result = await api.getExercises(
      filters,
      offset,
      REFRESH_PAGE_SIZE,
      language,
    );
    if (languageChanges !== changesAtStart)
      return refreshExerciseCache(api, storage, filters);
    if (!result.ok) return result;

    const { data, hasMore } = result.value;
    if (data.length > 0) {
      for (const other of SUPPORTED_LANGUAGES)
        if (other !== language && lastRefresh(storage, other))
          storage.setLastSyncedAt(exerciseSyncKey(other), NEVER);
      storage.cacheExercises(data);
    }
    all.push(...data);

    if (!hasMore || data.length === 0) {
      reachedEnd = true;
      break;
    }
    offset += data.length;
  }

  if (!reachedEnd) {
    return fail({
      kind: "api",
      code: "server",
      message: t("common:api.exercisesTruncated", { pages: REFRESH_MAX_PAGES }),
    });
  }

  storage.setLastSyncedAt(exerciseSyncKey(language), new Date().toISOString());
  return ok(all);
}
