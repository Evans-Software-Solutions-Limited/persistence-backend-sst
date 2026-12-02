import { useCallback, useRef } from "react";
import { ActionSheetIOS, Alert, Platform } from "react-native";
import * as ImageManipulator from "expo-image-manipulator";
import type { MealSlot } from "@/domain/models/nutrition";
import { resizeToLongEdge } from "@/shared/utils";
import {
  useFuelSheets,
  type SnapPhoto,
  type SnapStart,
} from "@/state/fuel-sheets";
import { pickImage, type ImageSource } from "./imagePicker";

/**
 * PER-165 (Brad, 2 Dec, approved change from legacy): one tap from a Snap
 * camera button gives the native choice — Take photo / Choose from photo
 * library / Cancel — and the camera or library opens straight away. The Snap
 * sheet opens only once there is a photo to analyse (or the camera was
 * refused or couldn't open), so cancelling at any step leaves nothing open.
 *
 * Shared by every entry point that opens the `"snap"` fuel sheet
 * (`useMealQuickActions` for Fuel and Add to a meal, and Quick-add) and by the
 * sheet itself ("Choose another photo", the denied stage's buttons). Callers
 * keep their own offline and AI-gate checks before calling `start`.
 */

/** Long-edge cap + JPEG quality for the downscale before the AI call —
 * specs/13-nutrition-tracking/design.md § Revised 2026-07-03 › Image transport.
 * `resizeToLongEdge` caps the real long edge and never upscales (spec-21
 * T-3.4). */
export const SNAP_MAX_DIMENSION = 1080;
export const SNAP_JPEG_QUALITY = 0.7;

export const SNAP_TAKE_PHOTO = "Take photo";
export const SNAP_CHOOSE_LIBRARY = "Choose from photo library";

export type SnapCaptureResult =
  | { status: "photo"; photo: SnapPhoto }
  | { status: "cancelled" }
  | { status: "cameraDenied" }
  | { status: "cameraUnavailable" };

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
          options: [SNAP_TAKE_PHOTO, SNAP_CHOOSE_LIBRARY, "Cancel"],
          cancelButtonIndex: 2,
        },
        (index) => {
          resolve(index === 0 ? "camera" : index === 1 ? "library" : null);
        },
      );
      return;
    }
    Alert.alert(
      "AI photo recognition",
      undefined,
      [
        { text: SNAP_TAKE_PHOTO, onPress: () => resolve("camera") },
        { text: SNAP_CHOOSE_LIBRARY, onPress: () => resolve("library") },
        { text: "Cancel", style: "cancel", onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

/**
 * Ask for permission, open the phone's camera or photo library, then
 * downscale and compress the photo for `estimateFromPhoto`. A refused photo
 * library permission stays silent, as before; a refused camera permission
 * returns `cameraDenied` so the sheet can show its denied stage.
 */
export async function captureSnapPhoto(
  source: ImageSource,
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
  const manipulated = await ImageManipulator.manipulateAsync(
    asset.uri,
    resizeToLongEdge(asset.width, asset.height, SNAP_MAX_DIMENSION),
    {
      compress: SNAP_JPEG_QUALITY,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    },
  );
  if (!manipulated.base64) return { status: "cancelled" };
  return {
    status: "photo",
    photo: { base64: manipulated.base64, mediaType: "image/jpeg" },
  };
}

/** The choice, then the camera or library. Cancelling the choice is `cancelled`. */
export async function chooseAndCaptureSnapPhoto(): Promise<SnapCaptureResult> {
  const source = await chooseSnapSource();
  if (!source) return { status: "cancelled" };
  return captureSnapPhoto(source);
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
    default:
      return null;
  }
}

export function useSnapPhotoCapture(): {
  /** Choice → camera/library → open the Snap sheet. Gate-check first. */
  start: (slot: MealSlot, userMealId?: string | null) => Promise<void>;
} {
  const openSnap = useFuelSheets((s) => s.openSnap);
  // One choice at a time: a double tap must not stack two action sheets.
  const busyRef = useRef(false);

  const start = useCallback(
    async (slot: MealSlot, userMealId?: string | null) => {
      if (busyRef.current) return;
      busyRef.current = true;
      try {
        const snapStart = snapStartFrom(await chooseAndCaptureSnapPhoto());
        if (snapStart) openSnap(snapStart, slot, userMealId);
      } finally {
        busyRef.current = false;
      }
    },
    [openSnap],
  );

  return { start };
}
