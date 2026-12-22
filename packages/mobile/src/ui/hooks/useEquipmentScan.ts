import { useCallback, useRef, useState } from "react";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useCameraPermissions } from "expo-camera";
import type { EquipmentScanDraft } from "@/domain/models/loadout";
import type { LoadoutApiError } from "@/domain/ports/api.port";
import { resizeToLongEdge } from "@/shared/utils";
import type {
  ScanErrorKind,
  ScanStage,
} from "@/ui/presenters/loadout/EquipmentScanSheetPresenter";
import { useAdapters } from "./useAdapters";

/** Long-edge cap + JPEG quality — design § 8.1's transport budget. */
const MAX_DIMENSION = 1080;
const JPEG_QUALITY = 0.7;

export function classifyScanError(error: LoadoutApiError): ScanErrorKind {
  if (error.code === "entitlement_denied") return "entitlement";
  if (error.status === 422) return "unreadable";
  if (error.status === 429) return "limit";
  if (error.status === 503) return "unavailable";
  return "generic";
}

/**
 * useEquipmentScan — one gym photo to a draft of the kit in it (T-3.4). Shared
 * by the Loadout scan sheet and the gym editor (PER-247), which each keep the
 * draft where they need it: `onDraft` hands it over with the photo's URI.
 *
 * `resizeToLongEdge` caps the real long edge and never upscales: the scan is
 * the app's dearest and slowest call, with a daily ceiling.
 */
export function useEquipmentScan(
  onDraft: (draft: EquipmentScanDraft, photoUri: string) => void,
) {
  const { api } = useAdapters();
  const [permission, requestPermission] = useCameraPermissions();
  const [stage, setStage] = useState<ScanStage>("capture");
  const [errorKind, setErrorKind] = useState<ScanErrorKind | null>(null);
  const deliver = useRef(onDraft);
  deliver.current = onDraft;
  /**
   * Bumped on every reset and every capture, so a settled request can tell
   * whether it still owns the screen.
   *
   * ⚠ Needed because the scan is the SLOWEST call in the app (E1: ~10 s mean)
   * and can be dismissed throughout. Without it: start a scan, dismiss, reopen
   * for a different room, and the first response paints the previous photo's
   * detections over the fresh one, as kit from another gym.
   */
  const runIdRef = useRef(0);

  /** Back to the camera, dropping any scan still running. */
  const reset = useCallback(() => {
    runIdRef.current += 1;
    setStage("capture");
    setErrorKind(null);
  }, []);

  const failWith = useCallback((kind: ScanErrorKind) => {
    setErrorKind(kind);
    setStage("error");
  }, []);

  const runScan = useCallback(
    async (uri: string, width: number, height: number) => {
      runIdRef.current += 1;
      const runId = runIdRef.current;
      const isCurrent = () => runIdRef.current === runId;

      setStage("scanning");
      setErrorKind(null);
      // ⚠ The whole body is guarded, and the `scanning` stage is why.
      // `manipulateAsync` THROWS on a corrupt or undecodable asset and on OOM
      // for a large image — and the stage has already been set, so an escaped
      // rejection leaves the screen on a spinner with no error branch, no
      // retry and no way out but dismissing it.
      try {
        const manipulated = await ImageManipulator.manipulateAsync(
          uri,
          resizeToLongEdge(width, height, MAX_DIMENSION),
          {
            compress: JPEG_QUALITY,
            format: ImageManipulator.SaveFormat.JPEG,
            base64: true,
          },
        );
        if (!isCurrent()) return;
        if (!manipulated.base64) return failWith("generic");
        const result = await api.scanEquipment({
          imageBase64: manipulated.base64,
          mediaType: "image/jpeg",
        });
        if (!isCurrent()) return;
        if (!result.ok) return failWith(classifyScanError(result.error));
        deliver.current(result.value, uri);
        setStage("draft");
      } catch {
        if (isCurrent()) failWith("generic");
      }
    },
    [api, failWith],
  );

  const pick = useCallback(
    async (open: () => Promise<ImagePicker.ImagePickerResult | null>) => {
      let result: ImagePicker.ImagePickerResult | null;
      try {
        // Throws outright when the camera is unavailable (simulator, in use by
        // another app). Unhandled, that is a rejection with no visible effect —
        // the user taps and nothing happens at all.
        result = await open();
      } catch {
        failWith("generic");
        return;
      }
      if (!result || result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset?.uri) return;
      await runScan(asset.uri, asset.width, asset.height);
    },
    [failWith, runScan],
  );

  // The system camera UI rather than an inline `<CameraView>`: the sheet is
  // ~88% of the screen with a scrolling body, which is the wrong frame for
  // composing the wide room shot the model needs (E1: framing is the single
  // biggest driver of recall on real photos).
  const onTakePhoto = useCallback(
    () =>
      pick(() =>
        ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 }),
      ),
    [pick],
  );

  const onPickFromLibrary = useCallback(
    () =>
      pick(async () => {
        const allowed = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!allowed.granted) return null;
        return ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          quality: 1,
        });
      }),
    [pick],
  );

  return {
    stage,
    errorKind,
    hasCameraPermission: permission?.granted ?? false,
    onRequestPermission: useCallback(
      () => void requestPermission(),
      [requestPermission],
    ),
    onTakePhoto: useCallback(() => void onTakePhoto(), [onTakePhoto]),
    onPickFromLibrary: useCallback(
      () => void onPickFromLibrary(),
      [onPickFromLibrary],
    ),
    reset,
  };
}
