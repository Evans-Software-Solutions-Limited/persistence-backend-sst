/**
 * `SwapExercisePopover` after spec-21 T-2.7 — a thin adapter over the shared
 * `<EquipmentAwareSwapSheet>`.
 *
 * ⚠ This suite was REWRITTEN, not extended. The previous 18 tests all described
 * the deleted implementation: a full-screen Modal listing the LOCAL exercise
 * cache, narrowed by a client-side primary-muscle memo, with a select-then-Swap
 * two-step, a muscle-filter chip, a details drill-in and a 100-row display
 * ceiling. None of those exist any more — the list is `GET /exercises/substitutes`,
 * ranked and visibility-scoped server-side. Keeping them green would have needed
 * the old code kept alive behind the new one.
 *
 * What survives as behaviour worth pinning is here: the props CONTRACT with
 * `applyPickerSelection` (a single-element array of picker rows), the
 * no-duplicates rule, the Create route, and the cache-resolution guard — the last
 * being genuinely new, and the one that stops a tap silently doing nothing.
 * Everything about the list itself is tested against the shared sheet in
 * `EquipmentAwareSwapSheet/__tests__`.
 */

import { act, fireEvent, waitFor } from "@testing-library/react-native";
import React from "react";
import { useExerciseLibrary } from "@/ui/hooks/useExerciseLibrary";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Exercise } from "@/domain/models/exercise";
import type { SubstituteCandidate } from "@/domain/models/loadout";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { SwapExercisePopover } from "../SwapExercisePopover";
import { renderWithTheme } from "../../../../../../__tests__/test-utils";
import { holdCall } from "../../../../../../__tests__/holdCall";

/**
 * Same convention as every other heavy container suite here (ProfileContainer,
 * ExerciseListContainer, SubscriptionSelectionContainer…): these mount the real
 * Tamagui provider, a React Query client and gorhom sheet machinery per case,
 * and run alongside 459 other suites on a contended CI runner, where jest's 5 s
 * default is the wrong budget for this shape. See
 * `LoadoutFlowContainer.test.tsx` for the measurement that prompted it.
 */
jest.setTimeout(20_000);

const mockRouterPush = jest.fn();
jest.mock("expo-router", () => ({
  __esModule: true,
  router: { push: jest.fn(), back: jest.fn() },
  useRouter: () => ({ push: mockRouterPush, back: jest.fn() }),
}));

const buildExercise = (overrides: Partial<Exercise> = {}): Exercise => ({
  id: "ex-bench",
  name: "Bench Press",
  description: null,
  instructions: null,
  category: "strength",
  difficulty: "intermediate",
  primaryMuscleGroups: [],
  secondaryMuscleGroups: [],
  equipment: [],
  primaryMuscleGroupLabels: [],
  secondaryMuscleGroupLabels: [],
  equipmentLabels: [],
  videoUrl: null,
  thumbnailUrl: null,
  isCustom: false,
  createdBy: null,
  ...overrides,
});

const buildCandidate = (
  overrides: Partial<SubstituteCandidate> = {},
): SubstituteCandidate => ({
  id: "ex-incline",
  name: "Incline Press",
  category: "strength",
  difficultyLevel: "intermediate",
  thumbnailUrl: null,
  equipmentRequired: [],
  matchedOn: ["primary_muscles"],
  ...overrides,
});

