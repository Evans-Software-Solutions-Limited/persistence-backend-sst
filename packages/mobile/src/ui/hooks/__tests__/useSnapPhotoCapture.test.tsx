import { act, renderHook } from "@testing-library/react-native";
import { ActionSheetIOS, Alert, Platform } from "react-native";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { localDayISO } from "@/shared/utils";
import { useFuelSheets } from "@/state/fuel-sheets";
import {
  captureSnapPhoto,
  chooseSnapSource,
  snapStartFrom,
  useSnapPhotoCapture,
} from "../useSnapPhotoCapture";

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
// The real queue waits for an active, settled app before each iOS prompt.
jest.mock("@/lib/nativePermissionQueue", () => ({
  runNativePermissionRequest: (fn: () => Promise<unknown>) => fn(),
}));

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;
const manipulate = ImageManipulator.manipulateAsync as jest.Mock;

const asset = (uri: string, width = 3024, height = 4032) => ({
  canceled: false,
  assets: [{ uri, width, height }],
});
const PHOTO = {
  kind: "photo",
  photo: { base64: "B64", mediaType: "image/jpeg" },
} as const;

/** Answer the iOS action sheet with this button index. */
function answerSheet(index: number) {
  return jest
    .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
    .mockImplementation((_options, callback) => callback(index));
}

const originalPlatform = Platform.OS;

beforeEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
  picker.requestCameraPermissionsAsync.mockResolvedValue({
    granted: true,
  } as never);
  picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
    granted: true,
  } as never);
  picker.launchCameraAsync.mockResolvedValue(asset("file://cam.jpg") as never);
  picker.launchImageLibraryAsync.mockResolvedValue(
    asset("file://lib.jpg", 4000, 3000) as never,
  );
  manipulate.mockResolvedValue({ uri: "file://small.jpg", base64: "B64" });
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

afterEach(() => {
  Object.defineProperty(Platform, "OS", {
    configurable: true,
    value: originalPlatform,
  });
});

describe("chooseSnapSource — the one-tap native choice", () => {
  it("iOS: an action sheet with Take photo / Choose from photo library / Cancel", async () => {
    const sheet = answerSheet(0);
    await expect(chooseSnapSource()).resolves.toBe("camera");
    expect(sheet).toHaveBeenCalledWith(
      {
        options: ["Take photo", "Choose from photo library", "Cancel"],
        cancelButtonIndex: 2,
      },
      expect.any(Function),
    );
    answerSheet(1);
    await expect(chooseSnapSource()).resolves.toBe("library");
    answerSheet(2);
    await expect(chooseSnapSource()).resolves.toBeNull();
  });

  it("Android: an alert with the same three buttons; Cancel or dismiss is null", async () => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "android",
    });
    const sheet = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
    type Button = { text: string; style?: string; onPress: () => void };
    const press = (label: string) =>
      jest.spyOn(Alert, "alert").mockImplementationOnce((...args) => {
        const buttons = args[2] as Button[];
        buttons.find((b) => b.text === label)!.onPress();
      });

    const alert = press("Take photo");
    await expect(chooseSnapSource()).resolves.toBe("camera");
    const [title, , buttons, options] = alert.mock.calls[0]!;
    expect(title).toBe("AI photo recognition");
    expect((buttons as Button[]).map((b) => b.text)).toEqual([
      "Take photo",
      "Choose from photo library",
      "Cancel",
    ]);
    expect((buttons as Button[])[2]!.style).toBe("cancel");
    expect(options).toEqual(expect.objectContaining({ cancelable: true }));

    press("Choose from photo library");
    await expect(chooseSnapSource()).resolves.toBe("library");
    press("Cancel");
    await expect(chooseSnapSource()).resolves.toBeNull();
    jest.spyOn(Alert, "alert").mockImplementationOnce((...args) => {
      (args[3] as { onDismiss: () => void }).onDismiss();
    });
    await expect(chooseSnapSource()).resolves.toBeNull();
    expect(sheet).not.toHaveBeenCalled();
  });
});

