/* eslint-disable @typescript-eslint/no-require-imports -- Native modules load lazily so a binary without them still shares text. */
import { t } from "@persistence/i18n";
import { Share } from "react-native";

/** The two native calls an image share needs (PER-99). */
export interface ImageShareNative {
  capture(view: unknown): Promise<string>;
  available(): Promise<boolean>;
  share(uri: string, title: string): Promise<void>;
}

/**
 * react-native-view-shot and expo-sharing, or null on a binary built before
 * they were added (an OTA update can reach one): their JS throws on load
 * when the native side is missing.
 */
export function loadImageShareNative(
  modules: () => {
    viewShot: typeof import("react-native-view-shot");
    sharing: typeof import("expo-sharing");
  } = () => ({
    viewShot:
      require("react-native-view-shot") as typeof import("react-native-view-shot"),
    sharing: require("expo-sharing") as typeof import("expo-sharing"),
  }),
): ImageShareNative | null {
  try {
    const {
      viewShot: { captureRef },
      sharing,
    } = modules();
    return {
      capture: (view) =>
        captureRef(view as never, {
          format: "png",
          quality: 1,
          result: "tmpfile",
        }),
      available: () => sharing.isAvailableAsync(),
      share: (uri, title) =>
        sharing.shareAsync(uri, {
          mimeType: "image/png",
          UTI: "public.png",
          dialogTitle: title,
        }),
    };
  } catch {
    return null;
  }
}

/**
 * Shares a picture of `view` through the system sheet. Without a view, the
 * native modules or a working capture it shares `text` instead, so Share
 * always does something.
 */
export async function shareViewImage(
  view: unknown,
  text: string,
  native: ImageShareNative | null = loadImageShareNative(),
): Promise<"image" | "text"> {
  if (view && native) {
    try {
      if (await native.available()) {
        const uri = await native.capture(view);
        await native.share(uri, t("train:session.share.dialogTitle"));
        return "image";
      }
    } catch {
      // Fall through to text.
    }
  }
  await Share.share({ message: text }).catch(() => {});
  return "text";
}
