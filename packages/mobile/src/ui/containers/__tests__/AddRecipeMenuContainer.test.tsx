import { act, render } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { ActionSheetIOS } from "react-native";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { useAddRecipeMenu } from "@/state/add-recipe-menu";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { AddRecipeMenuPresenterProps } from "@/ui/presenters/AddRecipeMenuPresenter";
import { AddRecipeMenuContainer } from "../AddRecipeMenuContainer";

const mockProbe: { last: AddRecipeMenuPresenterProps | null } = { last: null };
jest.mock("@/ui/presenters/AddRecipeMenuPresenter", () => ({
  AddRecipeMenuPresenter: (props: AddRecipeMenuPresenterProps) => {
    mockProbe.last = props;
    return null;
  },
}));

const mockRouterPush = jest.fn();
jest.mock("expo-router", () => ({
  __esModule: true,
  router: { push: (...args: unknown[]) => mockRouterPush(...args) },
}));

// PER-165: Snap a recipe runs the one-tap choice → camera/library first.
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
const mockedPicker = ImagePicker as jest.Mocked<typeof ImagePicker>;
const mockedManipulate = ImageManipulator.manipulateAsync as jest.Mock;
/** Answer the iOS action sheet with this button index. */
function answerSnapChoice(index: number) {
  return jest
    .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
    .mockImplementation((_options, callback) => callback(index));
}

const mockAiGate: { allowed: boolean; onUpgrade: jest.Mock } = {
  allowed: false,
  onUpgrade: jest.fn(),
};
const mockUseNutritionAiGate = jest.fn();
jest.mock("@/ui/hooks/useNutritionAiGate", () => ({
  useNutritionAiGate: (...args: unknown[]) => {
    mockUseNutritionAiGate(...args);
    return {
      allowed: mockAiGate.allowed,
      reason: "tier",
      gateProps: { onUpgrade: mockAiGate.onUpgrade },
    };
  },
}));