describe("captureSnapPhoto — permission, camera or library, downscale", () => {
  it("camera: asks for camera access, opens the camera, downscales to 1080 JPEG 0.7", async () => {
    await expect(captureSnapPhoto("camera")).resolves.toEqual({
      status: "photo",
      photo: { base64: "B64", mediaType: "image/jpeg" },
    });
    expect(picker.requestCameraPermissionsAsync).toHaveBeenCalled();
    expect(picker.launchCameraAsync).toHaveBeenCalledWith({
      mediaTypes: ["images"],
      quality: 1,
    });
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
    // Portrait 3024 × 4032: the long edge (height) is capped.
    expect(manipulate).toHaveBeenCalledWith(
      "file://cam.jpg",
      [{ resize: { height: 1080 } }],
      { compress: 0.7, format: "jpeg", base64: true },
    );
  });

  it("library: asks for library access, opens the picker, downscales the long edge", async () => {
    await expect(captureSnapPhoto("library")).resolves.toMatchObject({
      status: "photo",
    });
    expect(picker.requestMediaLibraryPermissionsAsync).toHaveBeenCalled();
    expect(picker.launchImageLibraryAsync).toHaveBeenCalled();
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    expect(manipulate).toHaveBeenCalledWith(
      "file://lib.jpg",
      [{ resize: { width: 1080 } }],
      expect.objectContaining({ compress: 0.7, base64: true }),
    );
  });

  it("a refused camera is cameraDenied; a refused library stays silent", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
    } as never);
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: false,
    } as never);
    await expect(captureSnapPhoto("camera")).resolves.toEqual({
      status: "cameraDenied",
    });
    await expect(captureSnapPhoto("library")).resolves.toEqual({
      status: "cancelled",
    });
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it("cancelling the camera or the picker is cancelled", async () => {
    picker.launchCameraAsync.mockResolvedValue({ canceled: true } as never);
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: true,
    } as never);
    await expect(captureSnapPhoto("camera")).resolves.toEqual({
      status: "cancelled",
    });
    await expect(captureSnapPhoto("library")).resolves.toEqual({
      status: "cancelled",
    });
    expect(manipulate).not.toHaveBeenCalled();
  });

  it("a camera that can't open is cameraUnavailable; a failed library is cancelled", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    picker.launchCameraAsync.mockRejectedValue(new Error("no camera"));
    picker.launchImageLibraryAsync.mockRejectedValue(new Error("boom"));
    await expect(captureSnapPhoto("camera")).resolves.toEqual({
      status: "cameraUnavailable",
    });
    await expect(captureSnapPhoto("library")).resolves.toEqual({
      status: "cancelled",
    });
    expect(warn).toHaveBeenCalledWith("[Snap] photo library failed:", "boom");
    picker.launchImageLibraryAsync.mockRejectedValue("odd");
    await captureSnapPhoto("library");
    expect(warn).toHaveBeenLastCalledWith(
      "[Snap] photo library failed:",
      "odd",
    );
  });

  it("a downscale that throws (HEIC, unreadable, out of memory) is photoUnreadable, not a rejection", async () => {
    manipulate.mockRejectedValue(new Error("unsupported image"));
    await expect(captureSnapPhoto("camera")).resolves.toEqual({
      status: "photoUnreadable",
    });
    await expect(captureSnapPhoto("library")).resolves.toEqual({
      status: "photoUnreadable",
    });
  });

  it("no base64 from the downscale is an unreadable photo (it was picked)", async () => {
    manipulate.mockResolvedValue({ uri: "file://small.jpg" });
    await expect(captureSnapPhoto("camera")).resolves.toEqual({
      status: "photoUnreadable",
    });
  });

  it("onPicked hands over the picked file before the downscale starts", async () => {
    const order: string[] = [];
    manipulate.mockImplementation(async () => {
      order.push("downscale");
      return { uri: "file://small.jpg", base64: "B64" };
    });
    const onPicked = jest.fn(() => order.push("picked"));
    await captureSnapPhoto("library", onPicked);
    expect(onPicked).toHaveBeenCalledWith({
      uri: "file://lib.jpg",
      width: 4000,
      height: 3000,
    });
    expect(order).toEqual(["picked", "downscale"]);
  });

  it("onPicked isn't called when nothing was picked", async () => {
    picker.launchCameraAsync.mockResolvedValue({ canceled: true } as never);
    const onPicked = jest.fn();
    await captureSnapPhoto("camera", onPicked);
    expect(onPicked).not.toHaveBeenCalled();
  });
});

describe("snapStartFrom", () => {
  it("maps each result to what the sheet opens with; cancelled opens nothing", () => {
    expect(snapStartFrom({ status: "photo", photo: PHOTO.photo })).toEqual(
      PHOTO,
    );
    expect(snapStartFrom({ status: "cameraDenied" })).toEqual({
      kind: "cameraDenied",
    });
    expect(snapStartFrom({ status: "cameraUnavailable" })).toEqual({
      kind: "cameraUnavailable",
    });
    expect(snapStartFrom({ status: "photoUnreadable" })).toEqual({
      kind: "photoUnreadable",
    });
    expect(snapStartFrom({ status: "cancelled" })).toBeNull();
  });
});

