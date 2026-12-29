import {
  act,
  render,
  renderHook,
  waitFor,
} from "@testing-library/react-native";
import type { ReactNode } from "react";
import { ActionSheetIOS } from "react-native";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Food } from "@/domain/models/nutrition";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { localDayISO } from "@/shared/utils";
import { useFuelSheets, type SnapStart } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useSnapPhotoCapture } from "@/ui/hooks/useSnapPhotoCapture";
import type { SnapAISheetProps } from "@/ui/presenters/SnapAISheetPresenter";
import { SnapAISheetContainer } from "../SnapAISheetContainer";
import { settle, settleDelay } from "../../../../__tests__/test-utils";

const mockProbe: { last: SnapAISheetProps | null } = { last: null };

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
jest.mock("@/ui/presenters/SnapAISheetPresenter", () => {
  function MockSnapAISheetPresenter(props: SnapAISheetProps) {
    mockProbe.last = props;
    return null;
  }
  return { SnapAISheetPresenter: MockSnapAISheetPresenter };
});

jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: "jpeg" },
}));
jest.mock("@/lib/nativePermissionQueue", () => ({
  runNativePermissionRequest: (fn: () => Promise<unknown>) => fn(),
}));

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;
const manipulate = ImageManipulator.manipulateAsync as jest.Mock;

const PHOTO = { base64: "BASE64DATA", mediaType: "image/jpeg" } as const;
const PHOTO_START: SnapStart = { kind: "photo", photo: PHOTO };

// PER-266: where a quick-action log goes; the moves have their own tests.
const mockShowLoggedFood = jest.fn();
jest.mock("@/ui/navigation/showLogged", () => ({
  showLoggedFood: (...a: unknown[]) => mockShowLoggedFood(...a),
}));

const USER = "user-1";

/** The name of the meal the sheet will log into (PER-174). */
function pickedMealLabel() {
  const p = mockProbe.last;
  return p?.meals.find((m) => m.key === p.mealKey)?.label;
}

function makeAdapters(online = true) {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@b.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  return {
    storage,
    api,
    adapters: {
      api,
      auth,
      storage,
      health: {} as Adapters["health"],
      notifications: {} as Adapters["notifications"],
      netInfo: {
        isConnected: async () => online,
        subscribe: (cb: (c: boolean) => void) => {
          cb(online);
          return () => {};
        },
      } as unknown as Adapters["netInfo"],
    } as Adapters,
  };
}

function Wrapper({
  adapters,
  children,
}: {
  adapters: Adapters;
  children: ReactNode;
}) {
  return <AdapterProvider adapters={adapters}>{children}</AdapterProvider>;
}

function mount(online = true) {
  const made = makeAdapters(online);
  render(
    <Wrapper adapters={made.adapters}>
      <SnapAISheetContainer />
    </Wrapper>,
  );
  return made;
}

/** Answer the iOS action sheet with this button index. */
function answerSheet(index: number) {
  return jest
    .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
    .mockImplementation((_options, callback) => callback(index));
}

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

afterEach(() => jest.useRealTimers());

