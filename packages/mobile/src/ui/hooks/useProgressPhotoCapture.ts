import type { UploadFile } from "@/domain/models/uploadFile";
import { t } from "@persistence/i18n";
import { useCallback } from "react";
import type {
  PendingProgressPhoto,
  ProgressPhotoPose,
} from "@/domain/models/progressPhotos";
import { exifTakenOn } from "@/domain/services/progressPhotos.service";
import { localDayISO } from "@/shared/utils";
import { readLocalFile } from "@/shared/utils/localFile";
import { compressImageForUpload } from "@/shared/utils/uploadImage";
import { chooseImageSource, pickImage } from "./imagePicker";
import { showPopUp } from "@/ui/components/foundation/popUpQueue";

/** Design F: every photo is a JPEG with a long edge of at most 2048 px. */
export const PROGRESS_PHOTO_MAX_EDGE = 2048;
export const PROGRESS_PHOTO_JPEG_QUALITY = 0.85;

const SOURCE_TITLE_KEYS = {
  front: "train:photos.sourceTitle.front",
  side: "train:photos.sourceTitle.side",
  back: "train:photos.sourceTitle.back",
} as const satisfies Record<ProgressPhotoPose, string>;

/**
 * Convert a picked photo to a JPEG (long edge ≤ 2048 px, never upscaled) so
 * HEIC never reaches the server, and measure its size: the upload link pins
 * the exact byte count. Goes through the shared upload compression
 * (`compressImageForUpload`, PER-163), so the file is at most 800 KB.
 */
export async function prepareProgressPhoto(
  pose: ProgressPhotoPose,
  asset: { uri: string; width?: number; height?: number },
  readFile: (uri: string) => Promise<UploadFile> = readLocalFile,
): Promise<PendingProgressPhoto> {
  const out = await compressImageForUpload(
    asset,
    { maxEdge: PROGRESS_PHOTO_MAX_EDGE, quality: PROGRESS_PHOTO_JPEG_QUALITY },
    { read: readFile },
  );
  return {
    pose,
    uri: out.uri,
    bytes: out.bytes,
    width: out.width || null,
    height: out.height || null,
  };
}

/** A taken or picked photo, with the day its EXIF says it was taken. */
export type DatedProgressPhoto = {
  photo: PendingProgressPhoto;
  /** `YYYY-MM-DD` from the photo's EXIF, or null (none, or in the future). */
  takenOn: string | null;
};

/**
 * PER-137 (Y3b): take one pose through the app's photo-picking flow (the
 * same Camera / Photo Library alert and system picker as the profile
 * picture, `imagePicker.ts`), then convert it. Resolves null when the
 * athlete cancels or refuses permission. `captureDated` also reads the
 * photo's EXIF date (Brad, 15 Dec: older photos keep the day they were
 * taken).
 */
export function useProgressPhotoCapture(): {
  capture(pose: ProgressPhotoPose): Promise<PendingProgressPhoto | null>;
  captureDated(pose: ProgressPhotoPose): Promise<DatedProgressPhoto | null>;
} {
  const pick = useCallback(
    async (
      pose: ProgressPhotoPose,
      exif: boolean,
    ): Promise<DatedProgressPhoto | null> => {
      const source = await chooseImageSource(t(SOURCE_TITLE_KEYS[pose]));
      if (!source) return null;
      const picked = await pickImage(source, exif ? { exif: true } : {});
      if (picked.status === "denied") {
        showPopUp(
          t("photo.permissionRequired"),
          source === "camera"
            ? t("train:photos.cameraAccess")
            : t("train:photos.libraryAccess"),
        );
        return null;
      }
      if (picked.status === "cancelled") return null;
      return {
        photo: await prepareProgressPhoto(pose, picked.asset),
        takenOn: exif ? exifTakenOn(picked.asset.exif, localDayISO()) : null,
      };
    },
    [],
  );
  const capture = useCallback(
    async (pose: ProgressPhotoPose) => (await pick(pose, false))?.photo ?? null,
    [pick],
  );
  const captureDated = useCallback(
    (pose: ProgressPhotoPose) => pick(pose, true),
    [pick],
  );
  return { capture, captureDated };
}
