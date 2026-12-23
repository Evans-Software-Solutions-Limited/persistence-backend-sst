import { act, fireEvent, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { ReferenceEntry } from "@/domain/models/reference-list";
import type { AuthSession } from "@/domain/ports/auth.port";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { EditGymContainer, NewGymContainer } from "../GymEditorContainer";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { settleDelay } from "../../../../__tests__/settle";

const mockRouter = {
  back: jest.fn(),
  replace: jest.fn(),
  push: jest.fn(),
  canGoBack: jest.fn(() => true),
};
const mockSetOptions = jest.fn();
const mockNavigation = { setOptions: mockSetOptions };
jest.mock("expo-router", () => ({
  __esModule: true,
  useRouter: () => mockRouter,
  useNavigation: () => mockNavigation,
  useLocalSearchParams: () => ({ id: "gym-1" }),
}));
const mockGate = {
  allowed: true,
  isResolved: true,
  upgradePriceMonthly: null,
  onUpgrade: jest.fn(),
  refetch: jest.fn(),
};
jest.mock("@/ui/hooks/useLoadoutGate", () => ({
  useLoadoutGate: () => mockGate,
}));
jest.mock("expo-camera", () => ({
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
}));
jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  manipulateAsync: jest.fn(async () => ({ base64: "B64", uri: "file://x" })),
}));
jest.mock("expo-image-picker", () => ({
  launchCameraAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: "file://gym.jpg", width: 800, height: 600 }],
  })),
  launchImageLibraryAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
}));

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
  { id: "eq-body", name: "bodyweight", displayName: null, category: null },
];

const gym = (id: string, name: string, equipmentTypeIds: string[]) => ({
  id,
  name,
  equipmentTypeIds,
  createdAt: null,
  updatedAt: null,
});

function setup(
  page: "new" | "edit",
  options: {
    online?: boolean;
    equipment?: ReferenceEntry[];
    gone?: boolean;
    failing?: boolean;
  } = {},
) {
  const api = new InMemoryApiAdapter();
  api.shouldFail = options.failing ?? false;
  if (page === "edit" && !options.gone)
    api.savedGyms = [
      gym("gym-1", "Hotel gym", ["eq-dumbbell"]),
      gym("gym-2", "Garage", ["eq-barbell"]),
    ];
  api.equipmentScanDraft = {
    detected: [
      {
        equipmentTypeId: "eq-barbell",
        name: "Barbell",
        confidence: 0.9,
        source: "model",
      },
      {
        equipmentTypeId: "eq-cable",
        name: "Cable",
        confidence: 0.9,
        source: "model",
      },
      {
        equipmentTypeId: "eq-body",
        name: "Bodyweight",
        confidence: 1,
        source: "injected",
      },
    ],
    unmatched: [],
    notes: null,
    modelId: "m",
  };
  const storage = new InMemoryStorageAdapter();
  storage.cacheReferenceList("equipment", options.equipment ?? EQUIPMENT);
  storage.cacheReferenceList("muscle_groups", [
    { id: "mg", name: "chest", displayName: "Chest" },
  ]);
  storage.cacheReferenceList("categories", [
    { id: "c", name: "strength", displayName: "Strength" },
  ]);
  const session = {
    accessToken: "t",
    refreshToken: "r",
    userId: "user-1",
    email: "u@example.com",
    expiresAt: Date.now() + 60_000,
  } as AuthSession;
  const adapters = {
    api,
    storage,
    auth: {
      getSession: jest.fn(async () => ok(session)),
      onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
        cb(session);
        return () => {};
      }),
      getAccessToken: jest.fn(async () => "t"),
    },
    netInfo: new InMemoryNetInfoAdapter(options.online ?? true),
    health: {},
    notifications: {},
  } as unknown as Adapters;
  const view = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      {page === "new" ? <NewGymContainer /> : <EditGymContainer />}
    </AdapterProvider>,
  );
  return { api, view };
}

