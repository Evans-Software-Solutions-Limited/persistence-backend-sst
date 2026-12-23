import {
  EXERCISE_CACHE_STALE_AFTER_MS,
  REFRESH_MAX_PAGES,
  REFRESH_PAGE_SIZE,
  getExerciseQuery,
  getExercisesQuery,
  refreshExerciseCache,
} from "../exercises.query";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { Exercise } from "@/domain/models/exercise";
import { type Language, setCurrentLanguage } from "@persistence/i18n";

const buildExercise = (overrides: Partial<Exercise> = {}): Exercise => ({
  id: overrides.id ?? "e1",
  name: "Bench Press",
  description: null,
  instructions: null,
  category: "strength",
  difficulty: "intermediate",
  primaryMuscleGroups: ["chest"],
  secondaryMuscleGroups: [],
  equipment: ["barbell"],
  videoUrl: null,
  thumbnailUrl: null,
  isCustom: false,
  createdBy: null,
  ...overrides,
});

describe("getExercisesQuery", () => {
  let storage: InMemoryStorageAdapter;

  beforeEach(() => {
    storage = new InMemoryStorageAdapter();
    void storage.initialize();
  });

  it("returns empty result and isStale=true when cache is empty", () => {
    const result = getExercisesQuery(storage);
    expect(result.exercises).toEqual([]);
    expect(result.lastSyncedAt).toBeNull();
    expect(result.isStale).toBe(true);
  });

  it("returns cached exercises with lastSyncedAt and isStale=false after a full refresh", () => {
    const syncedAt = "2026-04-16T12:00:00.000Z";
    storage.cacheExercises([buildExercise({ id: "e1", name: "Bench Press" })]);
    storage.setLastSyncedAt("exercises", syncedAt);

    // Five minutes later is well within 24h
    const result = getExercisesQuery(
      storage,
      undefined,
      () => Date.parse(syncedAt) + 5 * 60_000,
    );
    expect(result.exercises).toHaveLength(1);
    expect(result.lastSyncedAt).toBe(syncedAt);
    expect(result.isStale).toBe(false);
  });

  it("marks cache as stale 24h after the last completed refresh", () => {
    const syncedAt = "2026-04-16T12:00:00.000Z";
    storage.cacheExercises([buildExercise({ id: "e1" })]);
    storage.setLastSyncedAt("exercises", syncedAt);

    const result = getExercisesQuery(
      storage,
      undefined,
      () => Date.parse(syncedAt) + EXERCISE_CACHE_STALE_AFTER_MS + 1,
    );
    expect(result.isStale).toBe(true);
  });

  it("is stale when rows are cached but no full refresh has ever completed", () => {
    // Simulates a progressively-cached library from a truncated or failed
    // refresh: rows exist with fresh per-row syncedAt timestamps, but
    // last_synced_at is null because no full walk has succeeded. The UI
    // must keep attempting to refresh — NOT silently sit on a partial
    // library for 24h.
    storage.cacheExercises([buildExercise({ id: "partial" })]);
    expect(storage.getLastSyncedAt("exercises")).toBeNull();
    expect(storage.getExerciseCacheAge()).not.toBeNull();

    const result = getExercisesQuery(storage);
    expect(result.exercises).toHaveLength(1);
    expect(result.lastSyncedAt).toBeNull();
    expect(result.isStale).toBe(true);
  });

  it("applies filters to the cached result", () => {
    storage.cacheExercises([
      buildExercise({ id: "e1", name: "Bench Press" }),
      buildExercise({
        id: "e2",
        name: "Back Squat",
        primaryMuscleGroups: ["quadriceps"],
      }),
    ]);

    const result = getExercisesQuery(storage, { search: "bench" });
    expect(result.exercises).toHaveLength(1);
    expect(result.exercises[0].id).toBe("e1");
  });
});

