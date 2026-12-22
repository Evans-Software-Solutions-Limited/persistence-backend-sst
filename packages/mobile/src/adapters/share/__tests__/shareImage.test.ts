import { Share } from "react-native";
import {
  loadImageShareNative,
  shareViewImage,
  type ImageShareNative,
} from "../shareImage";

const mockCaptureRef = jest.fn(
  async (_view: unknown, _options: unknown) => "file:///tmp/card.png",
);
const mockShareAsync = jest.fn(async (_uri: string, _options: unknown) => {});
const mockAvailable = jest.fn(async () => true);
jest.mock("react-native-view-shot", () => ({
  captureRef: (view: unknown, options: unknown) =>
    mockCaptureRef(view, options),
}));
jest.mock("expo-sharing", () => ({
  isAvailableAsync: () => mockAvailable(),
  shareAsync: (uri: string, options: unknown) => mockShareAsync(uri, options),
}));

let textShare: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  textShare = jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: "sharedAction", activityType: undefined });
});

function native(over: Partial<ImageShareNative> = {}): ImageShareNative {
  return {
    capture: jest.fn(async () => "file:///tmp/page.png"),
    available: jest.fn(async () => true),
    share: jest.fn(async () => {}),
    ...over,
  };
}

it("captures the view as a PNG and shares the file", async () => {
  const view = {};
  expect(await shareViewImage(view, "text")).toBe("image");
  expect(mockCaptureRef).toHaveBeenCalledWith(view, {
    format: "png",
    quality: 1,
    result: "tmpfile",
  });
  expect(mockShareAsync).toHaveBeenCalledWith("file:///tmp/card.png", {
    mimeType: "image/png",
    UTI: "public.png",
    dialogTitle: "Share workout",
  });
  expect(textShare).not.toHaveBeenCalled();
});

it.each([
  ["no view to capture", null, native()],
  ["no native modules", {}, null],
  ["sharing unavailable", {}, native({ available: async () => false })],
  [
    "a failed capture",
    {},
    native({
      capture: async () => {
        throw new Error("capture");
      },
    }),
  ],
  [
    "a failed image share",
    {},
    native({
      share: async () => {
        throw new Error("share");
      },
    }),
  ],
])("falls back to text with %s", async (_case, view, impl) => {
  expect(await shareViewImage(view, "Workout complete", impl)).toBe("text");
  expect(textShare).toHaveBeenCalledWith({ message: "Workout complete" });
});

it("swallows a dismissed text share", async () => {
  textShare.mockRejectedValueOnce(new Error("dismissed"));
  await expect(shareViewImage(null, "t", null)).resolves.toBe("text");
});

it("reports no native support when a module cannot load", () => {
  // A binary built before expo-sharing throws when its JS loads.
  expect(
    loadImageShareNative(() => {
      throw new Error("Cannot find native module 'ExpoSharing'");
    }),
  ).toBeNull();
  expect(loadImageShareNative()).not.toBeNull();
});
it("asks expo-sharing whether sharing is available", async () => {
  mockAvailable.mockResolvedValueOnce(false);
  expect(await loadImageShareNative()!.available()).toBe(false);
});