describe("SnapAISheetContainer", () => {
  beforeEach(() => {
    mockProbe.last = null;
    jest.clearAllMocks();
    jest.restoreAllMocks();
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: true,
    } as never);
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: true,
    } as never);
    picker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://captured.jpg", width: 4032, height: 3024 }],
    } as never);
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://library.jpg", width: 4032, height: 3024 }],
    } as never);
    manipulate.mockResolvedValue({
      uri: "file://manipulated.jpg",
      width: 1080,
      height: 810,
      base64: "BASE64DATA",
    });
    act(() =>
      useFuelSheets.setState({
        sheet: null,
        slot: "breakfast",
        date: localDayISO(),
        rev: 0,
        userMealId: null,
        snapStart: null,
      }),
    );
  });

  it("is hidden until opened via the store", () => {
    mount();
    expect(mockProbe.last?.visible).toBe(false);
  });

  it("one tap end to end: Take photo → camera → analysing → confirm, with the slot", async () => {
    const { adapters, api } = mount();
    let finish!: () => void;
    const real = api.estimateFromPhoto.bind(api);
    jest.spyOn(api, "estimateFromPhoto").mockImplementation(
      (input) =>
        new Promise((resolve) => {
          finish = () => void real(input).then(resolve);
        }),
    );
    answerSheet(0);
    const { result } = renderHook(() => useSnapPhotoCapture(), {
      wrapper: ({ children }) => (
        <Wrapper adapters={adapters}>{children}</Wrapper>
      ),
    });
    expect(mockProbe.last?.visible).toBe(false);

    await act(async () => {
      await result.current.start("lunch");
    });

    expect(picker.launchCameraAsync).toHaveBeenCalled();
    expect(manipulate).toHaveBeenCalledWith(
      "file://captured.jpg",
      [{ resize: { width: 1080 } }],
      expect.objectContaining({ compress: 0.7, base64: true }),
    );
    expect(mockProbe.last?.visible).toBe(true);
    expect(mockProbe.last?.stage).toBe("recognizing");
    expect(pickedMealLabel()).toBe("Lunch");

    await act(async () => {
      finish();
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    expect(api.estimateFromPhotoCalls).toEqual([
      { imageBase64: "BASE64DATA", mediaType: "image/jpeg", mealType: "lunch" },
    ]);
  });

  it("check-this foods start in the draft too (PER-175, N2b Log 3)", async () => {
    const { api } = mount();
    api.aiEstimate = {
      foods: [
        {
          name: "Chicken",
          quantity: 1,
          unit: "piece",
          estimatedGrams: 180,
          kcal: 300,
          proteinG: 56,
          carbsG: 0,
          fatG: 7,
          confidence: 0.94,
        },
        {
          name: "Olive oil",
          quantity: 1,
          unit: "tbsp",
          estimatedGrams: 5,
          kcal: 40,
          proteinG: 0,
          carbsG: 0,
          fatG: 4.5,
          confidence: 0.62,
        },
      ],
      overallConfidence: 0.78,
      notes: null,
    };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    expect(mockProbe.last?.items[0]?.on).toBe(true);
    expect(mockProbe.last?.items[1]?.on).toBe(true);
    expect(mockProbe.last?.totalKcal).toBe(340);
  });

  it("a failed estimate offers Retry, which re-sends the same photo without the camera", async () => {
    const { api } = mount();
    api.nextAiEstimateError = { status: 422, message: "ai_unreadable" };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START, "dinner"));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    expect(mockProbe.last?.errorMessage).toBe(
      "Couldn't read this photo — try Quick Add instead.",
    );

    api.nextAiEstimateError = null;
    const sheet = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
    await act(async () => {
      mockProbe.last!.onRetry();
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    expect(api.estimateFromPhotoCalls).toHaveLength(2);
    expect(api.estimateFromPhotoCalls[1]).toEqual(
      api.estimateFromPhotoCalls[0],
    );
    expect(api.estimateFromPhotoCalls[1]?.imageBase64).toBe("BASE64DATA");
    expect(sheet).not.toHaveBeenCalled();
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it("retry sends the meal slot picked after the failure", async () => {
    const { api } = mount();
    api.nextAiEstimateError = { status: 503, message: "ai_unavailable" };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START, "breakfast"));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    act(() =>
      mockProbe.last!.onMealChange(
        mockProbe.last!.meals.find((m) => m.label === "Snack")?.key ??
          "slot:snack",
      ),
    );
    api.nextAiEstimateError = null;
    await act(async () => {
      mockProbe.last!.onRetry();
    });
    expect(api.estimateFromPhotoCalls[1]?.mealType).toBe("snack");
  });

  it("shows the daily-limit copy on a 429 (not the generic unreadable copy)", async () => {
    const { api } = mount();
    api.nextAiEstimateError = { status: 429, message: "ai_daily_limit" };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    expect(mockProbe.last?.errorMessage).toContain("Daily AI limit reached");
  });

  it("a refused camera opens at the denied stage (no capture stage)", async () => {
    mount();
    act(() => useFuelSheets.getState().openSnap({ kind: "cameraDenied" }));
    expect(mockProbe.last?.visible).toBe(true);
    expect(mockProbe.last?.stage).toBe("permission");
    await settle();
  });

  it("denied stage: Enable camera asks again and opens the camera once allowed", async () => {
    const { api } = mount();
    act(() => useFuelSheets.getState().openSnap({ kind: "cameraDenied" }));
    await act(async () => {
      mockProbe.last!.onRequestPermission();
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    expect(picker.requestCameraPermissionsAsync).toHaveBeenCalled();
    expect(picker.launchCameraAsync).toHaveBeenCalled();
    expect(api.estimateFromPhotoCalls).toHaveLength(1);
  });

  it("denied stage: refused again stays on the denied stage", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
    } as never);
    const { api } = mount();
    act(() => useFuelSheets.getState().openSnap({ kind: "cameraDenied" }));
    await act(async () => {
      mockProbe.last!.onRequestPermission();
    });
    expect(mockProbe.last?.stage).toBe("permission");
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    expect(api.estimateFromPhotoCalls).toHaveLength(0);
  });

  it("denied stage: Choose from library instead picks and analyses", async () => {
    const { api } = mount();
    act(() => useFuelSheets.getState().openSnap({ kind: "cameraDenied" }));
    await act(async () => {
      mockProbe.last!.onPickFromLibrary();
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    expect(picker.launchImageLibraryAsync).toHaveBeenCalled();
    expect(api.estimateFromPhotoCalls).toHaveLength(1);
  });

  it("denied stage: a cancelled library pick stays put", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: true,
    } as never);
    const { api } = mount();
    act(() => useFuelSheets.getState().openSnap({ kind: "cameraDenied" }));
    await act(async () => {
      mockProbe.last!.onPickFromLibrary();
    });
    expect(mockProbe.last?.stage).toBe("permission");
    expect(api.estimateFromPhotoCalls).toHaveLength(0);
  });

  it("passes the live offline flag (the denied stage shows the offline copy)", async () => {
    mount(false);
    act(() => useFuelSheets.getState().openSnap({ kind: "cameraDenied" }));
    expect(mockProbe.last?.offline).toBe(true);
    await settle();
  });

  it("a camera that couldn't open shows the error; Retry re-offers the choice", async () => {
    const { api } = mount();
    act(() => useFuelSheets.getState().openSnap({ kind: "cameraUnavailable" }));
    expect(mockProbe.last?.stage).toBe("error");
    expect(mockProbe.last?.errorMessage).toBe(
      "Couldn't open the camera — try the photo library.",
    );
    const sheet = answerSheet(1);
    await act(async () => {
      mockProbe.last!.onRetry();
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(picker.launchImageLibraryAsync).toHaveBeenCalled();
    expect(api.estimateFromPhotoCalls).toHaveLength(1);
  });

  it("Choose another photo: the same choice over the sheet; the new photo is analysed", async () => {
    const { api } = mount();
    api.nextAiEstimateError = { status: 422, message: "ai_unreadable" };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    api.nextAiEstimateError = null;
    manipulate.mockResolvedValue({ uri: "file://m2.jpg", base64: "NEWPHOTO" });
    answerSheet(0);
    await act(async () => {
      mockProbe.last!.onChooseAnother();
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    expect(api.estimateFromPhotoCalls[1]?.imageBase64).toBe("NEWPHOTO");
  });

  it("Choose another photo: cancelling the choice or the camera stays on the error", async () => {
    const { api } = mount();
    api.nextAiEstimateError = { status: 422, message: "ai_unreadable" };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    answerSheet(2);
    await act(async () => {
      mockProbe.last!.onChooseAnother();
    });
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    picker.launchCameraAsync.mockResolvedValue({ canceled: true } as never);
    answerSheet(0);
    await act(async () => {
      mockProbe.last!.onChooseAnother();
    });
    expect(mockProbe.last?.stage).toBe("error");
    expect(useFuelSheets.getState().sheet).toBe("snap");
    expect(api.estimateFromPhotoCalls).toHaveLength(1);
  });

  it("Choose another photo: a refused camera shows the denied stage", async () => {
    const { api } = mount();
    api.nextAiEstimateError = { status: 422, message: "ai_unreadable" };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
    } as never);
    answerSheet(0);
    await act(async () => {
      mockProbe.last!.onChooseAnother();
    });
    expect(mockProbe.last?.stage).toBe("permission");
  });

  it("Choose another photo: a camera that can't open shows the camera error", async () => {
    const { api } = mount();
    api.nextAiEstimateError = { status: 422, message: "ai_unreadable" };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    picker.launchCameraAsync.mockRejectedValue(new Error("no camera"));
    answerSheet(0);
    await act(async () => {
      mockProbe.last!.onChooseAnother();
    });
    expect(mockProbe.last?.errorMessage).toBe(
      "Couldn't open the camera — try the photo library.",
    );
  });

  it("Choose another photo offline: no choice, camera or library — the offline copy", async () => {
    const { api } = mount(false);
    api.nextAiEstimateError = { status: 503, message: "ai_unavailable" };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    const sheet = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
    await act(async () => {
      mockProbe.last!.onChooseAnother();
    });
    expect(sheet).not.toHaveBeenCalled();
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(mockProbe.last?.stage).toBe("error");
    expect(mockProbe.last?.errorMessage).toBe(
      "Snap needs a connection — try Quick Add instead.",
    );
  });

  it("a second in-sheet tap while the choice is up is ignored", async () => {
    mount();
    act(() => useFuelSheets.getState().openSnap({ kind: "cameraDenied" }));
    act(() => {
      mockProbe.last!.onPickFromLibrary();
    });
    await act(async () => {
      mockProbe.last!.onRequestPermission();
    });
    expect(picker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(picker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
  });

  it("each open starts fresh: a new photo replaces the last session's state", async () => {
    const { api } = mount();
    api.nextAiEstimateError = { status: 422, message: "ai_unreadable" };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    act(() => useFuelSheets.getState().close());
    api.nextAiEstimateError = null;
    act(() => useFuelSheets.getState().openSnap(PHOTO_START, "lunch"));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    expect(mockProbe.last?.errorMessage).toBeNull();
    expect(pickedMealLabel()).toBe("Lunch");
  });

  it("editing grams recomputes the confirm total; 0 g drops the item", async () => {
    mount();
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    const initialKcal = mockProbe.last!.totalKcal;
    expect(initialKcal).toBeGreaterThan(0);

    act(() =>
      mockProbe.last!.onEditGrams(
        0,
        mockProbe.last!.items[0]!.estimatedGrams / 2,
      ),
    );
    await waitFor(() =>
      expect(mockProbe.last?.totalKcal).toBeLessThan(initialKcal),
    );

    act(() => mockProbe.last!.onEditGrams(0, 0));
    await waitFor(() => expect(mockProbe.last?.totalKcal).toBe(0));
    expect(mockProbe.last?.items[0]?.on).toBe(false);
  });

  describe("Add missing (PER-175)", () => {
    const OATS: Food = {
      id: "f-oats",
      name: "Oatmeal",
      brand: null,
      barcode: "1",
      kcal: 300,
      proteinG: 10,
      carbsG: 50,
      fatG: 5,
      servingSize: 100,
      servingUnit: "g",
      servingQuantity: 40,
      source: "user",
      createdBy: USER,
    };

    it("opens search, and a picked food joins the draft and logs with it", async () => {
      const { api, storage } = mount();
      api.foods = [OATS];
      act(() => useFuelSheets.getState().openSnap(PHOTO_START, "dinner"));
      await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));

      act(() => mockProbe.last!.onAddMissing());
      expect(mockProbe.last?.stage).toBe("search");
      expect(mockProbe.last?.query).toBe("");
      act(() => mockProbe.last!.onQueryChange("oat"));
      await waitFor(() =>
        expect(mockProbe.last?.results.map((f) => f.id)).toEqual(["f-oats"]),
      );

      act(() => mockProbe.last!.onPickFood(mockProbe.last!.results[0]!));
      expect(mockProbe.last?.stage).toBe("confirm");
      expect(mockProbe.last?.items).toHaveLength(2);
      expect(mockProbe.last?.items[1]).toMatchObject({
        name: "Oatmeal",
        foodId: "f-oats",
        estimatedGrams: 40,
        kcal: 120,
      });
      // A food added from search is already the user's pick: no fix.
      act(() => mockProbe.last!.onFixFood(1));
      expect(mockProbe.last?.stage).toBe("confirm");
      expect(mockProbe.last?.totalKcal).toBe(420);

      await act(async () => {
        await mockProbe.last!.onConfirm();
      });
      const dinner = storage.getCachedFuelToday(USER, localDayISO())
        ?.entriesBySlot.dinner;
      expect(dinner).toHaveLength(2);
      expect(dinner?.find((e) => e.foodId === "f-oats")).toMatchObject({
        servings: 0.4,
        aiEstimated: false,
      });
    });

    it("back from search keeps the draft as it was", async () => {
      mount();
      act(() => useFuelSheets.getState().openSnap(PHOTO_START));
      await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
      act(() => mockProbe.last!.onAddMissing());
      act(() => mockProbe.last!.onCloseSearch());
      expect(mockProbe.last?.stage).toBe("confirm");
      expect(mockProbe.last?.items).toHaveLength(1);
    });
  });

  it.each([
    [true, 1],
    [false, 0],
  ])(
    "after confirm, goes to Fuel only if it started in quick actions: %s (PER-266)",
    async (fromQuickActions, moves) => {
      mockShowLoggedFood.mockClear();
      mount();
      act(() =>
        useFuelSheets
          .getState()
          .openSnap(PHOTO_START, "dinner", null, fromQuickActions),
      );
      await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
      await act(async () => {
        await mockProbe.last!.onConfirm();
      });
      expect(mockShowLoggedFood).toHaveBeenCalledTimes(moves);
      if (moves) {
        expect(mockShowLoggedFood).toHaveBeenCalledWith(
          expect.objectContaining({ mealSlot: "dinner" }),
          localDayISO(),
        );
      }
    },
  );

  it("confirm logs kept items, notifies mutation, and auto-closes after the added affirmation", async () => {
    const { storage } = mount();
    act(() => useFuelSheets.getState().openSnap(PHOTO_START, "dinner"));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));

    jest.useFakeTimers();
    await act(async () => {
      await mockProbe.last!.onConfirm();
    });
    expect(mockProbe.last?.stage).toBe("added");
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.dinner
        .length,
    ).toBe(1);
    expect(useFuelSheets.getState().rev).toBe(1);

    act(() => jest.advanceTimersByTime(900));
    expect(useFuelSheets.getState().sheet).toBeNull();
    expect(useFuelSheets.getState().snapStart).toBeNull();
    jest.useRealTimers();
  });

  it("confirm with nothing kept does not close the sheet", async () => {
    mount();
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    act(() => mockProbe.last!.onEditGrams(0, 0)); // the only item to 0 g
    await act(async () => {
      await mockProbe.last!.onConfirm();
    });
    expect(mockProbe.last?.stage).toBe("confirm");
    expect(useFuelSheets.getState().sheet).toBe("snap");
  });

  it("a genuine dismiss clears the store", async () => {
    mount();
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    act(() => mockProbe.last!.onClose());
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("onClose is a no-op while already hidden (handoff guard)", async () => {
    mount();
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    act(() => mockProbe.last!.onClose());
    expect(useFuelSheets.getState().sheet).toBe("quickAdd");
    await settle();
  });

  describe("late estimates (Inspector Brad, #608)", () => {
    /** Each estimate call waits until the test resolves it. */
    function deferEstimates(api: InMemoryApiAdapter) {
      const pending: (() => Promise<void>)[] = [];
      const real = api.estimateFromPhoto.bind(api);
      jest.spyOn(api, "estimateFromPhoto").mockImplementation(
        (input) =>
          new Promise((resolve) => {
            pending.push(() => real(input).then(resolve));
          }),
      );
      return pending;
    }
    const PHOTO_B: SnapStart = {
      kind: "photo",
      photo: { base64: "PHOTO_B", mediaType: "image/jpeg" },
    };

    it("photo A's estimate arriving after a reopen with photo B is dropped", async () => {
      const { api } = mount();
      const pending = deferEstimates(api);
      act(() => useFuelSheets.getState().openSnap(PHOTO_START));
      expect(mockProbe.last?.stage).toBe("recognizing");
      act(() => useFuelSheets.getState().close());
      act(() => useFuelSheets.getState().openSnap(PHOTO_B));
      expect(pending).toHaveLength(2);

      // A answers late, with a different food.
      api.aiEstimate = {
        ...api.aiEstimate,
        foods: [{ ...api.aiEstimate.foods[0]!, name: "Photo A food" }],
      };
      await act(async () => {
        await pending[0]!();
      });
      expect(mockProbe.last?.stage).toBe("recognizing");
      expect(mockProbe.last?.items).toEqual([]);

      api.aiEstimate = {
        ...api.aiEstimate,
        foods: [{ ...api.aiEstimate.foods[0]!, name: "Photo B food" }],
      };
      await act(async () => {
        await pending[1]!();
      });
      expect(mockProbe.last?.stage).toBe("confirm");
      expect(mockProbe.last?.items.map((i) => i.name)).toEqual([
        "Photo B food",
      ]);
    });

    it("a late estimate never overrides a reopen at the denied stage", async () => {
      const { api } = mount();
      const pending = deferEstimates(api);
      act(() => useFuelSheets.getState().openSnap(PHOTO_START));
      act(() => useFuelSheets.getState().close());
      act(() => useFuelSheets.getState().openSnap({ kind: "cameraDenied" }));
      await act(async () => {
        await pending[0]!();
      });
      expect(mockProbe.last?.stage).toBe("permission");
      expect(mockProbe.last?.items).toEqual([]);
    });

    it("a late failure never overrides a reopen at the camera error", async () => {
      const { api } = mount();
      const pending = deferEstimates(api);
      act(() => useFuelSheets.getState().openSnap(PHOTO_START));
      act(() => useFuelSheets.getState().close());
      act(() =>
        useFuelSheets.getState().openSnap({ kind: "cameraUnavailable" }),
      );
      api.nextAiEstimateError = { status: 429, message: "ai_daily_limit" };
      await act(async () => {
        await pending[0]!();
      });
      expect(mockProbe.last?.errorMessage).toBe(
        "Couldn't open the camera — try the photo library.",
      );
    });

    it("a newer estimate call supersedes an earlier one in the same open", async () => {
      const { api } = mount();
      const pending = deferEstimates(api);
      act(() => useFuelSheets.getState().openSnap(PHOTO_START));
      // Choose another photo while the first is still recognising.
      manipulate.mockResolvedValue({ uri: "file://m2.jpg", base64: "NEW" });
      answerSheet(1);
      await act(async () => {
        mockProbe.last!.onChooseAnother();
      });
      expect(pending).toHaveLength(2);
      api.nextAiEstimateError = { status: 422, message: "ai_unreadable" };
      await act(async () => {
        await pending[0]!();
      });
      expect(mockProbe.last?.stage).toBe("recognizing");
      api.nextAiEstimateError = null;
      await act(async () => {
        await pending[1]!();
      });
      expect(mockProbe.last?.stage).toBe("confirm");
    });
  });

  describe("unreadable photos (Inspector Brad, #608)", () => {
    it("opens at the error with the unreadable copy; Retry offers the choice again", async () => {
      const { api } = mount();
      act(() => useFuelSheets.getState().openSnap({ kind: "photoUnreadable" }));
      expect(mockProbe.last?.stage).toBe("error");
      expect(mockProbe.last?.errorMessage).toBe(
        "Couldn't read this photo — try another one.",
      );
      const sheet = answerSheet(1);
      await act(async () => {
        mockProbe.last!.onRetry();
      });
      expect(sheet).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
      expect(api.estimateFromPhotoCalls).toHaveLength(1);
    });

    it("a downscale that throws inside the sheet shows the error, not an unhandled rejection", async () => {
      mount();
      act(() => useFuelSheets.getState().openSnap({ kind: "cameraDenied" }));
      manipulate.mockRejectedValue(new Error("out of memory"));
      await act(async () => {
        mockProbe.last!.onPickFromLibrary();
      });
      expect(mockProbe.last?.stage).toBe("error");
      expect(mockProbe.last?.errorMessage).toBe(
        "Couldn't read this photo — try another one.",
      );
    });
  });

  it("an open with no start shows the denied stage rather than an empty sheet", async () => {
    mount();
    act(() => useFuelSheets.setState({ sheet: "snap", snapStart: null }));
    expect(mockProbe.last?.stage).toBe("permission");
    await settle();
  });
});

