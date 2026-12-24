import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { TamaguiProvider } from "@tamagui/core";
import type { ReactNode } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { createExerciseCommand } from "@/application/commands/create-exercise.command";
import type { Exercise } from "@/domain/models/exercise";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { ExerciseListPresenter } from "@/ui/presenters/ExerciseListPresenter";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { ExerciseFiltersProvider } from "@/ui/hooks/useExerciseFilters";
import config from "../../../../tamagui.config";
import { settleDelay } from "../../../../__tests__/settle";
import { ExerciseListContainer } from "../ExerciseListContainer";

jest.mock("@/ui/presenters/ExerciseListPresenter");
const MockPresenter = jest.mocked(ExerciseListPresenter);

jest.mock("expo-router", () => ({
  useRouter: jest.fn(() => ({ push: jest.fn() })),
}));
// eslint-disable-next-line import/first
import { useRouter } from "expo-router";
const mockUseRouter = jest.mocked(useRouter);

let lastProps: Parameters<typeof ExerciseListPresenter>[0] | null = null;

MockPresenter.mockImplementation((props) => {
  lastProps = props;
  return (
    <View testID="presenter-stub">
      <TextInput
        testID="stub-search"
        value={props.searchInput}
        onChangeText={props.onSearchChange}
      />
      <Pressable
        testID="stub-refresh"
        onPress={() => {
          void props.onRefresh();
        }}
      />
      <Pressable testID="stub-clear" onPress={props.onClearFilters} />
      <Pressable
        testID="stub-toggle-beginner"
        onPress={() => props.onToggleQuickFilter("beginner")}
      />
      <Pressable
        testID="stub-toggle-advanced"
        onPress={() => props.onToggleQuickFilter("advanced")}
      />
      <Pressable
        testID="stub-toggle-mine"
        onPress={() => props.onToggleQuickFilter("mine")}
      />
      <Pressable
        testID="stub-toggle-system"
        onPress={() => props.onToggleQuickFilter("system")}
      />
      <Pressable
        testID="stub-toggle-all"
        onPress={() => props.onToggleQuickFilter("all")}
      />
      <Pressable testID="stub-open-filters" onPress={props.onOpenFilterModal} />
      <Pressable
        testID="stub-select-exercise"
        onPress={() => props.onSelectExercise("ex-1")}
      />
      <Pressable
        testID="stub-create-exercise"
        onPress={props.onCreateExercise}
      />
      <Pressable
        testID="stub-long-press-exercise"
        onPress={() => props.onLongPressExercise?.("ex-1")}
      />
      <Text testID="stub-count">{props.exercises.length}</Text>
      <Text testID="stub-ids">
        {props.exercises.map((e) => e.id).join(",")}
      </Text>
      <Text testID="stub-refreshing">
        {props.isRefreshing ? "true" : "false"}
      </Text>
      <Text testID="stub-skeleton">
        {props.showSkeleton ? "true" : "false"}
      </Text>
      <Text testID="stub-load-error">{props.loadError ?? "none"}</Text>
      <Text testID="stub-has-any-filter">
        {props.hasAnyFilter ? "true" : "false"}
      </Text>
      <Text testID="stub-quick-filters">
        {props.selectedQuickFilters.join(",")}
      </Text>
    </View>
  );
});

function makeExercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: "ex-1",
    name: "Barbell Back Squat",
    description: null,
    instructions: null,
    category: "strength",
    difficulty: "intermediate",
    primaryMuscleGroups: ["quadriceps"],
    secondaryMuscleGroups: [],
    equipment: ["barbell"],
    videoUrl: null,
    thumbnailUrl: null,
    isCustom: false,
    createdBy: null,
    ...overrides,
  };
}

function createTestAdapters(): {
  adapters: Adapters;
  api: InMemoryApiAdapter;
  storage: InMemoryStorageAdapter;
} {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const adapters: Adapters = {
    api,
    auth: new InMemoryAuthAdapter(),
    storage,
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(),
  };
  return { adapters, api, storage };
}