describe("getExerciseQuery", () => {
  let api: InMemoryApiAdapter;
  let storage: InMemoryStorageAdapter;

  beforeEach(() => {
    api = new InMemoryApiAdapter();
    storage = new InMemoryStorageAdapter();
    void storage.initialize();
  });

  it("returns the cached exercise without calling the API", async () => {
    storage.cacheExercises([buildExercise({ id: "e1", name: "Cached" })]);
    const spy = jest.spyOn(api, "getExercise");

    const result = await getExerciseQuery(api, storage, "e1");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.name).toBe("Cached");
    expect(spy).not.toHaveBeenCalled();
  });

  it("fetches from API and caches when not in local cache", async () => {
    api.exercises.push(buildExercise({ id: "e1", name: "From API" }));

    const result = await getExerciseQuery(api, storage, "e1");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.name).toBe("From API");

    // Now in cache
    expect(storage.getCachedExercise("e1")?.name).toBe("From API");
  });

  it("returns API error when exercise is missing in both cache and API", async () => {
    const result = await getExerciseQuery(api, storage, "missing");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("not_found");
  });
});

describe("refreshExerciseCache", () => {
  let api: InMemoryApiAdapter;
  let storage: InMemoryStorageAdapter;

  beforeEach(() => {
    api = new InMemoryApiAdapter();
    storage = new InMemoryStorageAdapter();
    void storage.initialize();
  });

  it("populates the cache and records last-synced timestamp on success", async () => {
    api.exercises.push(buildExercise({ id: "e1" }));
    api.exercises.push(buildExercise({ id: "e2", name: "Squat" }));

    const result = await refreshExerciseCache(api, storage);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toHaveLength(2);

    expect(storage.getCachedExercises()).toHaveLength(2);
    expect(storage.getLastSyncedAt("exercises")).not.toBeNull();
  });

  it("forwards filters to the API with offset=0 and REFRESH_PAGE_SIZE on the first page", async () => {
    const spy = jest.spyOn(api, "getExercises");
    await refreshExerciseCache(api, storage, { search: "bench" });
    // Third arg is the bulk page size — see REFRESH_PAGE_SIZE docstring for
    // why small defaults are a crash risk on a 2k-row library.
    expect(spy).toHaveBeenCalledWith(
      { search: "bench" },
      0,
      REFRESH_PAGE_SIZE,
      "en",
    );
  });

  it("leaves the cache untouched on API failure", async () => {
    storage.cacheExercises([buildExercise({ id: "existing" })]);
    api.shouldFail = true;

    const result = await refreshExerciseCache(api, storage);
    expect(result.ok).toBe(false);
    expect(storage.getCachedExercise("existing")).not.toBeNull();
    expect(storage.getLastSyncedAt("exercises")).toBeNull();
  });

  it("walks paginated pages until hasMore is false (offset-based)", async () => {
    // Stub the in-memory adapter with two pages. The second page carries
    // hasMore=false to stop the loop. The refresher should pass offset=0
    // on the first call and offset=1 (previous data.length) on the second.
    const spy = jest
      .spyOn(api, "getExercises")
      .mockImplementationOnce(async () => ({
        ok: true,
        value: {
          data: [buildExercise({ id: "e1", name: "Page1-A" })],
          cursor: null,
          hasMore: true,
        },
      }))
      .mockImplementationOnce(async () => ({
        ok: true,
        value: {
          data: [buildExercise({ id: "e2", name: "Page2-A" })],
          cursor: null,
          hasMore: false,
        },
      }));

    const result = await refreshExerciseCache(api, storage);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.map((e) => e.id)).toEqual(["e1", "e2"]);
    }

    expect(spy).toHaveBeenNthCalledWith(
      1,
      undefined,
      0,
      REFRESH_PAGE_SIZE,
      "en",
    );
    expect(spy).toHaveBeenNthCalledWith(
      2,
      undefined,
      1,
      REFRESH_PAGE_SIZE,
      "en",
    );
    expect(storage.getCachedExercises()).toHaveLength(2);
  });

  it("stops walking when the cursor is missing even if hasMore=true", async () => {
    // Defensive: if the backend mis-reports hasMore but stops sending a
    // cursor, the loop must still terminate rather than spin forever.
    jest.spyOn(api, "getExercises").mockImplementationOnce(async () => ({
      ok: true,
      value: {
        data: [buildExercise({ id: "e1" })],
        cursor: null,
        hasMore: true,
      },
    }));

    const result = await refreshExerciseCache(api, storage);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toHaveLength(1);
  });

  it("surfaces API errors raised partway through pagination", async () => {
    jest
      .spyOn(api, "getExercises")
      .mockImplementationOnce(async () => ({
        ok: true,
        value: {
          data: [buildExercise({ id: "e1" })],
          cursor: "cursor-2",
          hasMore: true,
        },
      }))
      .mockImplementationOnce(async () => ({
        ok: false,
        error: { kind: "api", code: "network", message: "boom" },
      }));

    const result = await refreshExerciseCache(api, storage);
    expect(result.ok).toBe(false);

    // First page was cached before the failure (progressive caching).
    // last_synced_at is only set once a full walk succeeds.
    expect(storage.getCachedExercise("e1")).not.toBeNull();
    expect(storage.getLastSyncedAt("exercises")).toBeNull();
  });

  it("does not mark sync complete when walk is truncated at REFRESH_MAX_PAGES", async () => {
    // Simulate a backend that always says "more data" — the walker should
    // hit REFRESH_MAX_PAGES and return a server error rather than silently
    // marking a partial refresh as fully synced. Otherwise isStale would
    // return false for 24h and the UI would never re-attempt the fetch.
    const spy = jest
      .spyOn(api, "getExercises")
      .mockImplementation(async (_filters, cursor) => ({
        ok: true,
        value: {
          data: [buildExercise({ id: `page-${cursor ?? "start"}` })],
          cursor: `cursor-${(cursor ?? "0") + "-next"}`,
          hasMore: true,
        },
      }));

    const result = await refreshExerciseCache(api, storage);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("server");
      expect(result.error.message).toContain("truncated");
    }

    // Exactly REFRESH_MAX_PAGES calls made
    expect(spy).toHaveBeenCalledTimes(REFRESH_MAX_PAGES);
    // Progressive caching still applied
    expect(storage.getCachedExercises().length).toBeGreaterThan(0);
    // Crucially: last_synced_at NOT set, so isStale will force another refresh
    expect(storage.getLastSyncedAt("exercises")).toBeNull();

    // End-to-end regression: a consumer calling getExercisesQuery
    // immediately after the truncated refresh MUST see isStale=true,
    // otherwise the 24h freshness window would suppress the next retry.
    const queryResult = getExercisesQuery(storage);
    expect(queryResult.isStale).toBe(true);
    expect(queryResult.lastSyncedAt).toBeNull();
  });
});