function makeAdapters(
  storage: InMemoryStorageAdapter,
  api: InMemoryApiAdapter,
): Adapters {
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: "user-1",
    email: "u@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    signInWithEmail: jest.fn(),
    signUpWithEmail: jest.fn(),
    signInWithOAuth: jest.fn(),
    signOut: jest.fn(),
    getSession: jest.fn(async () => ok(session)),
    // Fired synchronously at registration rather than through a macrotask: a
    // deferred setState raced RTL's polling under CI load (PR-3 flake).
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    resetPassword: jest.fn(),
    refreshSession: jest.fn(),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  return {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
}

function renderPopover(
  api: InMemoryApiAdapter,
  storage: InMemoryStorageAdapter,
  props: Omit<
    Partial<React.ComponentProps<typeof SwapExercisePopover>>,
    "onSwap" | "onClose"
  > = {},
) {
  const onSwap = jest.fn();
  const onClose = jest.fn();
  const utils = renderWithTheme(
    <AdapterProvider adapters={makeAdapters(storage, api)}>
      <SwapExercisePopover
        visible
        onClose={onClose}
        onSwap={onSwap}
        forExerciseId="ex-bench"
        exerciseName="Bench Press"
        {...props}
      />
    </AdapterProvider>,
  );
  return { ...utils, onSwap, onClose };
}

describe("SwapExercisePopover (T-2.7 adapter)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouterPush.mockClear();
  });

  it("lists candidates from GET /exercises/substitutes, not the local cache", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    // Deliberately cached but NOT returned by the endpoint. The old picker read
    // the cache directly and would have listed this; the new one must not, or the
    // visibility scoping the endpoint exists to enforce is bypassed.
    storage.cacheExercises([
      buildExercise({ id: "ex-cached-only", name: "Cached Only" }),
    ]);
    api.substitutes = {
      best: [],
      others: [buildCandidate()],
      meta: { truncated: false },
    };

    const { findByTestId, queryByTestId } = renderPopover(api, storage);

    expect(await findByTestId("swap-others-ex-incline")).toBeTruthy();
    expect(queryByTestId("swap-others-ex-cached-only")).toBeNull();
  });

  it("sends NO equipment context — an in-session swap doesn't know the room", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const spy = jest.spyOn(api, "getExerciseSubstitutes");
    api.substitutes = {
      best: [],
      others: [buildCandidate()],
      meta: { truncated: false },
    };

    const { findByTestId } = renderPopover(api, storage);
    await findByTestId("swap-others-ex-incline");

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ forExerciseId: "ex-bench" }),
    );
    // Absent, not `[]`. `[]` would be a containment request against nothing —
    // the same outcome by accident rather than by contract.
    expect(spy.mock.calls[0]?.[0]).not.toHaveProperty("equipment");
  });

  it("fires onSwap with EXACTLY ONE picker row (the dispatcher's `rows` loop shape)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheExercises([
      buildExercise({ id: "ex-incline", name: "Incline Press" }),
    ]);
    api.substitutes = {
      best: [],
      others: [buildCandidate()],
      meta: { truncated: false },
    };

    const { findByTestId, onSwap } = renderPopover(api, storage);
    fireEvent.press(await findByTestId("swap-others-ex-incline"));

    await waitFor(() => expect(onSwap).toHaveBeenCalledTimes(1));
    const rows = onSwap.mock.calls[0][0];
    expect(rows).toHaveLength(1);
    // Snake-case picker-row shape, not the camelCase candidate — this is what
    // `AddExerciseList` / `resolvePickerExercise` consume.
    expect(rows[0]).toEqual(expect.objectContaining({ id: "ex-incline" }));
  });

  it("refreshes the exercise cache once, then retries, when the pick isn't cached", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    api.substitutes = {
      best: [],
      others: [buildCandidate()],
      meta: { truncated: false },
    };
    // The refresh is what makes the server-visible exercise resolvable.
    const refresh = jest
      .spyOn(api, "getExercises")
      .mockImplementation(async () => {
        storage.cacheExercises([
          buildExercise({ id: "ex-incline", name: "Incline Press" }),
        ]);
        return ok({
          data: [buildExercise({ id: "ex-incline", name: "Incline Press" })],
          hasMore: false,
          cursor: null,
        });
      });

    const { findByTestId, onSwap } = renderPopover(api, storage);
    fireEvent.press(await findByTestId("swap-others-ex-incline"));

    await waitFor(() => expect(onSwap).toHaveBeenCalledTimes(1));
    expect(refresh).toHaveBeenCalled();
  });

  it("closed while the pick is being looked up: nothing is swapped", async () => {
    const api = new InMemoryApiAdapter();
    api.substitutes = {
      best: [],
      others: [buildCandidate()],
      meta: { truncated: false },
    };
    const storage = new InMemoryStorageAdapter();
    const { findByTestId, onSwap, unmount } = renderPopover(api, storage);
    const row = await findByTestId("swap-others-ex-incline");
    const held = holdCall(api, "getExercises");
    fireEvent.press(row);
    expect(held.calls).toHaveLength(1);
    storage.cacheExercises([
      buildExercise({ id: "ex-incline", name: "Incline Press" }),
    ]);
    unmount();
    await held.release();
    expect(onSwap).not.toHaveBeenCalled();
  });

  it("shows an in-sheet message — and does NOT fire onSwap — when the retry still misses", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    api.substitutes = {
      best: [],
      others: [buildCandidate()],
      meta: { truncated: false },
    };
    jest
      .spyOn(api, "getExercises")
      .mockResolvedValue(ok({ data: [], hasMore: false, cursor: null }));

    const { findByTestId, onSwap } = renderPopover(api, storage);
    fireEvent.press(await findByTestId("swap-others-ex-incline"));

    expect(await findByTestId("swap-sheet-unavailable")).toBeTruthy();
    // The silent no-op this guard exists to prevent.
    expect(onSwap).not.toHaveBeenCalled();
  });

  it("disables every exercise already in the session (no-duplicates rule)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheExercises([
      buildExercise({ id: "ex-incline", name: "Incline Press" }),
    ]);
    api.substitutes = {
      best: [],
      others: [buildCandidate()],
      meta: { truncated: false },
    };

    const { findByTestId, onSwap } = renderPopover(api, storage, {
      existingExerciseIds: ["ex-incline"],
    });

    const row = await findByTestId("swap-others-ex-incline");
    expect(row.props.accessibilityState.disabled).toBe(true);
    fireEvent.press(row);
    expect(onSwap).not.toHaveBeenCalled();
  });

  it("Create closes the picker first, then routes to the real creator", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    api.substitutes = {
      best: [],
      others: [buildCandidate()],
      meta: { truncated: false },
    };

    const { findByTestId, onClose } = renderPopover(api, storage);
    fireEvent.press(await findByTestId("swap-sheet-create"));

    // Order matters: routing with the sheet still open stacks a full-screen
    // creator behind an open bottom sheet.
    expect(onClose).toHaveBeenCalled();
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/exercises/create");
  });

  it("clears a previous row's resolve error when the sheet reopens", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    api.substitutes = {
      best: [],
      others: [buildCandidate()],
      meta: { truncated: false },
    };
    jest
      .spyOn(api, "getExercises")
      .mockResolvedValue(ok({ data: [], hasMore: false, cursor: null }));

    const onSwap = jest.fn();
    const { findByTestId, queryByTestId, rerender } = renderWithTheme(
      <AdapterProvider adapters={makeAdapters(storage, api)}>
        <SwapExercisePopover
          visible
          onClose={jest.fn()}
          onSwap={onSwap}
          forExerciseId="ex-bench"
        />
      </AdapterProvider>,
    );
    fireEvent.press(await findByTestId("swap-others-ex-incline"));
    await findByTestId("swap-sheet-unavailable");

    // ⚠ This component NEVER unmounts — the active-session screen renders it
    // unconditionally and drives it by prop — so a sticky error would sit above
    // a perfectly good list on the next swap, naming an exercise the user never
    // touched.
    const close = (
      <AdapterProvider adapters={makeAdapters(storage, api)}>
        <SwapExercisePopover
          visible={false}
          onClose={jest.fn()}
          onSwap={onSwap}
          forExerciseId="ex-bench"
        />
      </AdapterProvider>
    );
    rerender(close);
    rerender(
      <AdapterProvider adapters={makeAdapters(storage, api)}>
        <SwapExercisePopover
          visible
          onClose={jest.fn()}
          onSwap={onSwap}
          forExerciseId="ex-other"
        />
      </AdapterProvider>,
    );

    await waitFor(() =>
      expect(queryByTestId("swap-sheet-unavailable")).toBeNull(),
    );
  });

  it("renders with only its required props (defaults applied)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    api.substitutes = {
      best: [],
      others: [buildCandidate()],
      meta: { truncated: false },
    };
    // No `forExerciseId`, `exerciseName` or `existingExerciseIds` — the call site
    // legitimately omits them when the source row has fallen out of the session.
    const { findByTestId } = renderWithTheme(
      <AdapterProvider adapters={makeAdapters(storage, api)}>
        <SwapExercisePopover visible onClose={jest.fn()} onSwap={jest.fn()} />
      </AdapterProvider>,
    );
    // Nothing to rank against → the empty state, not a full library dump.
    expect(await findByTestId("swap-sheet-empty")).toBeTruthy();
  });

  it("renders nothing before it has ever been opened", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const { queryByTestId } = renderPopover(api, storage, { visible: false });
    expect(queryByTestId("swap-picker-sheet")).toBeNull();
  });

  /**
   * The not-yet-synced group (see the file header's second ⚠ block).
   *
   * These re-express the three regression tests PR #340 added against the
   * cache-reading picker this component replaced. That fix and this rewrite
   * landed in parallel and collided on this file; deleting its tests with the
   * implementation would have quietly reopened the bug Brad reported live
   * (active workout → swap → Create → back → not in the list), because a
   * server-backed list cannot see a `local-…` row either.
   *
   * `local-` prefix, not `isCustom`: a custom exercise that HAS synced carries a
   * server id and is ranked by the endpoint like anything else. Keying on
   * `isCustom` would list it twice.
   */
  describe("exercises created on this device and not yet synced", () => {
    const localExercise = () =>
      buildExercise({
        id: "local-abc",
        name: "Cable Fly",
        isCustom: true,
        createdBy: "user-1",
      });

    it("lists one the endpoint cannot return yet", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      storage.saveCustomExercise(localExercise());
      api.substitutes = {
        best: [],
        others: [buildCandidate()],
        meta: { truncated: false },
      };

      const { findByTestId } = renderPopover(api, storage);

      expect(await findByTestId("swap-local-local-abc")).toBeTruthy();
      // Under its own heading, NOT folded into the ranked list — nothing ranked
      // it and it was never containment-checked.
      expect(await findByTestId("swap-others-ex-incline")).toBeTruthy();
    });

    it("picks one up while the sheet is open, via the storage change bus", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      api.substitutes = {
        best: [],
        others: [buildCandidate()],
        meta: { truncated: false },
      };

      const { findByTestId, queryByTestId } = renderPopover(api, storage);
      await findByTestId("swap-others-ex-incline");
      expect(queryByTestId("swap-local-local-abc")).toBeNull();

      // What `createExerciseCommand` does. In production SQLite's update hook
      // drives the bus; the in-memory double needs the write announced.
      act(() => {
        storage.saveCustomExercise(localExercise());
        storage.emitChange("cached_exercises");
      });

      expect(await findByTestId("swap-local-local-abc")).toBeTruthy();
    });

    it("picks one up while the sheet is open, via the library revision signal", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      api.substitutes = {
        best: [],
        others: [buildCandidate()],
        meta: { truncated: false },
      };

      const { findByTestId, queryByTestId } = renderPopover(api, storage);
      await findByTestId("swap-others-ex-incline");
      expect(queryByTestId("swap-local-local-abc")).toBeNull();

      storage.saveCustomExercise(localExercise());
      // The signal CreateExerciseContainer raises on a successful create. Both
      // paths are covered because they fire independently.
      act(() => {
        useExerciseLibrary.getState().markChanged();
      });

      expect(await findByTestId("swap-local-local-abc")).toBeTruthy();
    });

    it("can actually swap one in — appearing in the list is only half of it", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      storage.saveCustomExercise(localExercise());
      api.substitutes = { best: [], others: [], meta: { truncated: false } };
      // If the pick were resolved through the SERVER the retry would fire here
      // and still miss; the row is resolvable straight from the cache.
      const refresh = jest.spyOn(api, "getExercises");

      const { findByTestId, onSwap } = renderPopover(api, storage);
      fireEvent.press(await findByTestId("swap-local-local-abc"));

      await waitFor(() => expect(onSwap).toHaveBeenCalledTimes(1));
      expect(onSwap.mock.calls[0][0][0].id).toBe("local-abc");
      expect(refresh).not.toHaveBeenCalled();
    });

    it("does not read the exercise cache until the sheet has been opened once", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      storage.saveCustomExercise(localExercise());
      const read = jest.spyOn(storage, "getCachedExercises");

      // `ActiveSessionContainer` renders this unconditionally, so an ungated
      // read is a full `cached_exercises` scan with a JSON.parse per row (~2.3k
      // in production) on the session screen's first frame — for a sheet that
      // may never be opened. That is the shape #341 removed.
      renderPopover(api, storage, { visible: false });

      expect(read).not.toHaveBeenCalled();
    });

    it("keeps the group painted while the sheet slides shut", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      storage.saveCustomExercise(localExercise());
      api.substitutes = { best: [], others: [], meta: { truncated: false } };

      const { findByTestId, queryByTestId, rerender } = renderPopover(
        api,
        storage,
      );
      await findByTestId("swap-local-local-abc");

      // `BottomSheet` keeps children mounted through the close animation. With
      // no ranked rows — the unsynced-source case this group exists for — an
      // empty list on dismiss turns the whole sheet into "No alternatives found
      // for this exercise." on the way out.
      rerender(
        <AdapterProvider adapters={makeAdapters(storage, api)}>
          <SwapExercisePopover
            visible={false}
            onClose={jest.fn()}
            onSwap={jest.fn()}
            forExerciseId="ex-bench"
            exerciseName="Bench Press"
          />
        </AdapterProvider>,
      );

      expect(queryByTestId("swap-local-local-abc")).not.toBeNull();
    });

    it("does NOT list a synced cached exercise — that is the endpoint's job", async () => {
      const api = new InMemoryApiAdapter();
      const storage = new InMemoryStorageAdapter();
      // A server id: already synced, so the ranked lists own it. Listing it here
      // too would duplicate every custom exercise the user has ever made.
      storage.saveCustomExercise(
        buildExercise({ id: "ex-synced-custom", isCustom: true }),
      );
      api.substitutes = {
        best: [],
        others: [buildCandidate()],
        meta: { truncated: false },
      };

      const { findByTestId, queryByTestId } = renderPopover(api, storage);
      await findByTestId("swap-others-ex-incline");

      expect(queryByTestId("swap-local-ex-synced-custom")).toBeNull();
    });
  });
});
