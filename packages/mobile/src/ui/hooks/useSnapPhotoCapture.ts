import { t } from "@persistence/i18n";
import { useCallback, useRef } from "react";
import { ActionSheetIOS, Platform } from "react-native";
import * as ImageManipulator from "expo-image-manipulator";
import type { MealSlot } from "@/domain/models/nutrition";
import { resizeToLongEdge } from "@/shared/utils";
import {
  useFuelSheets,
  type SnapPhoto,
  type SnapPreview,
  type SnapSheetStart,
  type SnapStart,
} from "@/state/fuel-sheets";
import { pickImage, type ImageSource } from "./imagePicker";
import { showPopUp } from "@/ui/components/foundation/popUpQueue";

/**
 * PER-165 (Brad, 2 Dec, approved change from legacy): one tap from a Snap
 * camera button gives the native choice — Take photo / Choose from photo
 * library / Cancel — and the camera or library opens straight away. The Snap
 * sheet opens only once there is a photo to analyse (or the camera was
 * refused or couldn't open), so cancelling at any step leaves nothing open.
 *
 * Shared by every entry point that opens the `"snap"` fuel sheet
 * (`useMealQuickActions` for Fuel and Add to a meal, and Quick-add), by the
 * sheet itself ("Choose another photo", the denied stage's buttons), and by
 * Recipe Snap (the Add-recipe menu's `capture()`, then the recipe-snap
 * screen). Callers keep their own offline and AI-gate checks first.
 */

/** Long-edge cap + JPEG quality for the downscale before the AI call —
 * specs/13-nutrition-tracking/design.md § Revised 2026-07-03 › Image transport.
 * `resizeToLongEdge` caps the real long edge and never upscales (spec-21
 * T-3.4). */
export const SNAP_MAX_DIMENSION = 1080;
export const SNAP_JPEG_QUALITY = 0.7;

/** Error copy shared by the Snap, Quick log and Recipe Snap screens: keys, so
 * a message held in state follows the language. */
export const SNAP_CAMERA_UNAVAILABLE_KEY = "fuel:snap.cameraUnavailable";
export const SNAP_PHOTO_UNREADABLE_KEY = "fuel:snap.photoUnreadable";

export type SnapCaptureResult =
  | { status: "photo"; photo: SnapPhoto }
  | { status: "cancelled" }
  | { status: "cameraDenied" }
  | { status: "cameraUnavailable" }
  | { status: "photoUnreadable" };

/**
 * The native choice. iOS: an action sheet. Android has no action sheet in
 * React Native, so it gets the app's existing pattern, an alert with the same
 * three buttons (`imagePicker.ts` › `chooseImageSource`). Resolves null on
 * Cancel or dismiss.
 */
export function chooseSnapSource(): Promise<ImageSource | null> {
  return new Promise((resolve) => {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [
            t("fuel:snap.takePhoto"),
            t("fuel:snap.chooseLibrary"),
            t("cancel"),
          ],
          cancelButtonIndex: 2,
        },
        (index) => {
          resolve(index === 0 ? "camera" : index === 1 ? "library" : null);
        },
      );
      return;
    }
    showPopUp(
      t("fuel:snap.chooserTitle"),
      undefined,
      [
        { text: t("fuel:snap.takePhoto"), onPress: () => resolve("camera") },
        {
          text: t("fuel:snap.chooseLibrary"),
          onPress: () => resolve("library"),
        },
        { text: t("cancel"), style: "cancel", onPress: () => resolve(null) },
      ],
      { onDismiss: () => resolve(null) },
    );
  });
}

/**
 * Ask for permission, open the phone's camera or photo library, then
 * downscale and compress the photo for `estimateFromPhoto`. A refused photo
 * library permission stays silent, as before; a refused camera permission
 * returns `cameraDenied` so the sheet can show its denied stage. A downscale
 * that throws (HEIC or an unreadable file, out of memory) is
 * `photoUnreadable`, never a rejection: callers fire this with `void`.
 *
 * Brad, 15 Dec: `onPicked` runs the moment the camera or library hands back
 * a photo, BEFORE the downscale and base64 encode (the slow part: seconds for
 * a full-size library photo), so a caller can show the analysing state with
 * the photo straight away.
 */
