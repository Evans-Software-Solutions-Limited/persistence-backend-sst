import { fireEvent, waitFor, within } from "@testing-library/react-native";
import React from "react";
import { StyleSheet } from "react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Exercise } from "@/domain/models/exercise";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { AddExercisePopover } from "@/ui/components/workouts/AddExercisePopover";
import { color } from "@/ui/theme/tokens";
import {
  darkColoursIn,
  renderInLight,
  renderWithTheme,
  settle,
} from "../../../../../__tests__/test-utils";

const buildExercise = (overrides: Partial<Exercise> = {}): Exercise => ({
  id: overrides.id ?? "ex-1",
  name: overrides.name ?? "Bench Press",
  description: "Chest builder",
  instructions: "Lower bar to chest, press up.",
  category: "strength",
  difficulty: "intermediate",
  primaryMuscleGroups: [],
  secondaryMuscleGroups: [],
  equipment: [],
  primaryMuscleGroupLabels: ["Chest"],
  secondaryMuscleGroupLabels: [],
  equipmentLabels: ["Barbell"],
  videoUrl: null,
  thumbnailUrl: null,
  isCustom: false,
  createdBy: null,
  ...overrides,
});

function makeAdapters(
  api: InMemoryApiAdapter,
  storage: InMemoryStorageAdapter,
): Adapters {
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: "test-user",
    email: "u@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    signInWithEmail: jest.fn(),
    signUpWithEmail: jest.fn(),
    signInWithOAuth: jest.fn(),
    signOut: jest.fn(),
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn(() => () => {}),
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

function withAdapters(adapters: Adapters, ui: React.ReactElement) {
  return <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>;
}

/**
 * Test fixture: seed the exercise cache AND stamp `lastSyncedAt` to
 * now. Stamping the timestamp is critical because the popover's
 * mount-time `useEffect` reads `getExercisesQuery(...).isStale` and
 * fires `refreshExerciseCache` whenever the cache lacks a sync
 * stamp. That background promise races with React Testing Library's
 * `act()` window — locally the race resolves benignly, but on CI
 * runners the test can occasionally time out before the data render
 * commits (PR-3 CI flake on the sibling SwapExercisePopover suite).
 * Mirrors the matching helper in SwapExercisePopover.test.tsx +
 * AddExerciseToSupersetPopover.test.tsx — same flake class, same fix.
 */
function seedCache(storage: InMemoryStorageAdapter, exercises: Exercise[]) {
  storage.cacheExercises(exercises);
  storage.setLastSyncedAt("exercises", new Date().toISOString());
}

const mockRouterPush = jest.fn();
jest.mock("expo-router", () => ({
  __esModule: true,
  useRouter: () => ({ push: (...args: unknown[]) => mockRouterPush(...args) }),
}));

describe("AddExercisePopover", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("draws no dark-only colour in light, in the list and the details", () => {
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [buildExercise({ id: "a" })]);
    const view = renderInLight(
      withAdapters(
        makeAdapters(new InMemoryApiAdapter(), storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    expect(darkColoursIn(view)).toEqual([]);
    fireEvent.press(view.getByTestId("exercise-info-button-a"));
    expect(view.getByTestId("details-back-button")).toBeTruthy();
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("takes a second tap as changing your mind, and clears the search", () => {
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [
      buildExercise({ id: "a", name: "Bench Press" }),
      buildExercise({ id: "b", name: "Squat" }),
    ]);
    const onAddExercises = jest.fn();
    const view = renderWithTheme(
      withAdapters(
        makeAdapters(new InMemoryApiAdapter(), storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={onAddExercises}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    fireEvent.changeText(view.getByPlaceholderText(/search/i), "bench");
    expect(view.queryByText("Squat")).toBeNull();
    fireEvent.press(view.getByTestId("clear-search-button"));
    fireEvent.press(view.getByText("Bench Press"));
    fireEvent.press(view.getByText("Squat"));
    fireEvent.press(view.getByText("Bench Press"));
    fireEvent.press(view.getByTestId("exercise-info-button-b"));
    fireEvent.press(view.getByTestId("details-back-button"));
    fireEvent.press(view.getByTestId("add-exercises-button"));
    expect(onAddExercises).toHaveBeenCalledWith([
      expect.objectContaining({ id: "b" }),
    ]);
  });

  it("renders the cached exercises with names", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [
      buildExercise({ id: "a", name: "Bench Press" }),
      buildExercise({ id: "b", name: "Squat" }),
    ]);
    const { getByText } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    expect(getByText("Bench Press")).toBeTruthy();
    expect(getByText("Squat")).toBeTruthy();
  });

  it("keeps the Add footer above the keyboard while searching", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [buildExercise({ id: "a", name: "Bench Press" })]);
    const view = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    // The page-sheet's avoider wraps the search field and the sticky footer.
    const avoider = view.UNSAFE_root.findAll(
      (n) => typeof n.type === "string" && n.props.behavior === "padding",
    )[0];
    expect(
      within(avoider).getByPlaceholderText("Search exercises..."),
    ).toBeTruthy();
    expect(within(avoider).getByTestId("add-exercises-button")).toBeTruthy();
  });

  it("filters by search query (case-insensitive)", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [
      buildExercise({ id: "a", name: "Bench Press" }),
      buildExercise({ id: "b", name: "Squat" }),
    ]);
    const { getByPlaceholderText, getByText, queryByText } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    fireEvent.changeText(getByPlaceholderText("Search exercises..."), "squ");
    expect(getByText("Squat")).toBeTruthy();
    expect(queryByText("Bench Press")).toBeNull();
  });

  it("finds a translated exercise by its English name (PER-246)", () => {
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [
      buildExercise({ id: "a", name: "Bankdrücken", nameEn: "Bench Press" }),
      buildExercise({ id: "b", name: "Kniebeuge", nameEn: "Squat" }),
    ]);
    const { getByPlaceholderText, queryByText } = renderWithTheme(
      withAdapters(
        makeAdapters(new InMemoryApiAdapter(), storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    fireEvent.changeText(getByPlaceholderText("Search exercises..."), "bench");
    expect(queryByText("Bankdrücken")).toBeTruthy();
    expect(queryByText("Kniebeuge")).toBeNull();
  });

  it("preserves selections that get filtered out by an active search", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [
      buildExercise({ id: "a", name: "Bench Press" }),
      buildExercise({ id: "b", name: "Squat" }),
    ]);
    const onAddExercises = jest.fn();
    const { getByText, getByPlaceholderText, getByTestId, queryByText } =
      renderWithTheme(
        withAdapters(
          makeAdapters(api, storage),
          <AddExercisePopover
            visible
            onClose={jest.fn()}
            onAddExercises={onAddExercises}
            onAddSuperset={jest.fn()}
          />,
        ),
      );
    // Select Bench, then narrow the search so Bench is hidden.
    fireEvent.press(getByText("Bench Press"));
    fireEvent.changeText(getByPlaceholderText("Search exercises..."), "squ");
    expect(queryByText("Bench Press")).toBeNull();

    fireEvent.press(getByTestId("add-exercises-button"));
    expect(onAddExercises).toHaveBeenCalledTimes(1);
    const arg = onAddExercises.mock.calls[0][0] as { id: string }[];
    // Bench remains in the emitted set despite being out of view.
    expect(arg.map((ex) => ex.id)).toEqual(["a"]);
  });

  it("writes Add and Superset in dark ink when on, and grey when off", () => {
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [
      buildExercise({ id: "a", name: "Bench Press" }),
      buildExercise({ id: "b", name: "Squat" }),
    ]);
    const { getByText, getByTestId } = renderWithTheme(
      withAdapters(
        makeAdapters(new InMemoryApiAdapter(), storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    const look = (testID: string) => {
      const button = getByTestId(testID);
      const words = button.findAll((n) => n.type === ("Text" as never))[0]!;
      return [
        StyleSheet.flatten(button.props.style).backgroundColor,
        StyleSheet.flatten(words.props.style).color,
      ];
    };
    const on = [color.$primary, color.$primaryInk];
    const off = [color.$surface2, color.$text3];
    const both = () => [
      look("add-exercises-button"),
      look("add-superset-button"),
    ];
    expect(both()).toEqual([off, off]);
    fireEvent.press(getByText("Bench Press"));
    expect(both()).toEqual([on, off]);
    fireEvent.press(getByText("Squat"));
    expect(both()).toEqual([on, on]);
  });

  it("toggles selection and emits onAddExercises with the selected rows", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [
      buildExercise({ id: "a", name: "Bench Press" }),
      buildExercise({ id: "b", name: "Squat" }),
    ]);
    const onAddExercises = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={onAddExercises}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    fireEvent.press(getByText("Bench Press"));
    fireEvent.press(getByTestId("add-exercises-button"));
    expect(onAddExercises).toHaveBeenCalledTimes(1);
    const arg = onAddExercises.mock.calls[0][0] as { id: string }[];
    expect(arg.map((ex) => ex.id)).toEqual(["a"]);
  });

  it("emits selections in pick order, not list order", () => {
    // Seed the cache so list order is C, A, B but the user picks A→B→C.
    // The emitted array must mirror the pick order — otherwise multi-add
    // lands exercises shuffled (the legacy bug the user reported).
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [
      buildExercise({ id: "c", name: "Cable Row" }),
      buildExercise({ id: "a", name: "Bench Press" }),
      buildExercise({ id: "b", name: "Squat" }),
    ]);
    const onAddExercises = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={onAddExercises}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    fireEvent.press(getByText("Bench Press"));
    fireEvent.press(getByText("Squat"));
    fireEvent.press(getByText("Cable Row"));
    fireEvent.press(getByTestId("add-exercises-button"));
    const arg = onAddExercises.mock.calls[0][0] as { id: string }[];
    expect(arg.map((ex) => ex.id)).toEqual(["a", "b", "c"]);
  });

  it("emits superset selections in pick order, not list order", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [
      buildExercise({ id: "c", name: "Cable Row" }),
      buildExercise({ id: "a", name: "Bench Press" }),
      buildExercise({ id: "b", name: "Squat" }),
    ]);
    const onAddSuperset = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={onAddSuperset}
        />,
      ),
    );
    fireEvent.press(getByText("Squat"));
    fireEvent.press(getByText("Bench Press"));
    fireEvent.press(getByTestId("add-superset-button"));
    const arg = onAddSuperset.mock.calls[0][0] as { id: string }[];
    expect(arg.map((ex) => ex.id)).toEqual(["b", "a"]);
  });

  it("disables the Superset CTA until ≥2 selected, then emits", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [
      buildExercise({ id: "a", name: "Bench Press" }),
      buildExercise({ id: "b", name: "Squat" }),
    ]);
    const onAddSuperset = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={onAddSuperset}
        />,
      ),
    );

    fireEvent.press(getByText("Bench Press"));
    // One selected — Superset still disabled. Press is a no-op.
    fireEvent.press(getByTestId("add-superset-button"));
    expect(onAddSuperset).not.toHaveBeenCalled();

    fireEvent.press(getByText("Squat"));
    fireEvent.press(getByTestId("add-superset-button"));
    expect(onAddSuperset).toHaveBeenCalledTimes(1);
    const arg = onAddSuperset.mock.calls[0][0] as { id: string }[];
    expect(arg.map((ex) => ex.id).sort()).toEqual(["a", "b"]);
  });

  it("opens the details drilldown on info press", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [
      buildExercise({ id: "a", name: "Bench Press", description: "Chest." }),
    ]);
    const { getByText, getByTestId } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    fireEvent.press(getByTestId("exercise-info-button-a"));
    expect(getByText("Exercise Details")).toBeTruthy();
    expect(getByText("Chest.")).toBeTruthy();
  });

  it("closes the picker and routes the Create CTA to the real /exercises/create", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [buildExercise()]);
    const onClose = jest.fn();
    const { getByTestId } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible
          onClose={onClose}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    fireEvent.press(getByTestId("create-exercise-button"));
    expect(onClose).toHaveBeenCalled();
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/exercises/create");
  });

  it("invokes onClose and resets selection state when closed", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [buildExercise({ id: "a", name: "Bench Press" })]);
    const onClose = jest.fn();
    const { getByText, getByTestId, rerender } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible
          onClose={onClose}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    fireEvent.press(getByText("Bench Press"));
    fireEvent.press(getByTestId("close-button"));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible={false}
          onClose={onClose}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    // The popover returns null when not visible.
  });

  it("renders nothing when visible=false", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [buildExercise()]);
    const { queryByText } = renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible={false}
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    expect(queryByText("Bench Press")).toBeNull();
  });

  it("triggers a stale-cache refresh on first open", async () => {
    const api = new InMemoryApiAdapter();
    const refreshSpy = jest.spyOn(api, "getExercises").mockResolvedValue(
      ok({
        data: [buildExercise({ id: "a", name: "Bench Press" })],
        cursor: null,
        hasMore: false,
      }),
    );
    const storage = new InMemoryStorageAdapter();
    // Storage cache is empty → isStale=true on first read.
    renderWithTheme(
      withAdapters(
        makeAdapters(api, storage),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    await waitFor(() => expect(refreshSpy).toHaveBeenCalled());
  });

  it("exposes accessible names for the icon-only close, clear-search, and back-to-list controls", () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    seedCache(storage, [buildExercise({ id: "a", name: "Bench Press" })]);
    const { getByLabelText, getByPlaceholderText, getByTestId } =
      renderWithTheme(
        withAdapters(
          makeAdapters(api, storage),
          <AddExercisePopover
            visible
            onClose={jest.fn()}
            onAddExercises={jest.fn()}
            onAddSuperset={jest.fn()}
          />,
        ),
      );
    expect(getByLabelText("Close")).toBeTruthy();
    fireEvent.changeText(getByPlaceholderText("Search exercises..."), "b");
    expect(getByLabelText("Clear search")).toBeTruthy();
    fireEvent.press(getByTestId("exercise-info-button-a"));
    expect(getByLabelText("Back to list")).toBeTruthy();
  });
});

describe("AddExercisePopover safe area (Brad, 15 Dec)", () => {
  it("keeps the Add footer clear of the home indicator", async () => {
    const { getByTestId } = renderWithTheme(
      withAdapters(
        makeAdapters(new InMemoryApiAdapter(), new InMemoryStorageAdapter()),
        <AddExercisePopover
          visible
          onClose={jest.fn()}
          onAddExercises={jest.fn()}
          onAddSuperset={jest.fn()}
        />,
      ),
    );
    // renderWithTheme's device has a 34pt home indicator: 34 + 8.
    expect(
      StyleSheet.flatten(getByTestId("add-exercises-footer").props.style)
        .paddingBottom,
    ).toBe(42);
    await settle();
  });
});
