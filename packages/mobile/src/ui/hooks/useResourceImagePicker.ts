import { t } from "@persistence/i18n";
import { useCallback } from "react";
import { Alert } from "react-native";
import { compressImageForUpload } from "@/shared/utils/uploadImage";
import { chooseImageSource, pickImage } from "./imagePicker";

/** Library images: a JPEG with a long edge of at most 2048 px. */
export const RESOURCE_IMAGE_MAX_EDGE = 2048;
export const RESOURCE_IMAGE_JPEG_QUALITY = 0.85;

export type PickedResourceImage = {
  /** The converted JPEG on the phone. */
  uri: string;
  contentType: "image/jpeg";
  /** The picker's file name when it gives one (used for the name). */
  fileName: string | null;
};

/**
 * PER-143 "Upload" on iPhone: the app's own photo-picking flow (the Camera /
 * Photo Library alert and system picker, `imagePicker.ts`, in 1.2.0 — Brad,
 * 26 Nov: same picker as other image uploads), then a JPEG conversion so
 * HEIC never reaches the server (it takes JPEG, PNG and PDF). No document
 * picker: that would be a native change. Resolves null when cancelled.
 */
export function useResourceImagePicker(): {
  pick(): Promise<PickedResourceImage | null>;
} {
  const pick = useCallback(async () => {
    const source = await chooseImageSource(
      t("coachTools:resources.uploadPhoto"),
    );
    if (!source) return null;
    const picked = await pickImage(source);
    if (picked.status === "denied") {
      Alert.alert(
        t("photo.permissionRequired"),
        source === "camera"
          ? t("coachTools:resources.cameraAccess")
          : t("coachTools:resources.photosAccess"),
      );
      return null;
    }
    if (picked.status === "cancelled") return null;
    const { asset } = picked;
    // At most 800 KB (PER-163): the shared upload compression. A photo that
    // can't be converted, read or brought under the budget is reported here
    // and resolves null: the caller fires this with `void`, so a throw would
    // be an unhandled rejection with nothing shown to the coach.
    let out: Awaited<ReturnType<typeof compressImageForUpload>>;
    try {
      out = await compressImageForUpload(asset, {
        maxEdge: RESOURCE_IMAGE_MAX_EDGE,
        quality: RESOURCE_IMAGE_JPEG_QUALITY,
      });
    } catch (err) {
      console.warn(
        "[useResourceImagePicker] photo failed:",
        err instanceof Error ? err.message : err,
      );
      Alert.alert(
        t("somethingWentWrong"),
        t("coachTools:resources.photoFailed"),
      );
      return null;
    }
    return {
      uri: out.uri,
      contentType: "image/jpeg" as const,
      fileName: asset.fileName ?? null,
    };
  }, []);
  return { pick };
}