describe("a library in pages, in two languages (PER-246)", () => {
  let api: InMemoryApiAdapter;
  let storage: InMemoryStorageAdapter;
  let library: string[];
  let calls: { offset: number; language?: Language }[];
  /** Runs while a page is on its way. */
  let during: (call: number) => void | Promise<void>;

  /** The server: a slice of the whole library, and how many there are. */
  beforeEach(() => {
    api = new InMemoryApiAdapter();
    storage = new InMemoryStorageAdapter();
    void storage.initialize();
    library = ["a", "b", "c"];
    calls = [];
    during = () => {};
    jest
      .spyOn(api, "getExercises")
      .mockImplementation(
        async (_filters, offset = 0, limit = 20, language) => {
          calls.push({ offset, language });
          await during(calls.length);
          const page = library.slice(offset, offset + limit);
          return {
            ok: true,
            value: {
              data: page.map((id) =>
                buildExercise({ id, name: `${id} ${language}` }),
              ),
              cursor: null,
              hasMore: offset + page.length < library.length,
            },
          };
        },
      );
  });
  afterEach(() => setCurrentLanguage("en"));

  const names = () => storage.getCachedExercises().map((e) => e.name);
  const stale = () => getExercisesQuery(storage).isStale;

  it.each([
    ["ends exactly on a page", 2 * REFRESH_PAGE_SIZE, 0, 2],
    ["also has custom exercises", 2 * REFRESH_PAGE_SIZE, 3, 3],
    ["fits in one page", REFRESH_PAGE_SIZE, 0, 1],
  ])(
    "misses and repeats nothing when it %s",
    async (_name, system, custom, pages) => {
      library = [
        ...Array.from({ length: custom }, (_, i) => `mine-${i}`),
        ...Array.from({ length: system }, (_, i) => `library-${i}`),
      ];
      const result = await refreshExerciseCache(api, storage);
      expect(result.ok && result.value.map((e) => e.id)).toEqual(library);
      expect(storage.getCachedExercises()).toHaveLength(library.length);
      expect(calls.map((c) => c.offset)).toEqual(
        Array.from({ length: pages }, (_, i) => i * REFRESH_PAGE_SIZE),
      );
    },
  );

  it("needs one refresh after a switch, and keeps the old names until then", async () => {
    await refreshExerciseCache(api, storage);
    setCurrentLanguage("de");
    expect(names()).toEqual(["a en", "b en", "c en"]);
    expect(stale()).toBe(true);
    expect(getExercisesQuery(storage).lastSyncedAt).toBeNull();

    await refreshExerciseCache(api, storage);
    expect(names()).toEqual(["a de", "b de", "c de"]);
    expect(stale()).toBe(false);
    // The English is gone, so going back needs one again.
    setCurrentLanguage("en");
    expect(stale()).toBe(true);
  });

  it("needs nothing when switched back before a refresh reached the server", async () => {
    await refreshExerciseCache(api, storage);
    setCurrentLanguage("de");
    api.getExercises = async () => ({
      ok: false,
      error: { kind: "api", code: "network", message: "offline" },
    });
    await refreshExerciseCache(api, storage);
    expect(names()).toEqual(["a en", "b en", "c en"]);
    setCurrentLanguage("en");
    expect(stale()).toBe(false);
  });

  it("stays out of date in both when only some of the pages arrived", async () => {
    library = Array.from({ length: REFRESH_PAGE_SIZE + 1 }, (_, i) => `e${i}`);
    await refreshExerciseCache(api, storage);
    setCurrentLanguage("de");
    during = () => {
      if (calls.at(-1)!.offset > 0) throw new Error("connection lost");
    };
    await expect(refreshExerciseCache(api, storage)).rejects.toThrow("lost");
    expect(stale()).toBe(true);
    setCurrentLanguage("en");
    expect(stale()).toBe(true);
  });

  it("starts again in the new language when it changes during a refresh", async () => {
    during = (call) => {
      if (call === 1) setCurrentLanguage("de");
    };
    const result = await refreshExerciseCache(api, storage);
    expect(calls.map((c) => c.language)).toEqual(["en", "de"]);
    expect(result.ok && result.value.map((e) => e.name)).toEqual([
      "a de",
      "b de",
      "c de",
    ]);
    expect(names()).toEqual(["a de", "b de", "c de"]);
    expect(stale()).toBe(false);
  });

  // English's second page is on its way while the user switches to German,
  // whose first page is written, and straight back.
  const switchThereAndBack = async (call: number) => {
    if (call === 2) {
      setCurrentLanguage("de");
      await expect(refreshExerciseCache(api, storage)).rejects.toThrow("lost");
    }
    if (call === 4) {
      setCurrentLanguage("en");
      throw new Error("connection lost");
    }
  };

  it("starts again after a switch there and back during a refresh", async () => {
    library = Array.from({ length: REFRESH_PAGE_SIZE + 1 }, (_, i) => `e${i}`);
    during = switchThereAndBack;
    await refreshExerciseCache(api, storage);
    expect(names().filter((name) => name.endsWith(" de"))).toEqual([]);
    expect(names()).toHaveLength(library.length);
    expect(stale()).toBe(false);
  });

  it("stays out of date when that second try fails, until the next refresh", async () => {
    library = Array.from({ length: REFRESH_PAGE_SIZE + 1 }, (_, i) => `e${i}`);
    during = async (call) => {
      await switchThereAndBack(call);
      if (call > 4) throw new Error("still offline");
    };
    await expect(refreshExerciseCache(api, storage)).rejects.toThrow("offline");
    expect(stale()).toBe(true);

    during = () => {};
    await refreshExerciseCache(api, storage);
    expect(names().filter((name) => name.endsWith(" de"))).toEqual([]);
    expect(stale()).toBe(false);
  });
});
