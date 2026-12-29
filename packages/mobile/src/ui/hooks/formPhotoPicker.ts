import { chooseImageSource, pickImage } from "./imagePicker";
import { t } from "@persistence/i18n";
import { showPopUp } from "@/ui/components/foundation/popUpQueue";

/** A picked photo with the size the picker reported (0/undefined if none). */
export type PickedPhoto = { uri: string; width?: number; height?: number };

/**
 * The shared picker flow, keeping the picker's width and height so the
 * upload compression can cap the long edge without upscaling (PER-163:
 * chat photos). Null when nothing was picked.
 */
export async function pickFormPhotoAsset(): Promise<PickedPhoto | null> {
  const source = await chooseImageSource(t("photo.add"));
  if (!source) return null;
  const picked = await pickImage(source);
  if (picked.status === "denied") {
    showPopUp(
      t("photo.permissionRequired"),
      source === "camera"
        ? t("photo.cameraForPhoto")
        : t("photo.libraryForPhoto"),
    );
    return null;
  }
  if (picked.status !== "picked") return null;
  const { uri, width, height } = picked.asset;
  return { uri, width, height };
}

/**
 * PER-130: a photo question's picture, from the phone's own camera (or the
 * photo library), through the app's shared picker (`imagePicker.ts`,
 * PER-137): the Camera / Photo Library / Cancel alert, the permission
 * prompt, then the system camera or picker. Null when nothing was picked.
 */
export async function pickFormPhoto(): Promise<string | null> {
  const photo = await pickFormPhotoAsset();
  return photo ? photo.uri : null;
}
