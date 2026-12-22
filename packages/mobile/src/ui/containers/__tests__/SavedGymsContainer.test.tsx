import { act, fireEvent, waitFor } from "@testing-library/react-native";
import React from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { ReferenceEntry } from "@/domain/models/reference-list";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { SavedGymsContainer } from "@/ui/containers/SavedGymsContainer";
import { summariseKit } from "@/ui/presenters/loadout/SavedGymsPresenter";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../__tests__/test-utils";

/**
 * Same convention as every other heavy container suite here (ProfileContainer,
 * ExerciseListContainer, SubscriptionSelectionContainer…): these mount the real
 * Tamagui provider, a React Query client and gorhom sheet machinery per case,
 * and run alongside 459 other suites on a contended CI runner, where jest's 5 s
 * default is the wrong budget for this shape. See
 * `LoadoutFlowContainer.test.tsx` for the measurement that prompted it.
 */
jest.setTimeout(20_000);

const mockPush = jest.fn();
const mockFocus: { run: (() => void) | null } = { run: null };
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    __esModule: true,
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (effect: () => void) => {
      mockFocus.run = effect;
      useEffect(effect, [effect]);
    },
  };
});

const EQUIPMENT: ReferenceEntry[] = [
  {
    id: "eq-dumbbell",
    name: "dumbbells",
    displayName: "Dumbbells",
    category: "free_weights",
  },
  {
    id: "eq-barbell",
    name: "barbell",
    displayName: "Barbell",
    category: "free_weights",
  },
  { id: "eq-cable", name: "cable", displayName: "Cable", category: "cables" },
];

function makeAdapters(
  api: InMemoryApiAdapter,
  storage: InMemoryStorageAdapter,
): Adapters {
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: "user-1",
    email: "u@example.com",
    expiresAt: Date.now() + 60_000,
  };
  return {
    api,
    auth: {
      getSession: jest.fn(async () => ok(session)),
      onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
        cb(session);
        return () => {};
      }),
      getAccessToken: jest.fn(async () => "t"),
    } as unknown as Adapters["auth"],
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
}

function renderScreen(
  api: InMemoryApiAdapter,
  equipment: ReferenceEntry[] = EQUIPMENT,
) {
  const storage = new InMemoryStorageAdapter();
  storage.cacheReferenceList("equipment", equipment);
  storage.cacheReferenceList("muscle_groups", [
    { id: "mg-1", name: "chest", displayName: "Chest" },
  ]);
  storage.cacheReferenceList("categories", [
    { id: "cat-1", name: "strength", displayName: "Strength" },
  ]);
  return renderWithTheme(
    <AdapterProvider adapters={makeAdapters(api, storage)}>
      <SavedGymsContainer />
    </AdapterProvider>,
  );
}

function seedGym(api: InMemoryApiAdapter) {
  api.savedGyms = [
    {
      id: "gym-1",
      name: "Hotel gym",
      equipmentTypeIds: ["eq-dumbbell", "eq-cable"],
      createdAt: null,
      updatedAt: null,
    },
  ];
}

describe("SavedGymsContainer", () => {
  beforeEach(() => jest.clearAllMocks());

  it("shows the P loader while the first read is out", async () => {
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getSavedGyms").mockReturnValue(new Promise(() => {}));
    const { findByTestId, getByText, queryByTestId } = renderScreen(api);
    await findByTestId("saved-gyms-loading");
    getByText("Loading your gyms");
    expect(queryByTestId("saved-gyms-create")).toBeNull();
  });

  it("lists gyms with their kit, and a tap opens the editor", async () => {
    const api = new InMemoryApiAdapter();
    seedGym(api);
    const view = renderScreen(api);

    fireEvent.press(await view.findByTestId("saved-gym-gym-1"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/gyms/gym-1");
    view.getByText("Hotel gym");
    view.getByText("Dumbbells, cable");
    view.getByText(/Your gyms/);
    expect(rawTextOutsideText(view)).toEqual([]);
  });

  it("New gym opens the editor", async () => {
    const { findByTestId } = renderScreen(new InMemoryApiAdapter());
    fireEvent.press(await findByTestId("saved-gyms-create"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/gyms/new");
  });

  it("re-reads the list on the way back from the editor", async () => {
    const api = new InMemoryApiAdapter();
    seedGym(api);
    const spy = jest.spyOn(api, "getSavedGyms");
    const { findByTestId, findByText } = renderScreen(api);
    await findByTestId("saved-gym-gym-1");
    // Once on mount: the first focus must not read it again.
    expect(spy).toHaveBeenCalledTimes(1);

    api.savedGyms = [{ ...api.savedGyms[0], name: "Garage gym" }];
    act(() => mockFocus.run?.());
    await findByText("Garage gym");
  });

  it("shows an empty state, which now pitches rather than instructs", async () => {
    const api = new InMemoryApiAdapter();
    const { findByTestId, queryByText } = renderScreen(api);
    expect(await findByTestId("saved-gyms-empty")).toBeTruthy();
    // It used to instruct: go adapt a workout and tick "Save" — the only route
    // to a gym before AC-7.2a. With a create button on the same screen that
    // sends the user the long way round. (The intro line above still mentions
    // adapting, correctly — that is what gyms are FOR.)
    expect(queryByText(/tick/i)).toBeNull();
    expect(queryByText(/next time you adapt/i)).toBeNull();
  });

  it("surfaces a failed list read", async () => {
    const api = new InMemoryApiAdapter();
    jest
      .spyOn(api, "getSavedGyms")
      .mockResolvedValue(fail({ kind: "api", code: "network", message: "" }));
    const { findByTestId } = renderScreen(api);
    expect(await findByTestId("saved-gyms-error")).toBeTruthy();
  });

  it("refreshes the equipment list when the cached one predates `category`", async () => {
    const api = new InMemoryApiAdapter();
    seedGym(api);
    const spy = jest
      .spyOn(api, "getReferenceList")
      .mockResolvedValue(ok(EQUIPMENT));
    // No `category` KEY at all — a cache written before Loadout. Left alone, the
    // editor would put every chip under "Other" for up to 24h.
    renderScreen(api, [
      { id: "eq-dumbbell", name: "dumbbells", displayName: "Dumbbells" },
    ]);

    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls.map((call) => call[0])).toContain("equipment");
  });
});

describe("summariseKit", () => {
  const names = new Map([
    ["eq-1", "Barbell"],
    ["eq-2", "Dumbbells"],
    ["eq-3", "EZ bar"],
    ["eq-4", "TRX"],
    ["eq-5", "Cable machine"],
    ["eq-6", "Rower"],
  ]);

  it("lists five names as one sentence, keeping initialisms", () => {
    expect(summariseKit(["eq-1", "eq-2", "eq-3", "eq-4", "eq-5"], names)).toBe(
      "Barbell, dumbbells, EZ bar, TRX, cable machine",
    );
  });

  it("counts the rest", () => {
    expect(summariseKit([...names.keys()], names)).toMatch(
      /, cable machine \+1$/,
    );
  });

  it("falls back to a COUNT when no name resolves (reference cache not loaded)", () => {
    expect(summariseKit(["eq-x", "eq-y"], names)).toBe("2 items");
    expect(summariseKit(["eq-x"], names)).toBe("1 item");
  });

  it("reports zero items rather than an empty line", () => {
    expect(summariseKit([], names)).toBe("0 items");
  });
});
