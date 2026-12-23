import { useCallback, useMemo } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useLanguage, useT } from "@/ui/hooks/useT";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useProgressPhotos } from "@/ui/hooks/useProgressPhotos";
import { ProgressPhotosGalleryPresenter } from "@/ui/presenters/progressPhotos/ProgressPhotosGalleryPresenter";
import type { PhotoPoseLabel } from "@/ui/presenters/progressPhotos/PhotoTile";
import { gallerySetView } from "./progressPhotoViews";

/**
 * Y3 Gallery — `/(app)/progress-photos` (PER-137). Cache-first: renders the
 * cached sets and the sets still on the phone at once, offline, and
 * refreshes the view links on focus.
 */
export function ProgressPhotosGalleryContainer() {
  const t = useT();
  const language = useLanguage();
  const router = useRouter();
  const photos = useProgressPhotos();
  const profile = useProfilePage();
  const unit = profile.payload?.profile.weightUnit ?? "kg";

  const sets = useMemo(() => {
    void language; // The dates and weights are written in it.
    return photos.sets.map((s) => gallerySetView(s, unit));
  }, [photos.sets, unit, language]);
  const hasUnsent = photos.sets.some((s) => s.upload !== "done");

  const reloadAll = photos.reloadAll;
  const refresh = photos.refresh;
  useFocusEffect(
    useCallback(() => {
      reloadAll();
      void refresh({ silent: true });
    }, [reloadAll, refresh]),
  );

  // Brad, 15 Dec: a photo opens the compare (Overview) on that date
  // against the latest; with one date there is nothing to compare, so the
  // viewer.
  const canCompare = sets.length >= 2;
  const onOpenPhoto = useCallback(
    (setId: string, pose: PhotoPoseLabel) =>
      router.push(
        (canCompare
          ? `/(app)/progress-photos-compare?setId=${encodeURIComponent(setId)}&pose=${pose.toLowerCase()}`
          : `/(app)/progress-photo-viewer?setId=${encodeURIComponent(setId)}&pose=${pose.toLowerCase()}`) as never,
      ),
    [router, canCompare],
  );
  const onEditSet = useCallback(
    (setId: string) =>
      router.push(
        `/(app)/progress-photo-viewer?setId=${encodeURIComponent(setId)}` as never,
      ),
    [router],
  );

  return (
    <ProgressPhotosGalleryPresenter
      sets={sets}
      // Copy not on the canvas — Brad to confirm. With no `expo-file-system`
      // import, unsent photos live in the phone's temporary storage.
      pendingWarning={
        hasUnsent ? t("train:photos.gallery.pendingWarning") : null
      }
      isRefreshing={photos.isRefreshing}
      onRefresh={() => void refresh()}
      onBack={() => router.back()}
      onAdd={() => router.push("/(app)/progress-photos-add" as never)}
      onOpenPhoto={onOpenPhoto}
      onEditSet={onEditSet}
      onCompare={
        canCompare
          ? () => router.push("/(app)/progress-photos-compare" as never)
          : null
      }
    />
  );
}