function makeAdapters(online = true): Adapters {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: "user-1",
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

describe("AddRecipeMenuContainer", () => {
  beforeEach(() => {
    mockProbe.last = null;
    mockRouterPush.mockClear();
    mockAiGate.allowed = false;
    mockAiGate.onUpgrade.mockClear();
    mockUseNutritionAiGate.mockClear();
    useAddRecipeMenu.getState().closeMenu();
    useAddRecipeMenu.getState().setSnapStart(null);
    (
      ActionSheetIOS.showActionSheetWithOptions as Partial<jest.Mock>
    ).mockRestore?.();
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: true,
    } as never);
    mockedPicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: true,
    } as never);
    mockedPicker.launchCameraAsync.mockReset().mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://cam.jpg", width: 3024, height: 4032 }],
    } as never);
    mockedPicker.launchImageLibraryAsync.mockReset().mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://lib.jpg", width: 100, height: 100 }],
    } as never);
    mockedManipulate
      .mockReset()
      .mockResolvedValue({ uri: "file://s.jpg", base64: "B64" });
  });

  // Launch fan-out reduction: this menu is root-mounted always
  // (feedback_sheets_mount_at_root), so the AI gate's subscription fetch must
  // wait for `open` rather than firing on every cold launch.
  it("gates useNutritionAiGate on the store's `open` state", () => {
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    expect(mockUseNutritionAiGate).toHaveBeenLastCalledWith(false);
    act(() => useAddRecipeMenu.getState().openMenu());
    expect(mockUseNutritionAiGate).toHaveBeenLastCalledWith(true);
  });

  it("reflects the store's open state", () => {
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    expect(mockProbe.last?.visible).toBe(false);
    act(() => useAddRecipeMenu.getState().openMenu());
    expect(mockProbe.last?.visible).toBe(true);
  });

  it("onClose closes the store only while visible", () => {
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    act(() => useAddRecipeMenu.getState().openMenu());
    act(() => mockProbe.last!.onClose());
    expect(useAddRecipeMenu.getState().open).toBe(false);
  });

  it("onClose is a no-op when the sheet is already closed", () => {
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    expect(useAddRecipeMenu.getState().open).toBe(false);
    act(() => mockProbe.last!.onClose());
    expect(useAddRecipeMenu.getState().open).toBe(false);
  });

  it("onSaveMeal closes the menu and routes to save-meal", () => {
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    act(() => useAddRecipeMenu.getState().openMenu());
    act(() => mockProbe.last!.onSaveMeal());
    expect(useAddRecipeMenu.getState().open).toBe(false);
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/fuel/save-meal");
  });

  it("onCreateRecipe closes the menu and routes to recipe-create", () => {
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    act(() => useAddRecipeMenu.getState().openMenu());
    act(() => mockProbe.last!.onCreateRecipe());
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/fuel/recipe-create");
  });

  it("onImportUrl closes the menu and routes to recipe-import", () => {
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    act(() => useAddRecipeMenu.getState().openMenu());
    act(() => mockProbe.last!.onImportUrl());
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/fuel/recipe-import");
  });

  it("onSnapRecipe (PER-165): one tap → Take photo → camera → recipe-snap with the photo", async () => {
    mockAiGate.allowed = true;
    const choice = answerSnapChoice(0);
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    act(() => useAddRecipeMenu.getState().openMenu());
    await act(async () => {
      mockProbe.last!.onSnapRecipe();
    });
    expect(choice).toHaveBeenCalledTimes(1);
    expect(mockedPicker.launchCameraAsync).toHaveBeenCalled();
    // Same downscale as the Snap sheet: long edge 1080, JPEG 0.7.
    expect(mockedManipulate).toHaveBeenCalledWith(
      "file://cam.jpg",
      [{ resize: { height: 1080 } }],
      expect.objectContaining({ compress: 0.7, base64: true }),
    );
    expect(useAddRecipeMenu.getState().snapStart).toEqual({
      kind: "photo",
      photo: { base64: "B64", mediaType: "image/jpeg" },
    });
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/fuel/recipe-snap");
    expect(mockAiGate.onUpgrade).not.toHaveBeenCalled();
    expect(useAddRecipeMenu.getState().open).toBe(false);
  });

  it("onSnapRecipe (PER-165): Choose from photo library opens the picker", async () => {
    mockAiGate.allowed = true;
    answerSnapChoice(1);
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    act(() => useAddRecipeMenu.getState().openMenu());
    await act(async () => {
      mockProbe.last!.onSnapRecipe();
    });
    expect(mockedPicker.launchImageLibraryAsync).toHaveBeenCalled();
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/fuel/recipe-snap");
  });

  it("onSnapRecipe (PER-165): Cancel at the choice, camera or picker opens nothing", async () => {
    mockAiGate.allowed = true;
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    answerSnapChoice(2);
    act(() => useAddRecipeMenu.getState().openMenu());
    await act(async () => {
      mockProbe.last!.onSnapRecipe();
    });
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
    mockedPicker.launchCameraAsync.mockResolvedValue({
      canceled: true,
    } as never);
    mockedPicker.launchImageLibraryAsync.mockResolvedValue({
      canceled: true,
    } as never);
    for (const index of [0, 1]) {
      answerSnapChoice(index);
      act(() => useAddRecipeMenu.getState().openMenu());
      await act(async () => {
        mockProbe.last!.onSnapRecipe();
      });
    }
    expect(mockedPicker.launchCameraAsync).toHaveBeenCalledTimes(1);
    expect(mockedPicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
    expect(mockRouterPush).not.toHaveBeenCalled();
    expect(useAddRecipeMenu.getState().open).toBe(false);
    expect(useAddRecipeMenu.getState().snapStart).toBeNull();
  });

  it("onSnapRecipe (PER-165): a refused camera still opens recipe-snap, at its denied stage", async () => {
    mockAiGate.allowed = true;
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
    } as never);
    answerSnapChoice(0);
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    act(() => useAddRecipeMenu.getState().openMenu());
    await act(async () => {
      mockProbe.last!.onSnapRecipe();
    });
    expect(useAddRecipeMenu.getState().snapStart).toEqual({
      kind: "cameraDenied",
    });
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/fuel/recipe-snap");
  });

  it("onSnapRecipe (PER-165): an unreadable photo opens recipe-snap at an error, not nothing", async () => {
    mockAiGate.allowed = true;
    mockedManipulate.mockRejectedValue(new Error("unsupported"));
    answerSnapChoice(1);
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    act(() => useAddRecipeMenu.getState().openMenu());
    await act(async () => {
      mockProbe.last!.onSnapRecipe();
    });
    expect(useAddRecipeMenu.getState().snapStart).toEqual({
      kind: "photoUnreadable",
    });
    expect(mockRouterPush).toHaveBeenCalledWith("/(app)/fuel/recipe-snap");
  });

  it("onSnapRecipe (PER-165): offline opens no choice, camera or library", async () => {
    mockAiGate.allowed = true;
    const choice = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
    render(
      <Wrapper adapters={makeAdapters(false)}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    act(() => useAddRecipeMenu.getState().openMenu());
    await act(async () => {
      mockProbe.last!.onSnapRecipe();
    });
    expect(choice).not.toHaveBeenCalled();
    expect(mockRouterPush).not.toHaveBeenCalled();
    expect(mockAiGate.onUpgrade).not.toHaveBeenCalled();
  });

  it("onSnapRecipe routes to the upgrade prompt when the AI gate denies", () => {
    mockAiGate.allowed = false;
    const choice = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
    render(
      <Wrapper adapters={makeAdapters()}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    act(() => useAddRecipeMenu.getState().openMenu());
    act(() => mockProbe.last!.onSnapRecipe());
    expect(mockAiGate.onUpgrade).toHaveBeenCalledTimes(1);
    expect(mockRouterPush).not.toHaveBeenCalledWith("/(app)/fuel/recipe-snap");
    expect(choice).not.toHaveBeenCalled();
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it("passes snapDisabled=true when offline", () => {
    render(
      <Wrapper adapters={makeAdapters(false)}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    expect(mockProbe.last?.snapDisabled).toBe(true);
  });

  it("passes snapDisabled=false when online", () => {
    render(
      <Wrapper adapters={makeAdapters(true)}>
        <AddRecipeMenuContainer />
      </Wrapper>,
    );
    expect(mockProbe.last?.snapDisabled).toBe(false);
  });
});
