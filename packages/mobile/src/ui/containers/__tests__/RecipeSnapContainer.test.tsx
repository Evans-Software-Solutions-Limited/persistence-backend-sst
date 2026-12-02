import { act, render, waitFor } from "@testing-library/react-native";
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
import type { SnapStart } from "@/state/fuel-sheets";
import { useRecipeDraft } from "@/state/recipe-draft";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { RecipeSnapPresenterProps } from "@/ui/presenters/RecipeSnapPresenter";
import { RecipeSnapContainer } from "../RecipeSnapContainer";

const mockProbe: { last: RecipeSnapPresenterProps | null } = { last: null };

jest.mock("@/ui/presenters/RecipeSnapPresenter", () => {
  function MockRecipeSnapPresenter(props: RecipeSnapPresenterProps) {
    mockProbe.last = props;
    return null;
  }
  return { RecipeSnapPresenter: MockRecipeSnapPresenter };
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

const mockRouterBack = jest.fn();
const mockRouterReplace = jest.fn();
jest.mock("expo-router", () => ({
  __esModule: true,
  router: {
    back: (...args: unknown[]) => mockRouterBack(...args),
    replace: (...args: unknown[]) => mockRouterReplace(...args),
  },
}));

const mockAiGate: { allowed: boolean; onUpgrade: jest.Mock } = {
  allowed: true,
  onUpgrade: jest.fn(),
};
jest.mock("@/ui/hooks/useNutritionAiGate", () => ({
  useNutritionAiGate: () => ({
    allowed: mockAiGate.allowed,
    reason: "tier",
    gateProps: { onUpgrade: mockAiGate.onUpgrade },
  }),
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

const PHOTO_START: SnapStart = {
  kind: "photo",
  photo: { base64: "BASE64DATA", mediaType: "image/jpeg" },
};

function makeAdapters(online = true): {
  adapters: Adapters;
  api: InMemoryApiAdapter;
} {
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
    },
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

/** Mount the screen as the Add-recipe menu leaves it: with `start` set. */
function mount(
  start: SnapStart | null,
  online = true,
  prepare: (api: InMemoryApiAdapter) => void = () => {},
) {
  act(() => useAddRecipeMenu.getState().setSnapStart(start));
  const made = makeAdapters(online);
  prepare(made.api);
  const view = render(
    <Wrapper adapters={made.adapters}>
      <RecipeSnapContainer />
    </Wrapper>,
  );
  return { ...made, view };
}

/** Answer the iOS action sheet with this button index. */
function answerSheet(index: number) {
  return jest
    .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
    .mockImplementation((_options, callback) => callback(index));
}

/** Each extraction waits until the test resolves it. */
function deferExtracts(api: InMemoryApiAdapter) {
  const pending: (() => Promise<void>)[] = [];
  const real = api.extractRecipeFromPhoto.bind(api);
  jest.spyOn(api, "extractRecipeFromPhoto").mockImplementation(
    (input) =>
      new Promise((resolve) => {
        pending.push(() => real(input).then(resolve));
      }),
  );
  return pending;
}

describe("RecipeSnapContainer (PER-165: no capture screen)", () => {
  beforeEach(() => {
    mockProbe.last = null;
    jest.clearAllMocks();
    jest.restoreAllMocks();
    mockAiGate.allowed = true;
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: true,
    } as never);
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: true,
    } as never);
    picker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://cam.jpg", width: 3024, height: 4032 }],
    } as never);
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://lib.jpg", width: 3024, height: 4032 }],
    } as never);
    manipulate.mockResolvedValue({ uri: "file://s.jpg", base64: "NEWPHOTO" });
    useRecipeDraft.getState().clear();
  });

  it("a photo goes straight to extracting, then seeds the draft and opens the create form", async () => {
    const { api } = mount(PHOTO_START, true, (a) => {
      a.extractedRecipe = {
        title: "Shakshuka",
        servings: 4,
        timeMinutes: 30,
        ingredients: [{ name: "Eggs", quantity: 4, unit: null }],
        steps: ["Cook it"],
        confidence: 0.9,
        notes: null,
      };
    });
    expect(mockProbe.last?.stage).toBe("extracting");
    await waitFor(() =>
      expect(mockRouterReplace).toHaveBeenCalledWith(
        "/(app)/fuel/recipe-create",
      ),
    );
    expect(api.extractRecipeFromPhotoCalls).toEqual([
      { imageBase64: "BASE64DATA", mediaType: "image/jpeg" },
    ]);
    expect(useRecipeDraft.getState().seed).toEqual({
      title: "Shakshuka",
      servings: 4,
      instructions: "1. Cook it",
      ingredients: [{ name: "Eggs", quantity: 4, unit: null }],
      source: "snap",
    });
    // The hand-over is used once: a later visit never reuses the photo.
    expect(useAddRecipeMenu.getState().snapStart).toBeNull();
  });

  it("a recipe with no steps seeds null instructions", async () => {
    mount(PHOTO_START, true, (a) => {
      a.extractedRecipe = { ...a.extractedRecipe, steps: [] };
    });
    await waitFor(() => expect(mockRouterReplace).toHaveBeenCalled());
    expect(useRecipeDraft.getState().seed?.instructions).toBeNull();
  });

  it("shows the unreadable message on 422", async () => {
    act(() => useAddRecipeMenu.getState().setSnapStart(PHOTO_START));
    const made = makeAdapters();
    made.api.nextRecipeAiError = { status: 422, message: "ai_unreadable" };
    render(
      <Wrapper adapters={made.adapters}>
        <RecipeSnapContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    expect(mockProbe.last?.errorMessage).toMatch(/Couldn't read a recipe/);
  });

  it("shows the daily-limit message on 429, and the generic copy otherwise", async () => {
    act(() => useAddRecipeMenu.getState().setSnapStart(PHOTO_START));
    const made = makeAdapters();
    made.api.nextRecipeAiError = { status: 429, message: "ai_daily_limit" };
    render(
      <Wrapper adapters={made.adapters}>
        <RecipeSnapContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    expect(mockProbe.last?.errorMessage).toMatch(/Daily AI limit/);

    made.api.nextRecipeAiError = { status: 503, message: "ai_unavailable" };
    await act(async () => {
      mockProbe.last!.onRetry();
    });
    expect(mockProbe.last?.errorMessage).toBe(
      "Couldn't read this photo — try again.",
    );
  });

  it("Retry re-sends the same photo without the camera or library", async () => {
    act(() => useAddRecipeMenu.getState().setSnapStart(PHOTO_START));
    const made = makeAdapters();
    made.api.nextRecipeAiError = { status: 422, message: "ai_unreadable" };
    render(
      <Wrapper adapters={made.adapters}>
        <RecipeSnapContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    made.api.nextRecipeAiError = null;
    const sheet = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
    await act(async () => {
      mockProbe.last!.onRetry();
    });
    await waitFor(() => expect(mockRouterReplace).toHaveBeenCalled());
    expect(made.api.extractRecipeFromPhotoCalls).toHaveLength(2);
    expect(made.api.extractRecipeFromPhotoCalls[1]?.imageBase64).toBe(
      "BASE64DATA",
    );
    expect(sheet).not.toHaveBeenCalled();
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it("a refused camera opens at the denied stage", () => {
    mount({ kind: "cameraDenied" });
    expect(mockProbe.last?.stage).toBe("permission");
  });

  it("denied stage: Enable camera asks again and opens the camera once allowed", async () => {
    const { api } = mount({ kind: "cameraDenied" });
    await act(async () => {
      mockProbe.last!.onRequestPermission();
    });
    expect(picker.requestCameraPermissionsAsync).toHaveBeenCalled();
    expect(picker.launchCameraAsync).toHaveBeenCalled();
    // Same downscale as the Snap sheet: long edge 1080, JPEG 0.7.
    expect(manipulate).toHaveBeenCalledWith(
      "file://cam.jpg",
      [{ resize: { height: 1080 } }],
      expect.objectContaining({ compress: 0.7, base64: true }),
    );
    await waitFor(() => expect(mockRouterReplace).toHaveBeenCalled());
    expect(api.extractRecipeFromPhotoCalls[0]?.imageBase64).toBe("NEWPHOTO");
  });

  it("denied stage: refused again stays on the denied stage", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
    } as never);
    const { api } = mount({ kind: "cameraDenied" });
    await act(async () => {
      mockProbe.last!.onRequestPermission();
    });
    expect(mockProbe.last?.stage).toBe("permission");
    expect(api.extractRecipeFromPhotoCalls).toHaveLength(0);
  });

  it("denied stage: Choose from library instead picks and extracts; a cancel stays put", async () => {
    picker.launchImageLibraryAsync.mockResolvedValueOnce({
      canceled: true,
    } as never);
    const { api } = mount({ kind: "cameraDenied" });
    await act(async () => {
      mockProbe.last!.onPickFromLibrary();
    });
    expect(mockProbe.last?.stage).toBe("permission");
    await act(async () => {
      mockProbe.last!.onPickFromLibrary();
    });
    await waitFor(() => expect(mockRouterReplace).toHaveBeenCalled());
    expect(api.extractRecipeFromPhotoCalls).toHaveLength(1);
  });

  it("in-screen capture re-checks the AI gate and the connection (defensive re-guard)", async () => {
    mockAiGate.allowed = false;
    mount({ kind: "cameraDenied" });
    await act(async () => {
      mockProbe.last!.onRequestPermission();
      mockProbe.last!.onPickFromLibrary();
    });
    expect(picker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it("passes the live offline flag (the denied stage shows the offline copy)", () => {
    mount({ kind: "cameraDenied" }, false);
    expect(mockProbe.last?.offline).toBe(true);
  });

  it("a camera that couldn't open shows the error; Retry offers the choice", async () => {
    const { api } = mount({ kind: "cameraUnavailable" });
    expect(mockProbe.last?.stage).toBe("error");
    expect(mockProbe.last?.errorMessage).toBe(
      "Couldn't open the camera — try the photo library.",
    );
    const sheet = answerSheet(1);
    await act(async () => {
      mockProbe.last!.onRetry();
    });
    expect(sheet).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockRouterReplace).toHaveBeenCalled());
    expect(api.extractRecipeFromPhotoCalls).toHaveLength(1);
  });

  it("an unreadable photo opens at the error with the unreadable copy", () => {
    mount({ kind: "photoUnreadable" });
    expect(mockProbe.last?.stage).toBe("error");
    expect(mockProbe.last?.errorMessage).toBe(
      "Couldn't read this photo — try another one.",
    );
  });

  it("Choose another photo: the choice over the screen; cancel stays on the error", async () => {
    act(() => useAddRecipeMenu.getState().setSnapStart(PHOTO_START));
    const made = makeAdapters();
    made.api.nextRecipeAiError = { status: 422, message: "ai_unreadable" };
    render(
      <Wrapper adapters={made.adapters}>
        <RecipeSnapContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.stage).toBe("error"));
    answerSheet(2);
    await act(async () => {
      mockProbe.last!.onChooseAnother();
    });
    expect(mockProbe.last?.stage).toBe("error");
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();

    made.api.nextRecipeAiError = null;
    answerSheet(0);
    await act(async () => {
      mockProbe.last!.onChooseAnother();
    });
    await waitFor(() => expect(mockRouterReplace).toHaveBeenCalled());
    expect(made.api.extractRecipeFromPhotoCalls[1]?.imageBase64).toBe(
      "NEWPHOTO",
    );
  });

  it("Choose another photo: a refused camera shows the denied stage; a broken one the camera error", async () => {
    mount({ kind: "photoUnreadable" });
    picker.requestCameraPermissionsAsync.mockResolvedValueOnce({
      granted: false,
    } as never);
    answerSheet(0);
    await act(async () => {
      mockProbe.last!.onChooseAnother();
    });
    expect(mockProbe.last?.stage).toBe("permission");
    picker.launchCameraAsync.mockRejectedValueOnce(new Error("no camera"));
    await act(async () => {
      mockProbe.last!.onRequestPermission();
    });
    expect(mockProbe.last?.errorMessage).toBe(
      "Couldn't open the camera — try the photo library.",
    );
  });

  it("a downscale that throws in the screen shows the unreadable error, not a rejection", async () => {
    mount({ kind: "cameraDenied" });
    manipulate.mockRejectedValue(new Error("out of memory"));
    await act(async () => {
      mockProbe.last!.onPickFromLibrary();
    });
    expect(mockProbe.last?.stage).toBe("error");
    expect(mockProbe.last?.errorMessage).toBe(
      "Couldn't read this photo — try another one.",
    );
  });

  it("Choose another photo offline: no choice, camera or library — the offline copy", async () => {
    mount({ kind: "photoUnreadable" }, false);
    const sheet = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
    await act(async () => {
      mockProbe.last!.onChooseAnother();
    });
    expect(sheet).not.toHaveBeenCalled();
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    expect(mockProbe.last?.stage).toBe("error");
    expect(mockProbe.last?.errorMessage).toBe(
      "Snap needs a connection — try again once you’re back online, or enter the recipe manually.",
    );
  });

  it("a second in-screen tap while capturing is ignored", async () => {
    mount({ kind: "cameraDenied" });
    act(() => {
      mockProbe.last!.onPickFromLibrary();
    });
    await act(async () => {
      mockProbe.last!.onPickFromLibrary();
    });
    expect(picker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
  });

  it("opened with nothing to show (no hand-over), it goes back", () => {
    mount(null);
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  it("Back routes back", () => {
    mount({ kind: "cameraDenied" });
    act(() => mockProbe.last!.onBack());
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  describe("late extractions (Inspector Brad, #608)", () => {
    it("an extraction finishing after leaving the screen neither seeds nor navigates", async () => {
      act(() => useAddRecipeMenu.getState().setSnapStart(PHOTO_START));
      const made = makeAdapters();
      const pending = deferExtracts(made.api);
      const view = render(
        <Wrapper adapters={made.adapters}>
          <RecipeSnapContainer />
        </Wrapper>,
      );
      expect(pending).toHaveLength(1);
      view.unmount();
      await act(async () => {
        await pending[0]!();
      });
      expect(mockRouterReplace).not.toHaveBeenCalled();
      expect(useRecipeDraft.getState().seed).toBeNull();
    });

    it("a newer photo supersedes an earlier extraction still in flight", async () => {
      act(() => useAddRecipeMenu.getState().setSnapStart(PHOTO_START));
      const made = makeAdapters();
      const pending = deferExtracts(made.api);
      render(
        <Wrapper adapters={made.adapters}>
          <RecipeSnapContainer />
        </Wrapper>,
      );
      answerSheet(1);
      await act(async () => {
        mockProbe.last!.onChooseAnother();
      });
      expect(pending).toHaveLength(2);
      made.api.nextRecipeAiError = { status: 422, message: "ai_unreadable" };
      await act(async () => {
        await pending[0]!();
      });
      expect(mockProbe.last?.stage).toBe("extracting");
      made.api.nextRecipeAiError = null;
      await act(async () => {
        await pending[1]!();
      });
      expect(mockRouterReplace).toHaveBeenCalledTimes(1);
    });
  });
});