export async function captureSnapPhoto(
  source: ImageSource,
  onPicked?: (preview: SnapPreview) => void,
): Promise<SnapCaptureResult> {
  let picked: Awaited<ReturnType<typeof pickImage>>;
  try {
    picked = await pickImage(source);
  } catch (err) {
    // Throws when the camera is unavailable (simulator, in use elsewhere).
    if (source === "camera") return { status: "cameraUnavailable" };
    console.warn(
      "[Snap] photo library failed:",
      err instanceof Error ? err.message : err,
    );
    return { status: "cancelled" };
  }
  if (picked.status === "denied") {
    return source === "camera"
      ? { status: "cameraDenied" }
      : { status: "cancelled" };
  }
  if (picked.status === "cancelled") return { status: "cancelled" };
  const { asset } = picked;
  onPicked?.({ uri: asset.uri, width: asset.width, height: asset.height });
  let manipulated: ImageManipulator.ImageResult;
  try {
    manipulated = await ImageManipulator.manipulateAsync(
      asset.uri,
      resizeToLongEdge(asset.width, asset.height, SNAP_MAX_DIMENSION),
      {
        compress: SNAP_JPEG_QUALITY,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      },
    );
  } catch {
    return { status: "photoUnreadable" };
  }
  // The photo was picked (the sheet may already show it): no data to send
  // is an unreadable photo, not a cancel.
  if (!manipulated.base64) return { status: "photoUnreadable" };
  return {
    status: "photo",
    photo: {
      base64: manipulated.base64,
      mediaType: "image/jpeg",
      width: manipulated.width,
      height: manipulated.height,
    },
  };
}

/** The choice, then the camera or library. Cancelling the choice is `cancelled`. */
export async function chooseAndCaptureSnapPhoto(
  onPicked?: (preview: SnapPreview) => void,
): Promise<SnapCaptureResult> {
  const source = await chooseSnapSource();
  if (!source) return { status: "cancelled" };
  return captureSnapPhoto(source, onPicked);
}

/** What the sheet opens with for a capture result; null opens nothing. */
export function snapStartFrom(result: SnapCaptureResult): SnapStart | null {
  switch (result.status) {
    case "photo":
      return { kind: "photo", photo: result.photo };
    case "cameraDenied":
      return { kind: "cameraDenied" };
    case "cameraUnavailable":
      return { kind: "cameraUnavailable" };
    case "photoUnreadable":
      return { kind: "photoUnreadable" };
    default:
      return null;
  }
}

export function useSnapPhotoCapture(): {
  /** Choice → camera/library → open the Snap sheet. Gate-check first. */
  start: (
    slot: MealSlot,
    userMealId?: string | null,
    fromQuickActions?: boolean,
  ) => Promise<void>;
  /** Choice → camera/library → what a sheet or screen opens with, or null
   * (cancelled, or a choice already up). Gate-check first. */
  capture: () => Promise<SnapStart | null>;
} {
  const openSnap = useFuelSheets((s) => s.openSnap);
  // One choice at a time: a double tap must not stack two action sheets.
  const busyRef = useRef(false);

  const capture = useCallback(async () => {
    if (busyRef.current) return null;
    busyRef.current = true;
    try {
      return snapStartFrom(await chooseAndCaptureSnapPhoto());
    } finally {
      busyRef.current = false;
    }
  }, []);

  // Brad, 15 Dec: the sheet opens in its analysing state with the photo as
  // soon as the camera or library returns it; the downscale runs behind it
  // and then hands the sheet the photo to send (or the error). Closed in the
  // meantime: the result is dropped, so it can't reopen the sheet.
  const start = useCallback(
    async (
      slot: MealSlot,
      userMealId?: string | null,
      fromQuickActions?: boolean,
    ) => {
      const open = (start: SnapSheetStart) =>
        openSnap(start, slot, userMealId, fromQuickActions);
      if (busyRef.current) return;
      busyRef.current = true;
      try {
        // A holder, not a `let`: TS can't see the callback's assignment.
        const opened: { start: SnapSheetStart | null } = { start: null };
        const result = await chooseAndCaptureSnapPhoto((preview) => {
          const preparing: SnapSheetStart = { kind: "preparing", preview };
          opened.start = preparing;
          open(preparing);
        });
        const snapStart = snapStartFrom(result);
        const preparing = opened.start;
        if (preparing) {
          const now = useFuelSheets.getState();
          if (now.sheet !== "snap" || now.snapStart !== preparing) return;
          // Once picked, a capture ends in a photo or an error, never a
          // cancel; the fallback keeps the loader from ever sticking.
          open(snapStart ?? { kind: "photoUnreadable" });
          return;
        }
        if (snapStart) open(snapStart);
      } finally {
        busyRef.current = false;
      }
    },
    [openSnap],
  );

  return { start, capture };
}
