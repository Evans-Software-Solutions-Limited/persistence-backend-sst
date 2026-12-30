import { renderHook } from "@testing-library/react-native";
import { Alert } from "react-native";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import {
  RESOURCE_IMAGE_JPEG_QUALITY,
  RESOURCE_IMAGE_MAX_EDGE,
  useResourceImagePicker,
} from "@/ui/hooks/useResourceImagePicker";

jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock("@/lib/nativePermissionQueue", () => ({
  runNativePermissionRequest: (fn: () => Promise<unknown>) => fn(),
}));
jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: "jpeg" },
}));

const picker = ImagePicker as jest.Mocked<typeof ImagePicker>;
const manipulate = ImageManipulator.manipulateAsync as jest.Mock;

function answer(button: string) {
  return jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => {
    buttons?.find((b) => b.text === button)?.onPress?.();
  });
}

describe("useResourceImagePicker (PER-143, PER-163)", () => {
  let fetchSpy: jest.SpyInstance;
  let sizes: Record<string, number>;

  beforeEach(() => {
    jest.clearAllMocks();
    sizes = {};
    fetchSpy = jest.spyOn(globalThis, "fetch").mockImplementation(
      async (uri: unknown) =>
        ({
          ok: true,
          status: 200,
          blob: async () => ({ size: sizes[uri as string] ?? 1 }),
        }) as never,
    );
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: true,
    } as never);
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    jest.restoreAllMocks();
  });

  it("converts the picked photo to a JPEG of at most 800 KB", async () => {
    answer("Photo Library");
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [
        { uri: "file:///in.heic", width: 4032, height: 3024, fileName: "a" },
      ],
    } as never);
    manipulate
      .mockResolvedValueOnce({ uri: "file:///big.jpg", width: 2048 })
      .mockResolvedValueOnce({ uri: "file:///ok.jpg", width: 2048 });
    sizes = { "file:///big.jpg": 1_500_000, "file:///ok.jpg": 640_000 };

    const { result } = renderHook(() => useResourceImagePicker());
    const out = await result.current.pick();

    expect(manipulate.mock.calls).toEqual([
      [
        "file:///in.heic",
        [{ resize: { width: RESOURCE_IMAGE_MAX_EDGE } }],
        { compress: RESOURCE_IMAGE_JPEG_QUALITY, format: "jpeg" },
      ],
      [
        "file:///in.heic",
        [{ resize: { width: RESOURCE_IMAGE_MAX_EDGE } }],
        { compress: 0.75, format: "jpeg" },
      ],
    ]);
    expect(out).toEqual({
      uri: "file:///ok.jpg",
      contentType: "image/jpeg",
      fileName: "a",
    });
  });

  it("keeps a small photo at its own size, with no file name", async () => {
    answer("Camera");
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: true,
    } as never);
    picker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file:///cam.jpg", width: 800, height: 600 }],
    } as never);
    manipulate.mockResolvedValueOnce({ uri: "file:///cam-out.jpg" });

    const { result } = renderHook(() => useResourceImagePicker());
    const out = await result.current.pick();

    // Never upscaled: no resize action for an 800 px photo.
    expect(manipulate).toHaveBeenCalledWith("file:///cam.jpg", [], {
      compress: RESOURCE_IMAGE_JPEG_QUALITY,
      format: "jpeg",
    });
    expect(out).toEqual({
      uri: "file:///cam-out.jpg",
      contentType: "image/jpeg",
      fileName: null,
    });
  });

  it("reports a photo it can't convert or shrink, and resolves null (no unhandled rejection)", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const alert = answer("Photo Library");
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file:///in.jpg", width: 4000, height: 3000 }],
    } as never);
    const { result } = renderHook(() => useResourceImagePicker());

    // The converted file can't be read.
    manipulate.mockResolvedValueOnce({ uri: "file:///gone.jpg" });
    fetchSpy.mockRejectedValueOnce(new Error("Photo file unreadable (404)"));
    await expect(result.current.pick()).resolves.toBeNull();
    expect(warn).toHaveBeenLastCalledWith(
      "[useResourceImagePicker] photo failed:",
      "read failed (file): Photo file unreadable (404)",
    );
    expect(alert).toHaveBeenLastCalledWith(
      "Something went wrong",
      "We couldn't use that photo. Please try again.",
      expect.any(Array),
      expect.anything(),
    );

    // Nothing gets under 800 KB (UploadImageTooLargeError).
    manipulate.mockResolvedValue({ uri: "file:///huge.jpg" });
    sizes = { "file:///huge.jpg": 5_000_000 };
    await expect(result.current.pick()).resolves.toBeNull();
    expect(warn).toHaveBeenLastCalledWith(
      "[useResourceImagePicker] photo failed:",
      "Photo is still 5000000 bytes after compression",
    );

    // A non-Error manipulator rejection is logged with its step.
    manipulate.mockRejectedValueOnce("native");
    await expect(result.current.pick()).resolves.toBeNull();
    expect(warn).toHaveBeenLastCalledWith(
      "[useResourceImagePicker] photo failed:",
      "encode failed (file): native",
    );
    expect(alert).toHaveBeenCalledTimes(6); // 3 source sheets + 3 alerts
  });

  it("resolves null on cancel, a cancelled picker, or refused permission", async () => {
    const { result } = renderHook(() => useResourceImagePicker());

    answer("Cancel");
    await expect(result.current.pick()).resolves.toBeNull();

    jest.restoreAllMocks();
    answer("Photo Library");
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: true,
    } as never);
    await expect(result.current.pick()).resolves.toBeNull();

    jest.restoreAllMocks();
    const alert = answer("Camera");
    picker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
    } as never);
    await expect(result.current.pick()).resolves.toBeNull();
    expect(alert).toHaveBeenLastCalledWith(
      "Permission required",
      "We need camera access to take a photo to share.",
      expect.any(Array),
      expect.anything(),
    );

    jest.restoreAllMocks();
    const alert2 = answer("Photo Library");
    picker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: false,
    } as never);
    await expect(result.current.pick()).resolves.toBeNull();
    expect(alert2).toHaveBeenLastCalledWith(
      "Permission required",
      "We need photo-library access to choose a photo to share.",
      expect.any(Array),
      expect.anything(),
    );
    expect(manipulate).not.toHaveBeenCalled();
  });
});
