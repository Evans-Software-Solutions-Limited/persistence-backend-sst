import * as ImagePicker from "expo-image-picker";
import { runNativePermissionRequest } from "@/lib/nativePermissionQueue";
import { t } from "@persistence/i18n";
import { showPopUp } from "@/ui/components/foundation/popUpQueue";

/**
 * The app's photo-picking flow, shared by the profile picture
 * (`useAvatarUpload`) and progress photos (PER-137): a pop-up with
 * Camera / Photo Library / Cancel, then the permission prompt and the
 * system camera or photo picker (`expo-image-picker`, in 1.2.0).
 */

export type ImageSource = "camera" | "library";

export type PickImageResult =
  | { status: "picked"; asset: ImagePicker.ImagePickerAsset }
  | { status: "denied" }
  | { status: "cancelled" };

/** The Camera / Photo Library / Cancel pop-up. Resolves null on cancel. */
export function chooseImageSource(
  title: string,
  message = t("photo.chooseOption"),
): Promise<ImageSource | null> {
  return new Promise((resolve) => {
    showPopUp(
      title,
      message,
      [
        { text: t("photo.camera"), onPress: () => resolve("camera") },
        { text: t("photo.library"), onPress: () => resolve("library") },
        { text: t("cancel"), style: "cancel", onPress: () => resolve(null) },
      ],
      { onDismiss: () => resolve(null) },
    );
  });
}

/** Ask for permission, then open the system camera or photo picker. */
export async function pickImage(
  source: ImageSource,
  opts: {
    allowsEditing?: boolean;
    aspect?: [number, number];
    /** Also return the photo's EXIF (for the day it was taken). */
    exif?: boolean;
  } = {},
): Promise<PickImageResult> {
  // Through the shared queue: iOS drops a permission sheet shown while
  // another (ATT, notifications) is pending.
  const permission = await runNativePermissionRequest(() =>
    source === "camera"
      ? ImagePicker.requestCameraPermissionsAsync()
      : ImagePicker.requestMediaLibraryPermissionsAsync(),
  );
  if (!permission.granted) return { status: "denied" };
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    quality: 1,
    ...(opts.allowsEditing ? { allowsEditing: true, aspect: opts.aspect } : {}),
    ...(opts.exif ? { exif: true } : {}),
  };
  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets?.[0];
  return asset?.uri ? { status: "picked", asset } : { status: "cancelled" };
}