describe("gym editor", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGate.allowed = true;
    mockGate.isResolved = true;
  });

  it("makes a gym by hand: pick, name, save, back to the list", async () => {
    const { api, view } = setup("new");
    fireEvent.press(await view.findByTestId("gym-start-pick"));
    view.getByText("Free weights");
    // Nothing picked: no count, and no saving a gym with nothing in it.
    const save = view.getByTestId("gym-form-save");
    expect(save.props.accessibilityState.disabled).toBe(true);
    view.getByText("Save gym");

    fireEvent.press(view.getByTestId("gym-form-equip-eq-barbell"));
    fireEvent.press(view.getByTestId("gym-form-equip-eq-cable"));
    view.getByText("Save gym · 2 items");
    fireEvent.press(view.getByTestId("gym-form-equip-eq-cable"));
    view.getByText("Save gym · 1 item");
    fireEvent.changeText(view.getByTestId("gym-form-name"), "  Garage  ");
    fireEvent.press(view.getByTestId("gym-form-save"));

    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    // Trimmed: names are compared on `lower(btrim(name))`.
    expect(api.savedGyms).toMatchObject([
      { name: "Garage", equipmentTypeIds: ["eq-barbell"] },
    ]);
    expect(rawTextOutsideText(view)).toEqual([]);
  });

  it("left while saving: doesn't leave the page opened next", async () => {
    const { api, view } = setup("new");
    fireEvent.press(await view.findByTestId("gym-start-pick"));
    fireEvent.press(view.getByTestId("gym-form-equip-eq-barbell"));
    fireEvent.changeText(view.getByTestId("gym-form-name"), "Garage");
    fireEvent.press(view.getByTestId("gym-form-save"));
    view.unmount();
    await settleDelay(50);
    expect(api.savedGyms).toHaveLength(1);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("asks for a name before calling the server", async () => {
    const { api, view } = setup("new");
    const create = jest.spyOn(api, "createSavedGym");
    fireEvent.press(await view.findByTestId("gym-start-pick"));
    fireEvent.press(view.getByTestId("gym-form-equip-eq-barbell"));
    fireEvent.changeText(view.getByTestId("gym-form-name"), "   ");
    fireEvent.press(view.getByTestId("gym-form-save"));
    await view.findByText("Give this gym a name.");
    expect(create).not.toHaveBeenCalled();
    // Typing clears it.
    fireEvent.changeText(view.getByTestId("gym-form-name"), "G");
    await waitFor(() =>
      expect(view.queryByTestId("gym-form-name-error")).toBeNull(),
    );
  });

  it("scans, drops what isn't there, and lands ticked in the form", async () => {
    const { api, view } = setup("new");
    fireEvent.press(await view.findByTestId("gym-start-scan"));
    fireEvent.press(await view.findByTestId("loadout-scan-capture-photo"));
    await view.findByTestId("gym-scan-result");
    view.getByText(/We found 3 things/);
    expect(view.getByLabelText("Your gym photo").props.source).toMatchObject({
      uri: "file://gym.jpg",
    });

    const cable = () => view.getByTestId("gym-scan-chip-eq-cable");
    fireEvent.press(cable());
    expect(cable().props.accessibilityState.checked).toBe(false);
    fireEvent.press(cable());
    expect(cable().props.accessibilityState.checked).toBe(true);
    fireEvent.press(cable());
    // Bodyweight is true of every room, so it can't be removed.
    expect(
      view.getByTestId("gym-scan-chip-eq-body").props.accessibilityState
        .disabled,
    ).toBe(true);
    expect(rawTextOutsideText(view)).toEqual([]);

    fireEvent.press(view.getByTestId("gym-scan-continue"));
    view.getByText("Save gym · 2 items");
    // A scan alone saves nothing.
    expect(api.savedGyms).toEqual([]);
    fireEvent.changeText(view.getByTestId("gym-form-name"), "Gym");
    fireEvent.press(view.getByTestId("gym-form-save"));
    await waitFor(() => expect(api.savedGyms).toHaveLength(1));
    expect(api.savedGyms[0].equipmentTypeIds).toEqual([
      "eq-barbell",
      "eq-body",
    ]);
  });

  it("says so when the photo shows nothing, and picking still works", async () => {
    const { api, view } = setup("new");
    api.equipmentScanDraft = {
      ...api.equipmentScanDraft!,
      detected: [],
    };
    fireEvent.press(await view.findByTestId("gym-start-scan"));
    fireEvent.press(await view.findByTestId("loadout-scan-capture-photo"));
    await view.findByTestId("gym-scan-empty");
    fireEvent.press(view.getByTestId("gym-scan-continue"));
    expect(view.getByTestId("gym-form")).toBeTruthy();
  });

  it("goes from a failed scan to picking by hand", async () => {
    const { api, view } = setup("new");
    jest
      .spyOn(api, "scanEquipment")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "", status: 503 }),
      );
    fireEvent.press(await view.findByTestId("gym-start-scan"));
    fireEvent.press(await view.findByTestId("loadout-scan-capture-photo"));
    await view.findByText("Scanning is unavailable right now");
    fireEvent.press(view.getByTestId("loadout-scan-error-manual"));
    expect(view.getByTestId("gym-form")).toBeTruthy();
  });

  it("hides the scan while offline; picking is always there", async () => {
    const { view } = setup("new", { online: false });
    await view.findByTestId("gym-start-pick");
    await waitFor(() =>
      expect(view.queryByTestId("gym-start-scan")).toBeNull(),
    );
  });

  it("back steps to the first page, then leaves; the swipe is off inside", async () => {
    const { view } = setup("new");
    fireEvent.press(await view.findByTestId("gym-start-pick"));
    expect(mockSetOptions).toHaveBeenLastCalledWith({ gestureEnabled: false });
    fireEvent.press(view.getByLabelText("Back"));
    expect(view.getByTestId("gym-start")).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(mockSetOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });
    fireEvent.press(view.getByLabelText("Back"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("goes to Train when there is nothing to go back to", async () => {
    mockRouter.canGoBack.mockReturnValueOnce(false);
    const { view } = setup("new");
    await view.findByTestId("gym-start");
    fireEvent.press(view.getByLabelText("Back"));
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/(tabs)/train");
  });

  it("edits a gym: filled in, and a scan adds to what is ticked", async () => {
    const { api, view } = setup("edit");
    expect((await view.findByTestId("gym-form-name")).props.value).toBe(
      "Hotel gym",
    );
    view.getByText("Setups adapted to this gym will offer a re-adapt.");
    fireEvent.press(view.getByTestId("gym-form-scan"));
    fireEvent.press(await view.findByTestId("loadout-scan-capture-photo"));
    fireEvent.press(await view.findByTestId("gym-scan-continue"));
    fireEvent.changeText(view.getByTestId("gym-form-name"), "Hotel");
    fireEvent.press(view.getByTestId("gym-form-save"));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(api.savedGyms[0]).toMatchObject({
      name: "Hotel",
      equipmentTypeIds: ["eq-dumbbell", "eq-barbell", "eq-cable", "eq-body"],
    });
    expect(ImagePicker.launchCameraAsync).toHaveBeenCalledTimes(1);
  });

  it("an edit, left while saving: doesn't leave the page opened next", async () => {
    const { view } = setup("edit");
    await view.findByTestId("gym-form-name");
    fireEvent.changeText(view.getByTestId("gym-form-name"), "Hotel");
    fireEvent.press(view.getByTestId("gym-form-save"));
    view.unmount();
    await settleDelay(50);

    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("puts a taken name (409) on the name, and keeps what was typed", async () => {
    const { view } = setup("edit");
    fireEvent.changeText(await view.findByTestId("gym-form-name"), "garage");
    fireEvent.press(view.getByTestId("gym-form-save"));
    await view.findByText("You already have a gym with that name.");
    expect(view.getByTestId("gym-form-name").props.value).toBe("garage");
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it.each([
    [422, "gym-form-name-error"],
    [500, "gym-form-error"],
  ])("shows a refused save (%i) where it belongs", async (status, testID) => {
    const { api, view } = setup("edit");
    jest
      .spyOn(api, "updateSavedGym")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "", status }),
      );
    await view.findByTestId("gym-form-name");
    fireEvent.press(view.getByTestId("gym-form-save"));
    await view.findByTestId(testID);
  });

  it("says what happens to workouts, then deletes", async () => {
    const { api, view } = setup("edit");
    fireEvent.press(await view.findByTestId("gym-form-delete"));
    view.getByText("Delete Hotel gym?");
    view.getByText(
      "Workouts you adapted to this gym stay, with the kit they were made with.",
    );
    view.getByText("Your original workouts don’t change.");
    const failed = jest
      .spyOn(api, "deleteSavedGym")
      .mockResolvedValueOnce(
        fail({ kind: "api", code: "network", message: "" }),
      );
    await act(async () => {
      fireEvent.press(view.getByTestId("gym-delete-confirm"));
    });
    await view.findByTestId("gym-delete-error");
    expect(mockRouter.back).not.toHaveBeenCalled();
    failed.mockRestore();

    await act(async () => {
      fireEvent.press(view.getByTestId("gym-delete-confirm"));
    });
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(api.savedGyms.map((g) => g.id)).toEqual(["gym-2"]);
  });

  it("says so when the gym is gone, and offers a retry when the read failed", async () => {
    const gone = setup("edit", { gone: true });
    await gone.view.findByText("This gym isn't in your list any more.");
    fireEvent.press(gone.view.getByLabelText(/back/i));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    gone.view.unmount();

    const { api, view } = setup("edit", { failing: true });
    await view.findByTestId("gym-editor-error");
    api.shouldFail = false;
    fireEvent.press(view.getByText(/^(try again|retry)$/i));
    await view.findByTestId("gym-form");
  });

  it("Cancel closes the delete sheet and keeps the gym", async () => {
    const { api, view } = setup("edit");
    await view.findByTestId("gym-form");
    fireEvent.press(view.getByText("Delete gym"));
    fireEvent.press(await view.findByText("Cancel"));
    await waitFor(() => expect(view.queryByText("Cancel")).toBeNull());
    expect(api.savedGyms.map((g) => g.id)).toContain("gym-1");
  });

  it("explains a missing equipment list and can fetch it again", async () => {
    const { api, view } = setup("new", {
      equipment: [],
      failing: true,
    });
    fireEvent.press(await view.findByTestId("gym-start-pick"));
    await view.findByTestId("gym-form-equip-empty");
    const read = jest.spyOn(api, "getReferenceList");
    fireEvent.press(view.getByTestId("gym-form-equip-retry"));
    await waitFor(() => expect(read).toHaveBeenCalled());
  });

  it("keeps the editor behind the Loadout gate", async () => {
    mockGate.allowed = false;
    const { api, view } = setup("edit");
    const read = jest.spyOn(api, "getSavedGyms");
    await view.findByTestId("gyms-locked");
    expect(view.queryByTestId("gym-form")).toBeNull();
    expect(read).not.toHaveBeenCalled();
    fireEvent.press(view.getByLabelText("Back"));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