// PER-174 (canvas N2b): the photo on the sheet, and Your meals.
describe("SnapAISheetContainer — photo and Your meals (PER-174)", () => {
  const MEAL = (id: string, name: string, slot: "breakfast" | "snack") => ({
    id,
    name,
    logSlot: slot,
    sortOrder: id === "m1" ? 0 : 3,
    defaultKey: id === "m1" ? slot : null,
    clientRequestId: null,
    archivedAt: null,
    updatedAt: "2026-12-01T00:00:00Z",
  });

  it("shows the photo being read, at its size, and clears it on close", async () => {
    mount();
    act(() =>
      useFuelSheets.getState().openSnap({
        kind: "photo",
        photo: { ...PHOTO, width: 1080, height: 810 },
      }),
    );
    expect(mockProbe.last?.photo).toEqual({
      uri: "data:image/jpeg;base64,BASE64DATA",
      width: 1080,
      height: 810,
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    act(() => useFuelSheets.getState().close());
    act(() => useFuelSheets.getState().openSnap({ kind: "cameraDenied" }));
    expect(mockProbe.last?.photo).toBeNull();
  });

  it("opens on the meal it was aimed at and logs into the meal picked", async () => {
    const { storage, api } = mount();
    api.userMeals = [
      MEAL("m1", "Breakfast", "breakfast"),
      MEAL("m4", "Meal 4", "snack"),
    ];
    act(() => useFuelSheets.getState().openSnap(PHOTO_START, "breakfast"));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    await waitFor(() =>
      expect(mockProbe.last?.meals.map((m) => m.label)).toEqual([
        "Breakfast",
        "Meal 4",
      ]),
    );
    expect(mockProbe.last?.mealKey).toBe("m1");

    act(() => mockProbe.last!.onMealChange("m4"));
    expect(mockProbe.last?.mealKey).toBe("m4");
    await act(async () => {
      mockProbe.last!.onConfirm();
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("added"));
    const snack =
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.snack ??
      [];
    expect(snack.length).toBeGreaterThan(0);
    expect(snack.every((e) => e.userMealId === "m4")).toBe(true);
  });
});

// Brad's staging feedback, 15 Dec.
describe("SnapAISheetContainer — Brad, 15 Dec", () => {
  const STEAK: Food = {
    id: "f-steak",
    name: "Sirloin steak, grilled",
    brand: null,
    barcode: null,
    kcal: 200,
    proteinG: 30,
    carbsG: 0,
    fatG: 9,
    servingSize: 100,
    servingUnit: "g",
    servingQuantity: null,
    source: "usda",
    createdBy: null,
  };
  const TWO_FOODS = {
    foods: [
      {
        name: "Grilled steak (medium-rare, sliced against the grain)",
        quantity: 2,
        unit: "slice",
        estimatedGrams: 120,
        kcal: 300,
        proteinG: 30,
        carbsG: 0,
        fatG: 20,
        confidence: 0.65,
        box: { x: 0.1, y: 0.2, width: 0.3, height: 0.3 },
      },
      {
        name: "Rice",
        quantity: 150,
        unit: "g",
        estimatedGrams: 150,
        kcal: 200,
        proteinG: 4,
        carbsG: 44,
        fatG: 0,
        confidence: 0.9,
      },
    ],
    overallConfidence: 0.8,
    notes: null,
  };

  beforeEach(() => {
    mockProbe.last = null;
    jest.clearAllMocks();
    jest.restoreAllMocks();
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: true,
    } as never);
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: true,
    } as never);
    picker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://captured.jpg", width: 4032, height: 3024 }],
    } as never);
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://library.jpg", width: 4032, height: 3024 }],
    } as never);
    manipulate.mockResolvedValue({
      uri: "file://manipulated.jpg",
      width: 1080,
      height: 810,
      base64: "BASE64DATA",
    });
    act(() =>
      useFuelSheets.setState({
        sheet: null,
        slot: "breakfast",
        date: localDayISO(),
        rev: 0,
        userMealId: null,
        snapStart: null,
      }),
    );
  });

  async function openReview(api: { aiEstimate: unknown }, slot = "dinner") {
    api.aiEstimate = TWO_FOODS;
    act(() =>
      useFuelSheets
        .getState()
        .openSnap(PHOTO_START, slot as "dinner" | "lunch"),
    );
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
  }

  it("the analysing state, with the picked photo, shows before the slow downscale resolves", async () => {
    const { adapters } = mount();
    let finish!: (v: unknown) => void;
    manipulate.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    answerSheet(1);
    const { result } = renderHook(() => useSnapPhotoCapture(), {
      wrapper: ({ children }) => (
        <Wrapper adapters={adapters}>{children}</Wrapper>
      ),
    });
    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.start("lunch");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    // The downscale hasn't finished, yet the sheet is up and reading.
    expect(mockProbe.last?.visible).toBe(true);
    expect(mockProbe.last?.stage).toBe("recognizing");
    expect(mockProbe.last?.photo).toEqual({
      uri: "file://library.jpg",
      width: 4032,
      height: 3024,
    });
    await act(async () => {
      finish({
        uri: "file://m.jpg",
        width: 1080,
        height: 810,
        base64: "BASE64DATA",
      });
      await pending;
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    expect(mockProbe.last?.photo?.uri).toBe(
      "data:image/jpeg;base64,BASE64DATA",
    );
  });

  it("an in-sheet photo shows the analysing state before its downscale resolves", async () => {
    const { api } = mount();
    api.nextAiEstimateError = { status: 422, message: "ai_unreadable" };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    api.nextAiEstimateError = null;
    let finish!: (v: unknown) => void;
    manipulate.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    answerSheet(1);
    await act(async () => {
      mockProbe.last!.onChooseAnother();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockProbe.last?.stage).toBe("recognizing");
    expect(mockProbe.last?.photo?.uri).toBe("file://library.jpg");
    expect(mockProbe.last?.errorMessage).toBeNull();
    await act(async () => {
      finish({ uri: "file://m.jpg", base64: "NEW" });
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    expect(api.estimateFromPhotoCalls[1]?.imageBase64).toBe("NEW");
  });

  it("an in-sheet photo is not sent to the AI when the sheet closed during its downscale", async () => {
    const { api } = mount();
    api.nextAiEstimateError = { status: 422, message: "ai_unreadable" };
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    api.nextAiEstimateError = null;
    let finish!: (v: unknown) => void;
    manipulate.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    answerSheet(1);
    await act(async () => {
      mockProbe.last!.onChooseAnother();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockProbe.last?.stage).toBe("recognizing");
    act(() => useFuelSheets.getState().close());
    await act(async () => {
      finish({ uri: "file://m.jpg", base64: "NEW" });
      await Promise.resolve();
    });
    expect(api.estimateFromPhotoCalls).toHaveLength(1);
  });

  it("unticking a food drops it from the total and the log", async () => {
    const { api, storage } = mount();
    await openReview(api);
    expect(mockProbe.last?.totalKcal).toBe(500);
    act(() => mockProbe.last!.onToggle(0));
    expect(mockProbe.last?.items[0]).toMatchObject({ off: true, on: false });
    expect(mockProbe.last?.totalKcal).toBe(200);
    await act(async () => {
      await mockProbe.last!.onConfirm();
    });
    const dinner = storage.getCachedFuelToday(USER, localDayISO())
      ?.entriesBySlot.dinner;
    expect(dinner).toHaveLength(1);
    expect(dinner?.[0]?.customName).toBe("Rice");
  });

  it("the amount pill opens the editor; units, quick choices and a live preview; Done updates the row", async () => {
    const { api } = mount();
    await openReview(api);
    act(() => mockProbe.last!.onOpenAmount(0));
    expect(mockProbe.last?.stage).toBe("amount");
    let ed = mockProbe.last!.amountEditor!;
    expect(ed.name).toBe(
      "Grilled steak (medium-rare, sliced against the grain)",
    );
    expect(ed.text).toBe("120");
    expect(ed.units).toEqual([
      { key: "base", label: "g", perUnit: 1 },
      { key: "serving", label: "slice", perUnit: 60 },
    ]);
    expect(ed.macros.kcal).toBe(300);
    expect(ed.choices.find((c) => c.on)?.value).toBe(1);

    act(() => ed.onChangeText("240"));
    ed = mockProbe.last!.amountEditor!;
    expect(ed.macros).toEqual({ kcal: 600, proteinG: 60, carbsG: 0, fatG: 40 });
    expect(ed.choices.find((c) => c.on)?.value).toBe(2);
    // Live preview only: the row is unchanged until Done.
    expect(mockProbe.last?.items[0]?.kcal).toBe(300);

    act(() => ed.onSelectUnit("serving"));
    ed = mockProbe.last!.amountEditor!;
    expect(ed.unitKey).toBe("serving");
    expect(ed.text).toBe("4");
    act(() => ed.onPickChoice(0.5));
    ed = mockProbe.last!.amountEditor!;
    expect(ed.text).toBe("1");
    expect(ed.macros.kcal).toBe(150);

    act(() => ed.onChangeText(""));
    expect(mockProbe.last!.amountEditor!.canDone).toBe(false);
    act(() => mockProbe.last!.amountEditor!.onChangeText("3"));
    act(() => mockProbe.last!.amountEditor!.onDone());
    expect(mockProbe.last?.stage).toBe("confirm");
    expect(mockProbe.last?.amountEditor).toBeNull();
    expect(mockProbe.last?.items[0]).toMatchObject({
      estimatedGrams: 180,
      kcal: 450,
    });
    expect(mockProbe.last?.totalKcal).toBe(650);
  });

  it("back from the amount editor leaves the row as it was", async () => {
    const { api } = mount();
    await openReview(api);
    act(() => mockProbe.last!.onOpenAmount(1));
    act(() => mockProbe.last!.amountEditor!.onChangeText("10"));
    act(() => mockProbe.last!.amountEditor!.onCancel());
    expect(mockProbe.last?.stage).toBe("confirm");
    expect(mockProbe.last?.items[1]?.kcal).toBe(200);
    // An out-of-range row opens nothing.
    act(() => mockProbe.last!.onOpenAmount(9));
    expect(mockProbe.last?.stage).toBe("confirm");
  });

  it("an empty amount on Done changes nothing", async () => {
    const { api } = mount();
    await openReview(api);
    act(() => mockProbe.last!.onOpenAmount(1));
    act(() => mockProbe.last!.amountEditor!.onChangeText(""));
    act(() => mockProbe.last!.amountEditor!.onDone());
    expect(mockProbe.last?.items[1]?.kcal).toBe(200);
  });

  it("tapping a name opens an empty box; a picked food replaces the row and logs as that food", async () => {
    const { api, storage } = mount();
    api.foods = [STEAK];
    await openReview(api);
    act(() => mockProbe.last!.onFixFood(0));
    expect(mockProbe.last?.stage).toBe("fix");
    expect(mockProbe.last?.query).toBe("");
    expect(mockProbe.last?.fixName).toBe(
      "Grilled steak (medium-rare, sliced against the grain)",
    );
    expect(mockProbe.last?.fixReplaced).toBe(false);
    act(() => mockProbe.last!.onQueryChange("steak"));
    await waitFor(() =>
      expect(mockProbe.last?.results.map((f) => f.id)).toEqual(["f-steak"]),
    );
    act(() => mockProbe.last!.onPickFood(mockProbe.last!.results[0]!));
    expect(mockProbe.last?.stage).toBe("confirm");
    expect(mockProbe.last?.items).toHaveLength(2);
    expect(mockProbe.last?.items[0]).toMatchObject({
      name: "Sirloin steak, grilled",
      foodId: "f-steak",
      estimatedGrams: 120,
      kcal: 240,
      box: TWO_FOODS.foods[0]!.box,
    });
    expect(mockProbe.last?.items[0]?.aiOriginal?.name).toBe(
      "Grilled steak (medium-rare, sliced against the grain)",
    );

    await act(async () => {
      await mockProbe.last!.onConfirm();
    });
    const dinner = storage.getCachedFuelToday(USER, localDayISO())
      ?.entriesBySlot.dinner;
    expect(dinner?.find((e) => e.foodId === "f-steak")).toMatchObject({
      servings: 1.2,
      aiEstimated: false,
    });
  });

  it("fixing a corrected row again offers to go back to the AI estimate", async () => {
    jest.useFakeTimers();
    const { api } = mount();
    api.foods = [STEAK];
    await openReview(api);
    act(() => mockProbe.last!.onFixFood(0));
    act(() => mockProbe.last!.onPickFood(STEAK));
    act(() => mockProbe.last!.onFixFood(0));
    expect(mockProbe.last?.query).toBe("");
    expect(mockProbe.last?.fixReplaced).toBe(true);
    act(() => mockProbe.last!.onKeepAi());
    expect(mockProbe.last?.stage).toBe("confirm");
    expect(mockProbe.last?.items[0]?.foodId).toBeUndefined();
    expect(mockProbe.last?.items[0]?.kcal).toBe(300);
    await settleDelay(300);
  });

  it("back from fixing a corrected row keeps the correction", async () => {
    jest.useFakeTimers();
    const { api } = mount();
    api.foods = [STEAK];
    await openReview(api);
    act(() => mockProbe.last!.onFixFood(0));
    act(() => mockProbe.last!.onPickFood(STEAK));
    act(() => mockProbe.last!.onFixFood(0));
    act(() => mockProbe.last!.onCloseSearch());
    expect(mockProbe.last?.stage).toBe("confirm");
    expect(mockProbe.last?.items[0]?.foodId).toBe("f-steak");
    expect(mockProbe.last?.fixReplaced).toBe(false);
    await settleDelay(300);
  });

  it("Keep as AI estimate leaves an uncorrected row alone", async () => {
    jest.useFakeTimers();
    const { api } = mount();
    await openReview(api);
    act(() => mockProbe.last!.onFixFood(1));
    act(() => mockProbe.last!.onKeepAi());
    expect(mockProbe.last?.stage).toBe("confirm");
    expect(mockProbe.last?.items[1]?.name).toBe("Rice");
    // An out-of-range row opens nothing.
    act(() => mockProbe.last!.onFixFood(7));
    expect(mockProbe.last?.stage).toBe("confirm");
    await settleDelay(300);
  });

  it("rename keeps the AI estimate under the typed name, and it logs so", async () => {
    jest.useFakeTimers();
    const { api, storage } = mount();
    api.foods = [STEAK];
    await openReview(api);
    // A corrected row renamed goes back to an estimate with the new name.
    act(() => mockProbe.last!.onFixFood(0));
    act(() => mockProbe.last!.onPickFood(STEAK));
    act(() => mockProbe.last!.onFixFood(0));
    act(() => mockProbe.last!.onRename("Ribeye"));
    expect(mockProbe.last?.stage).toBe("confirm");
    expect(mockProbe.last?.items[0]).toMatchObject({
      name: "Ribeye",
      kcal: 300,
    });
    expect(mockProbe.last?.items[0]?.foodId).toBeUndefined();
    await act(async () => {
      await mockProbe.last!.onConfirm();
    });
    const dinner = storage.getCachedFuelToday(USER, localDayISO())
      ?.entriesBySlot.dinner;
    expect(dinner?.find((e) => e.customName === "Ribeye")).toMatchObject({
      aiEstimated: true,
    });
    await settleDelay(300);
  });

  describe("typing what a wrong food is (27 Dec)", () => {
    const THIGH = {
      foods: [
        {
          ...TWO_FOODS.foods[0]!,
          name: "Chicken thigh, roasted",
          estimatedGrams: 100,
          kcal: 210,
          confidence: 0.7,
        },
      ],
      overallConfidence: 0.7,
      notes: null,
    };

    async function typeFood(made: ReturnType<typeof mount>) {
      await openReview(made.api);
      made.api.aiEstimate = THIGH;
      act(() => mockProbe.last!.onFixFood(0));
      act(() => mockProbe.last!.onQueryChange(" chicken thigh "));
    }
    const estimateAgain = () => act(async () => mockProbe.last!.onDescribe());

    it("estimates that one row again at its grams, and logs it as an AI estimate", async () => {
      const made = mount();
      await typeFood(made);
      await estimateAgain();
      expect(made.api.estimateFromTextCalls).toEqual([
        { description: "120 g chicken thigh" },
      ]);
      expect(mockProbe.last).toMatchObject({
        stage: "confirm",
        describing: false,
        totalKcal: 452,
      });
      expect(mockProbe.last?.items).toMatchObject([
        { name: "Chicken thigh", estimatedGrams: 120, kcal: 252 },
        { name: "Rice", kcal: 200 },
      ]);
      await act(async () => {
        await mockProbe.last!.onConfirm();
      });
      const dinner = made.storage.getCachedFuelToday(USER, localDayISO())
        ?.entriesBySlot.dinner;
      expect(
        dinner?.find((e) => e.customName === "Chicken thigh"),
      ).toMatchObject({ aiEstimated: true });
      await settle();
    });

    it.each([
      [429, "Daily AI limit reached."],
      [422, "Couldn't estimate that."],
    ])("a %s says why and leaves the row alone", async (status, words) => {
      const made = mount();
      await typeFood(made);
      made.api.nextAiEstimateError = { status, message: "no" };
      await estimateAgain();
      expect(mockProbe.last?.stage).toBe("fix");
      expect(mockProbe.last?.describing).toBe(false);
      expect(mockProbe.last?.describeError).toContain(words);
      expect(mockProbe.last?.items[0]?.kcal).toBe(300);
      // Typing again clears it.
      act(() => mockProbe.last!.onQueryChange("duck"));
      expect(mockProbe.last?.describeError).toBeNull();
      await settle();
    });

    it("no food in the answer counts as a failure", async () => {
      const made = mount();
      await typeFood(made);
      made.api.aiEstimate = { ...THIGH, foods: [] };
      await estimateAgain();
      expect(mockProbe.last?.stage).toBe("fix");
      expect(mockProbe.last?.describeError).toContain("Couldn't estimate");
      await settle();
    });

    it("one call at a time, and going back drops its answer", async () => {
      const made = mount();
      await typeFood(made);
      let answer!: (v: unknown) => void;
      const call = jest
        .spyOn(made.api, "estimateFromText")
        .mockReturnValue(new Promise((r) => (answer = r)) as never);
      await estimateAgain();
      await estimateAgain();
      expect(call).toHaveBeenCalledTimes(1);
      expect(mockProbe.last?.describing).toBe(true);
      act(() => mockProbe.last!.onCloseSearch());
      expect(mockProbe.last?.describing).toBe(false);
      await act(async () => answer(ok(THIGH)));
      expect(mockProbe.last?.stage).toBe("confirm");
      expect(mockProbe.last?.items[0]?.kcal).toBe(300);
      await settle();
    });

    it("closing the sheet drops the answer, on that open and the next", async () => {
      const made = mount();
      await typeFood(made);
      let answer!: (v: unknown) => void;
      jest
        .spyOn(made.api, "estimateFromText")
        .mockReturnValue(new Promise((r) => (answer = r)) as never);
      await estimateAgain();
      act(() => mockProbe.last!.onClose());
      expect(mockProbe.last?.describing).toBe(false);
      await openReview(made.api);
      await act(async () => answer(ok(THIGH)));
      expect(mockProbe.last?.items[0]?.kcal).toBe(300);
      await settle();
    });

    it("renaming a food estimated again keeps its calories, and can be undone", async () => {
      const made = mount();
      await typeFood(made);
      await estimateAgain();
      act(() => mockProbe.last!.onFixFood(0));
      act(() => mockProbe.last!.onRename("Thigh, grilled"));
      expect(mockProbe.last?.items[0]).toMatchObject({
        name: "Thigh, grilled",
        kcal: 252,
      });
      act(() => mockProbe.last!.onFixFood(0));
      expect(mockProbe.last?.fixName).toBe(TWO_FOODS.foods[0]!.name);
      act(() => mockProbe.last!.onKeepAi());
      expect(mockProbe.last?.items[0]?.kcal).toBe(300);
      await settle();
    });

    it("a renamed food still shows what the AI thought", async () => {
      const made = mount();
      await typeFood(made);
      act(() => mockProbe.last!.onRename("Ribeye"));
      act(() => mockProbe.last!.onFixFood(0));
      expect(mockProbe.last?.fixName).toBe(TWO_FOODS.foods[0]!.name);
      expect(mockProbe.last?.items[0]?.kcal).toBe(300);
      await settle();
    });

    it("asks nothing for a single letter", async () => {
      const made = mount();
      await typeFood(made);
      act(() => mockProbe.last!.onQueryChange("c"));
      await estimateAgain();
      expect(made.api.estimateFromTextCalls).toEqual([]);
      await settle();
    });
  });
});