describe("useSnapPhotoCapture().start — one tap to the camera or library", () => {
  async function start(slot = "lunch" as const, mealId?: string | null) {
    const { result } = renderHook(() => useSnapPhotoCapture());
    await act(async () => {
      await result.current.start(slot, mealId);
    });
  }

  it("Take photo opens the camera, then the Snap sheet with the photo, slot and meal", async () => {
    answerSheet(0);
    await start("lunch", "um-1");
    expect(picker.launchCameraAsync).toHaveBeenCalled();
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
    const s = useFuelSheets.getState();
    expect(s.sheet).toBe("snap");
    expect(s.slot).toBe("lunch");
    expect(s.userMealId).toBe("um-1");
    expect(s.snapStart).toEqual(PHOTO);
  });

  it("Choose from photo library opens the picker, then the Snap sheet", async () => {
    answerSheet(1);
    await start();
    expect(picker.launchImageLibraryAsync).toHaveBeenCalled();
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    expect(useFuelSheets.getState().snapStart).toEqual(PHOTO);
  });

  it("Brad, 15 Dec: the sheet opens with the picked photo BEFORE the slow downscale resolves", async () => {
    let finish!: (v: unknown) => void;
    manipulate.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    answerSheet(1);
    const { result } = renderHook(() => useSnapPhotoCapture());
    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.start("lunch", "um-1");
      // Let the choice and picker settle; the downscale is still running.
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(manipulate).toHaveBeenCalled();
    let s = useFuelSheets.getState();
    expect(s.sheet).toBe("snap");
    expect(s.userMealId).toBe("um-1");
    expect(s.snapStart).toEqual({
      kind: "preparing",
      preview: { uri: "file://lib.jpg", width: 4000, height: 3000 },
    });
    await act(async () => {
      finish({ uri: "file://small.jpg", base64: "B64" });
      await pending;
    });
    s = useFuelSheets.getState();
    expect(s.sheet).toBe("snap");
    expect(s.snapStart).toEqual(PHOTO);
    expect(s.userMealId).toBe("um-1");
  });

  it("closing the sheet while the photo is prepared drops it: nothing reopens", async () => {
    let finish!: (v: unknown) => void;
    manipulate.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    answerSheet(0);
    const { result } = renderHook(() => useSnapPhotoCapture());
    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.start("lunch");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(useFuelSheets.getState().sheet).toBe("snap");
    act(() => useFuelSheets.getState().close());
    await act(async () => {
      finish({ uri: "file://small.jpg", base64: "B64" });
      await pending;
    });
    expect(useFuelSheets.getState().sheet).toBeNull();
    expect(useFuelSheets.getState().snapStart).toBeNull();
  });

  it("a photo that can't be encoded after opening shows the error, not a stuck loader", async () => {
    manipulate.mockResolvedValue({ uri: "file://small.jpg" });
    answerSheet(1);
    await start();
    expect(useFuelSheets.getState().sheet).toBe("snap");
    expect(useFuelSheets.getState().snapStart).toEqual({
      kind: "photoUnreadable",
    });
  });

  it("Cancel at the choice opens nothing, not even the camera", async () => {
    answerSheet(2);
    await start();
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("cancelling the camera or the picker leaves no sheet open", async () => {
    picker.launchCameraAsync.mockResolvedValue({ canceled: true } as never);
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: true,
    } as never);
    answerSheet(0);
    await start();
    expect(useFuelSheets.getState().sheet).toBeNull();
    answerSheet(1);
    await start();
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("a refused camera opens the sheet at its denied stage", async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
    } as never);
    answerSheet(0);
    await start();
    expect(useFuelSheets.getState().sheet).toBe("snap");
    expect(useFuelSheets.getState().snapStart).toEqual({
      kind: "cameraDenied",
    });
  });

  it("an unreadable photo opens the sheet at an error instead of rejecting start()", async () => {
    manipulate.mockRejectedValue(new Error("unsupported image"));
    answerSheet(1);
    await expect(
      (async () => {
        await start();
      })(),
    ).resolves.toBeUndefined();
    expect(useFuelSheets.getState().sheet).toBe("snap");
    expect(useFuelSheets.getState().snapStart).toEqual({
      kind: "photoUnreadable",
    });
  });

  it("capture() returns what a sheet or screen starts with, or null on cancel", async () => {
    const { result } = renderHook(() => useSnapPhotoCapture());
    answerSheet(0);
    let got: unknown;
    await act(async () => {
      got = await result.current.capture();
    });
    expect(got).toEqual(PHOTO);
    answerSheet(2);
    await act(async () => {
      got = await result.current.capture();
    });
    expect(got).toBeNull();
    // capture() never opens the fuel sheet itself.
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("a double tap shows one choice, and a later tap shows it again", async () => {
    let answer: (i: number) => void = () => {};
    const sheet = jest
      .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
      .mockImplementation((_o, cb) => {
        answer = cb;
      });
    const { result } = renderHook(() => useSnapPhotoCapture());
    let first!: Promise<void>;
    act(() => {
      first = result.current.start("lunch");
      void result.current.start("lunch");
    });
    expect(sheet).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer(2);
      await first;
    });
    act(() => {
      void result.current.start("lunch");
    });
    expect(sheet).toHaveBeenCalledTimes(2);
  });
});

// PER-174: the Snap sheet draws the photo at its own shape.
describe("captureSnapPhoto — photo size (PER-174)", () => {
  it("keeps the downscaled photo's width and height", async () => {
    manipulate.mockResolvedValue({
      uri: "file://small.jpg",
      base64: "B64",
      width: 810,
      height: 1080,
    });
    await expect(captureSnapPhoto("camera")).resolves.toEqual({
      status: "photo",
      photo: {
        base64: "B64",
        mediaType: "image/jpeg",
        width: 810,
        height: 1080,
      },
    });
  });
});