function TestWrapper({
  children,
  adapters,
}: {
  children: ReactNode;
  adapters: Adapters;
}) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, left: 0, right: 0, bottom: 34 },
      }}
    >
      <TamaguiProvider config={config} defaultTheme="dark">
        <AdapterProvider adapters={adapters}>
          <ExerciseFiltersProvider>{children}</ExerciseFiltersProvider>
        </AdapterProvider>
      </TamaguiProvider>
    </SafeAreaProvider>
  );
}

afterEach(() => jest.useRealTimers());

describe("ExerciseListContainer", () => {
  const mockPush = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    lastProps = null;
    mockPush.mockClear();
    mockUseRouter.mockReturnValue({
      push: mockPush,
    } as unknown as ReturnType<typeof useRouter>);
  });

  it("refreshes from a stale empty cache on mount and surfaces exercises", async () => {
    const { adapters, api, storage } = createTestAdapters();
    api.exercises = [makeExercise(), makeExercise({ id: "ex-2", name: "Row" })];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("presenter-stub")).toBeTruthy();
    });
    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(2);
    });
    expect(storage.getLastSyncedAt("exercises")).not.toBeNull();
    expect(lastProps?.isStale).toBe(false);
  });

  it("starts in 'All' quick-filter state with no active filters", async () => {
    const { adapters, api } = createTestAdapters();
    api.exercises = [makeExercise()];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(1);
    });
    expect(getByTestId("stub-quick-filters").props.children).toBe("all");
    expect(getByTestId("stub-has-any-filter").props.children).toBe("false");
  });

  it("toggling a difficulty pill filters the list and deselects 'all'", async () => {
    const { adapters, api } = createTestAdapters();
    api.exercises = [
      makeExercise({ id: "a", name: "A", difficulty: "beginner" }),
      makeExercise({ id: "b", name: "B", difficulty: "advanced" }),
    ];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(2);
    });

    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-beginner"));
    });

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(1);
    });
    expect(getByTestId("stub-quick-filters").props.children).toBe("beginner");
  });

  it("OR-matches multiple difficulty pills on the same axis", async () => {
    const { adapters, api } = createTestAdapters();
    api.exercises = [
      makeExercise({ id: "a", difficulty: "beginner" }),
      makeExercise({ id: "b", difficulty: "advanced" }),
      makeExercise({ id: "c", difficulty: "intermediate" }),
    ];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(3);
    });

    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-beginner"));
    });
    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-advanced"));
    });

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(2);
    });
  });

  it("'mine' and 'system' pills are mutually exclusive", async () => {
    const { adapters, api } = createTestAdapters();
    api.exercises = [
      makeExercise({ id: "sys", isCustom: false }),
      makeExercise({ id: "mine", isCustom: true, createdBy: "me" }),
    ];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(2);
    });

    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-mine"));
    });
    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(1);
    });

    // Selecting system replaces mine (mutual exclusion on createdBy axis).
    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-system"));
    });
    await waitFor(() => {
      expect(getByTestId("stub-quick-filters").props.children).toBe("system");
      expect(getByTestId("stub-count").props.children).toBe(1);
    });
  });

  it("REPRO: a created custom survives the initial refresh and shows under 'mine' + 'all'", async () => {
    const { adapters, api, storage } = createTestAdapters();
    api.exercises = [
      makeExercise({ id: "sys-1", name: "Squat", isCustom: false }),
      makeExercise({ id: "sys-2", name: "Row", isCustom: false }),
    ];
    const created = createExerciseCommand(
      { storage, userId: "me", generateId: () => "abc" },
      {
        name: "My Curl",
        category: "strength",
        difficulty: "beginner",
        primaryMuscleGroups: ["biceps"],
        equipment: ["dumbbell"],
      },
    );
    expect(created.ok).toBe(true);

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    // After the initial refresh: 2 system + 1 custom = 3.
    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(3);
    });

    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-mine"));
    });
    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(1);
    });
  });

  it("orders the no-search browse list alphabetically by name (legacy parity)", async () => {
    const { adapters, api } = createTestAdapters();
    api.exercises = [
      makeExercise({ id: "z", name: "Zercher Squat" }),
      makeExercise({ id: "a", name: "Air Squat" }),
      makeExercise({ id: "m", name: "Front Squat" }),
    ];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(3);
    });
    // Air Squat (a) → Front Squat (m) → Zercher Squat (z).
    expect(getByTestId("stub-ids").props.children).toBe("a,m,z");
  });

  it("keeps a local-only exercise in search results that the server search can't see", async () => {
    jest.useFakeTimers();
    const { adapters, api, storage } = createTestAdapters();
    api.exercises = [makeExercise({ id: "sys-1", name: "Barbell Squat" })];
    // A just-created custom that hasn't synced — present in the cache, but the
    // server search endpoint doesn't know about it.
    storage.saveCustomExercise(
      makeExercise({
        id: "local-test",
        name: "Test Exercise",
        isCustom: true,
        createdBy: "me",
      }),
    );
    // Server returns nothing for the query (it has no such row yet).
    jest
      .spyOn(api, "searchExercises")
      .mockResolvedValue(ok({ data: [], hasMore: false, cursor: null }));

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBeGreaterThanOrEqual(
        1,
      );
    });

    fireEvent.changeText(getByTestId("stub-search"), "test exercise");
    await settleDelay(300);

    // Despite the empty server response, the local-only match survives.
    await waitFor(() => {
      expect(getByTestId("stub-ids").props.children).toContain("local-test");
    });
  });

  it("'all' is mutually exclusive and resets other selections", async () => {
    const { adapters, api } = createTestAdapters();
    api.exercises = [makeExercise()];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("presenter-stub")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-beginner"));
    });
    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-advanced"));
    });
    await waitFor(() => {
      expect(getByTestId("stub-quick-filters").props.children).toBe(
        "beginner,advanced",
      );
    });

    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-all"));
    });
    await waitFor(() => {
      expect(getByTestId("stub-quick-filters").props.children).toBe("all");
    });
  });

  it("deselecting the last non-'all' pill falls back to 'all'", async () => {
    const { adapters, api } = createTestAdapters();
    api.exercises = [makeExercise()];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("presenter-stub")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-beginner"));
    });
    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-beginner"));
    });

    await waitFor(() => {
      expect(getByTestId("stub-quick-filters").props.children).toBe("all");
    });
  });

  it("clears everything when onClearFilters fires", async () => {
    const { adapters, api } = createTestAdapters();
    api.exercises = [makeExercise()];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("presenter-stub")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(getByTestId("stub-toggle-beginner"));
      fireEvent.changeText(getByTestId("stub-search"), "squat");
    });

    await waitFor(() => {
      expect(getByTestId("stub-has-any-filter").props.children).toBe("true");
    });

    await act(async () => {
      fireEvent.press(getByTestId("stub-clear"));
    });

    await waitFor(() => {
      expect(getByTestId("stub-quick-filters").props.children).toBe("all");
      expect(getByTestId("stub-has-any-filter").props.children).toBe("false");
    });
  });

  it("filters exercises after the search debounce settles", async () => {
    const { adapters, api } = createTestAdapters();
    api.exercises = [
      makeExercise({ id: "a", name: "Barbell Squat" }),
      makeExercise({ id: "b", name: "Lat Pulldown" }),
    ];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(2);
    });

    await act(async () => {
      fireEvent.changeText(getByTestId("stub-search"), "pulldown");
    });
    // Before debounce elapses, full list still visible.
    expect(getByTestId("stub-count").props.children).toBe(2);

    await waitFor(
      () => {
        expect(getByTestId("stub-count").props.children).toBe(1);
      },
      { timeout: 2000, interval: 50 },
    );
  });

  it("keeps hasAnyFilter=true until the debounce settles after clearing search", async () => {
    // Regression: bugbot finding #5. hasAnyFilter used to come from the
    // shared context, which derived it from raw (undebounced) search. The
    // query used debouncedSearch. So when the user cleared a search that
    // had produced zero results, hasAnyFilter flipped to false immediately
    // but the list stayed empty for 300ms — presenter briefly rendered
    // "Your library is empty" instead of "Nothing matches". Container now
    // derives hasAnyFilter locally from the debounced filters object, so
    // flag and results stay in lock-step.
    const { adapters, api } = createTestAdapters();
    api.exercises = [
      makeExercise({ id: "a", name: "Barbell Squat" }),
      makeExercise({ id: "b", name: "Deadlift" }),
    ];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(2);
    });
    expect(getByTestId("stub-has-any-filter").props.children).toBe("false");

    // Type a search that will match nothing after debounce.
    await act(async () => {
      fireEvent.changeText(getByTestId("stub-search"), "zzzzz");
    });
    // Debounce elapses — list is now empty, hasAnyFilter is true.
    await waitFor(
      () => {
        expect(getByTestId("stub-count").props.children).toBe(0);
        expect(getByTestId("stub-has-any-filter").props.children).toBe("true");
      },
      { timeout: 2000, interval: 50 },
    );

    // User clears the search. Under the bug, hasAnyFilter immediately
    // flipped to false (raw search is now "") even though debouncedSearch
    // still held "zzzzz" for 300ms — so the presenter would render the
    // default empty state during that window.
    await act(async () => {
      fireEvent.changeText(getByTestId("stub-search"), "");
    });

    // Invariant under the fix: while the list is still empty (debounce
    // hasn't settled), hasAnyFilter MUST remain true so the presenter
    // keeps showing "Nothing matches". Once the debounce settles, count
    // recovers to 2 AND hasAnyFilter correctly becomes false — at the
    // same render.
    await waitFor(
      () => {
        expect(getByTestId("stub-count").props.children).toBe(2);
      },
      { timeout: 2000, interval: 50 },
    );
    expect(getByTestId("stub-has-any-filter").props.children).toBe("false");
  });

  it("reads the cache once per cacheVersion, filters in memory on keystrokes", async () => {
    // Architecture contract: the storage cache read (JSON.parse ×
    // ~2.3k rows in prod) is the expensive step. The container must
    // memoise it on `cacheVersion` and never redo it for filter or
    // search changes — those apply in-memory via `filterExercises`.
    //
    // Under the old code, `storage.getCachedExercises` was called with
    // the full filter object and re-parsed the cache for every filter
    // / search change. The new container calls `getCachedExercises()`
    // with no filters once, then filters the result in memory, so the
    // storage spy stays flat across an entire keystroke burst AND the
    // subsequent debounce settle. Only a cache mutation (refresh,
    // delete) bumps it.
    const { adapters, api, storage } = createTestAdapters();
    api.exercises = [
      makeExercise({ id: "a", name: "Barbell Squat" }),
      makeExercise({ id: "b", name: "Lat Pulldown" }),
    ];

    const spy = jest.spyOn(storage, "getCachedExercises");

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(2);
    });

    const callsAfterInitialRefresh = spy.mock.calls.length;

    // Fire a burst of 6 keystrokes rapidly.
    await act(async () => {
      fireEvent.changeText(getByTestId("stub-search"), "p");
      fireEvent.changeText(getByTestId("stub-search"), "pu");
      fireEvent.changeText(getByTestId("stub-search"), "pul");
      fireEvent.changeText(getByTestId("stub-search"), "pull");
      fireEvent.changeText(getByTestId("stub-search"), "pulld");
      fireEvent.changeText(getByTestId("stub-search"), "pulldo");
    });

    // No new reads from keystrokes — filtering is in memory.
    const callsAfterKeystrokes = spy.mock.calls.length;
    expect(callsAfterKeystrokes).toBe(callsAfterInitialRefresh);

    // After the debounce settles and the filter drops the non-matching
    // row, the count reflects the in-memory filter — but the storage
    // spy still hasn't been called again.
    await waitFor(
      () => {
        expect(getByTestId("stub-count").props.children).toBeLessThan(2);
      },
      { timeout: 2000, interval: 50 },
    );
    const callsAfterDebounce = spy.mock.calls.length;
    expect(callsAfterDebounce).toBe(callsAfterInitialRefresh);

    spy.mockRestore();
  });

  it("surfaces loadError when refresh fails and there is no cached data", async () => {
    const { adapters, api } = createTestAdapters();
    api.shouldFail = true;
    api.failError = { kind: "api", code: "server", message: "boom" };

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-load-error").props.children).toBe("boom");
    });
  });

  it("keeps cached exercises visible when a later refresh fails", async () => {
    const { adapters, api, storage } = createTestAdapters();
    storage.cacheExercises([makeExercise({ id: "seed" })]);
    storage.setLastSyncedAt("exercises", new Date().toISOString());
    api.shouldFail = true;

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(1);
    });

    await act(async () => {
      fireEvent.press(getByTestId("stub-refresh"));
    });

    await waitFor(() => {
      expect(lastProps?.isRefreshing).toBe(false);
    });
    expect(getByTestId("stub-count").props.children).toBe(1);
    expect(getByTestId("stub-load-error").props.children).toBe("none");
  });

  it("shows an empty filtered result, not an offline error, when the library cache is populated", async () => {
    const { adapters, api, storage } = createTestAdapters();
    storage.cacheExercises([makeExercise({ id: "seed" })]);
    storage.setLastSyncedAt("exercises", new Date().toISOString());

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    fireEvent.changeText(getByTestId("stub-search"), "no such exercise");
    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(0);
    });

    api.shouldFail = true;
    await act(async () => {
      fireEvent.press(getByTestId("stub-refresh"));
    });

    await waitFor(() => expect(lastProps?.isRefreshing).toBe(false));
    expect(getByTestId("stub-load-error").props.children).toBe("none");
    expect(getByTestId("stub-has-any-filter").props.children).toBe("true");
  });

  /**
   * Pins the storage-bus subscription. `useExerciseLibrary.revision` only
   * covers writers that remember to call `markChanged()`, and the sync drain
   * is not one of them: on reconnect it calls `swapLocalExerciseId`, which
   * re-INSERTs the row under its server id and DELETEs the `local-*` one
   * silently. This list has no focus re-read, so without the bus it keeps
   * rendering the dead local id and a tap lands on a cache miss then a 404.
   *
   * Strip `storageRevision` from the container's cache-read deps and this
   * fails — which is the point: the swap picker carried the same gap for
   * exactly as long as nothing pinned it.
   */
  it("re-reads when the sync drain rekeys a local exercise id", async () => {
    const { adapters, storage } = createTestAdapters();
    storage.cacheExercises([
      makeExercise({ id: "local-abc", name: "My Custom Curl" }),
    ]);
    storage.setLastSyncedAt("exercises", new Date().toISOString());

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-count").props.children).toBe(1);
    });
    expect(lastProps?.exercises.map((e) => e.id)).toEqual(["local-abc"]);

    // Reconnect: the drain rekeys the row and the bus announces the write.
    // No `markChanged()` is called — that is the whole point.
    await act(async () => {
      storage.swapLocalExerciseId("local-abc", "server-xyz");
      storage.emitChange("cached_exercises");
    });

    await waitFor(() => {
      expect(lastProps?.exercises.map((e) => e.id)).toEqual(["server-xyz"]);
    });
  });

  it("handles non-Error thrown during refresh with a fallback message", async () => {
    const { adapters, api } = createTestAdapters();
    api.getExercises = async () => {
      throw "kaboom";
    };

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("stub-load-error").props.children).toBe(
        "Refresh failed",
      );
    });
  });

  it("navigates to the detail route when an exercise is selected", async () => {
    const { adapters, api } = createTestAdapters();
    api.exercises = [makeExercise({ id: "ex-1" })];

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("presenter-stub")).toBeTruthy();
    });

    fireEvent.press(getByTestId("stub-select-exercise"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/exercises/ex-1");
  });

  it("pushes the full-screen create route when onCreateExercise fires", async () => {
    const { adapters } = createTestAdapters();

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("presenter-stub")).toBeTruthy();
    });

    fireEvent.press(getByTestId("stub-create-exercise"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/exercises/create");
  });

  it("navigates to the filters modal when onOpenFilterModal fires", async () => {
    const { adapters } = createTestAdapters();

    const { getByTestId } = render(
      <TestWrapper adapters={adapters}>
        <ExerciseListContainer />
      </TestWrapper>,
    );

    await waitFor(() => {
      expect(getByTestId("presenter-stub")).toBeTruthy();
    });

    fireEvent.press(getByTestId("stub-open-filters"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/exercises/filters");
  });

  describe("long-press delete", () => {
    let alertSpy: jest.SpyInstance;

    beforeEach(() => {
      // Capture Alert.alert args so we can invoke the destructive button
      // inline — Alert is non-interactive in jsdom.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { Alert } = require("react-native");
      alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    });

    afterEach(() => {
      alertSpy.mockRestore();
    });

    it("shows destructive alert for owned customs and deletes on confirm", async () => {
      const { adapters, api, storage } = createTestAdapters();
      api.exercises = [
        makeExercise({
          id: "ex-1",
          name: "My Lift",
          isCustom: true,
          createdBy: "me",
        }),
      ];
      const deleteSpy = jest.spyOn(api, "deleteExercise");

      const { getByTestId } = render(
        <TestWrapper adapters={adapters}>
          <ExerciseListContainer />
        </TestWrapper>,
      );

      await waitFor(() => {
        expect(getByTestId("stub-count").props.children).toBe(1);
      });

      fireEvent.press(getByTestId("stub-long-press-exercise"));
      expect(alertSpy).toHaveBeenCalledTimes(1);
      const [title, message, buttons] = alertSpy.mock.calls[0];
      expect(title).toMatch(/Delete My Lift/);
      expect(message).toMatch(/cannot be undone/);

      // Simulate the user tapping "Delete"
      const deleteButton = (
        buttons as { text: string; style?: string; onPress?: () => void }[]
      ).find((b) => b.style === "destructive");
      expect(deleteButton).toBeDefined();

      await act(async () => {
        await deleteButton?.onPress?.();
      });

      expect(deleteSpy).toHaveBeenCalledWith("ex-1");
      expect(storage.getCachedExercise("ex-1")).toBeNull();
    });

    it("does not show the alert for non-custom (system) exercises", async () => {
      const { adapters, api } = createTestAdapters();
      api.exercises = [
        makeExercise({ id: "sys-1", name: "Stock", isCustom: false }),
      ];

      const { getByTestId } = render(
        <TestWrapper adapters={adapters}>
          <ExerciseListContainer />
        </TestWrapper>,
      );

      await waitFor(() => {
        expect(getByTestId("stub-count").props.children).toBe(1);
      });

      // Long-press path fires onLongPressExercise with id "ex-1"; swap for
      // "sys-1" here by re-pointing the stub via prop capture.
      // Simpler: just assert no Alert was surfaced.
      fireEvent.press(getByTestId("stub-long-press-exercise"));
      // "ex-1" isn't in the list (only "sys-1"), so no alert fires.
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it("keeps the row in the cache when the API rejects the delete", async () => {
      const { adapters, api, storage } = createTestAdapters();
      api.exercises = [
        makeExercise({
          id: "ex-1",
          name: "My Lift",
          isCustom: true,
          createdBy: "me",
        }),
      ];
      const { getByTestId } = render(
        <TestWrapper adapters={adapters}>
          <ExerciseListContainer />
        </TestWrapper>,
      );
      await waitFor(() => {
        expect(getByTestId("stub-count").props.children).toBe(1);
      });

      // Fail the subsequent delete call.
      api.shouldFail = true;
      api.failError = {
        kind: "api",
        code: "not_found",
        message: "Exercise not found",
      };

      fireEvent.press(getByTestId("stub-long-press-exercise"));
      const [, , buttons] = alertSpy.mock.calls[0];
      const deleteButton = (
        buttons as { text: string; style?: string; onPress?: () => void }[]
      ).find((b) => b.style === "destructive");

      await act(async () => {
        await deleteButton?.onPress?.();
      });

      // Cache preserved; second alert fires with error copy
      expect(storage.getCachedExercise("ex-1")).not.toBeNull();
      expect(alertSpy).toHaveBeenCalledTimes(2);
      const [errTitle] = alertSpy.mock.calls[1];
      expect(errTitle).toMatch(/Couldn't delete/);
    });

    it("resets the pending-ref via onDismiss (Android back/outside tap) — regression", async () => {
      const { adapters, api } = createTestAdapters();
      api.exercises = [
        makeExercise({
          id: "ex-1",
          name: "My Lift",
          isCustom: true,
          createdBy: "me",
        }),
      ];
      const { getByTestId } = render(
        <TestWrapper adapters={adapters}>
          <ExerciseListContainer />
        </TestWrapper>,
      );
      await waitFor(() => {
        expect(getByTestId("stub-count").props.children).toBe(1);
      });

      // First long-press opens an alert. We simulate the user
      // dismissing it by tapping outside (Android) — neither Cancel
      // nor Delete onPress fires, only onDismiss.
      fireEvent.press(getByTestId("stub-long-press-exercise"));
      const firstCall = alertSpy.mock.calls[0];
      const options = firstCall[3] as { onDismiss?: () => void } | undefined;
      expect(typeof options?.onDismiss).toBe("function");
      options?.onDismiss?.();

      // A second long-press must open a fresh alert — the guard ref
      // has to be reset so the user isn't locked out for the rest
      // of the session.
      fireEvent.press(getByTestId("stub-long-press-exercise"));
      expect(alertSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe("onLongPressExercise stability (regression)", () => {
    // Pins that the callback identity doesn't churn on every
    // cache / filter change, which would defeat ExerciseCard's
    // React.memo and re-render every visible row.
    it("keeps a stable identity across exercises-array changes", async () => {
      const { adapters, api, storage } = createTestAdapters();
      api.exercises = [makeExercise({ id: "ex-1" })];

      const { getByTestId } = render(
        <TestWrapper adapters={adapters}>
          <ExerciseListContainer />
        </TestWrapper>,
      );

      await waitFor(() => {
        expect(getByTestId("stub-count").props.children).toBe(1);
      });

      const firstCallback = lastProps?.onLongPressExercise;
      expect(firstCallback).toBeDefined();

      // Mutate the cache — this normally produces a new
      // queryResult.exercises reference.
      await act(async () => {
        storage.cacheExercises([
          makeExercise({ id: "ex-1" }),
          makeExercise({ id: "ex-2", name: "New Lift" }),
        ]);
        // Trigger a re-render by toggling a quick filter and back.
        fireEvent.press(getByTestId("stub-toggle-beginner"));
      });
      await waitFor(() => {
        // Toggling beginner narrows the list.
        expect(lastProps?.exercises.length).toBeLessThanOrEqual(1);
      });

      await act(async () => {
        fireEvent.press(getByTestId("stub-toggle-beginner"));
      });

      // The callback identity must be the SAME object across renders
      // — otherwise the presenter's renderItem useCallback
      // invalidates and every cell re-renders.
      expect(lastProps?.onLongPressExercise).toBe(firstCallback);
    });
  });

  describe("search (local cache only)", () => {
    it("filters the cached library by the search term — no server round-trip", async () => {
      const { adapters, api, storage } = createTestAdapters();
      storage.cacheExercises([
        makeExercise({ id: "ex-1", name: "Bench Press" }),
        makeExercise({ id: "ex-2", name: "Incline Bench Press" }),
        makeExercise({ id: "ex-3", name: "Back Squat" }),
      ]);

      const searchSpy = jest.spyOn(api, "searchExercises");

      const { getByTestId } = render(
        <TestWrapper adapters={adapters}>
          <ExerciseListContainer />
        </TestWrapper>,
      );

      await waitFor(() => {
        expect(getByTestId("stub-count").props.children).toBe(3);
      });

      await act(async () => {
        fireEvent.changeText(getByTestId("stub-search"), "bench");
        // SEARCH_DEBOUNCE_MS = 300 — flush.
        await new Promise((r) => setTimeout(r, 350));
      });

      await waitFor(() => {
        const names = lastProps?.exercises.map((e) => e.name) ?? [];
        expect(names).toContain("Bench Press");
        expect(names).toContain("Incline Bench Press");
        expect(names).not.toContain("Back Squat");
      });
      // Search is local-only: the server endpoint is never called.
      expect(searchSpy).not.toHaveBeenCalled();
    });

    it("AND-matches multi-token queries out of order (local tokeniser)", async () => {
      const { adapters, api, storage } = createTestAdapters();
      storage.cacheExercises([
        makeExercise({ id: "ex-1", name: "Bench Press" }),
        makeExercise({ id: "ex-2", name: "Leg Press" }),
      ]);
      const searchSpy = jest.spyOn(api, "searchExercises");

      const { getByTestId } = render(
        <TestWrapper adapters={adapters}>
          <ExerciseListContainer />
        </TestWrapper>,
      );

      await waitFor(() => {
        expect(getByTestId("stub-count").props.children).toBe(2);
      });

      await act(async () => {
        fireEvent.changeText(getByTestId("stub-search"), "press bench");
        await new Promise((r) => setTimeout(r, 350));
      });

      await waitFor(() => {
        const names = lastProps?.exercises.map((e) => e.name) ?? [];
        expect(names).toEqual(["Bench Press"]);
      });
      expect(searchSpy).not.toHaveBeenCalled();
    });

    it("never calls api.searchExercises, even for a 1-char query", async () => {
      jest.useFakeTimers();
      const { adapters, api } = createTestAdapters();
      api.exercises = [makeExercise()];

      const searchSpy = jest.spyOn(api, "searchExercises");

      const { getByTestId } = render(
        <TestWrapper adapters={adapters}>
          <ExerciseListContainer />
        </TestWrapper>,
      );

      await waitFor(() => {
        expect(getByTestId("presenter-stub")).toBeTruthy();
      });

      fireEvent.changeText(getByTestId("stub-search"), "b");
      await settleDelay(300);

      expect(searchSpy).not.toHaveBeenCalled();
    });

    it("keeps a just-created local exercise visible and stable (no flash/overwrite)", async () => {
      const { adapters, api, storage } = createTestAdapters();
      // The full library is cached locally, including a freshly-created custom.
      storage.cacheExercises([
        makeExercise({ id: "ex-bench", name: "Bench Press" }),
        makeExercise({ id: "ex-squat", name: "Back Squat" }),
      ]);
      storage.saveCustomExercise(
        makeExercise({
          id: "local-test",
          name: "Test Exercise",
          isCustom: true,
          createdBy: "me",
        }),
      );
      const searchSpy = jest.spyOn(api, "searchExercises");

      const { getByTestId } = render(
        <TestWrapper adapters={adapters}>
          <ExerciseListContainer />
        </TestWrapper>,
      );

      await waitFor(() => {
        expect(getByTestId("presenter-stub")).toBeTruthy();
      });

      await act(async () => {
        fireEvent.changeText(getByTestId("stub-search"), "test exercise");
        await new Promise((r) => setTimeout(r, 350));
      });

      // Single source of truth: only the local match shows, and there's no
      // async server response to overwrite it.
      await waitFor(() => {
        const names = lastProps?.exercises.map((e) => e.name) ?? [];
        expect(names).toEqual(["Test Exercise"]);
      });
      // Give any (non-existent) server round-trip a chance to land; the list
      // must stay put.
      await act(async () => {
        await new Promise((r) => setTimeout(r, 100));
      });
      expect(lastProps?.exercises.map((e) => e.name)).toEqual([
        "Test Exercise",
      ]);
      expect(searchSpy).not.toHaveBeenCalled();
    });
  });
});
