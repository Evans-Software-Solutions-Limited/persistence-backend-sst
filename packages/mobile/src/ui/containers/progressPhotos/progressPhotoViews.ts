import { t } from "@persistence/i18n";
import type { ProgressPhotoPose } from "@/domain/models/progressPhotos";
import {
  photoDateLabel,
  type GallerySet,
} from "@/domain/services/progressPhotos.service";
import { formatWeight, type WeightUnit } from "@/shared/utils";
import type {
  PhotoPoseLabel,
  PhotoTileView,
} from "@/ui/presenters/progressPhotos/PhotoTile";
import type { GallerySetView } from "@/ui/presenters/progressPhotos/ProgressPhotosGalleryPresenter";

/** PER-137: shared view-model mapping for Y1's gallery row, Y3 and Y3c. */

export const POSE_LABEL: Record<ProgressPhotoPose, PhotoPoseLabel> = {
  front: "Front",
  side: "Side",
  back: "Back",
};

export function poseFromLabel(label: string | undefined): ProgressPhotoPose {
  switch (label?.toLowerCase()) {
    case "side":
      return "side";
    case "back":
      return "back";
    default:
      return "front";
  }
}

export function photoTiles(set: GallerySet): PhotoTileView[] {
  return set.photos.map((p) => ({
    pose: POSE_LABEL[p.pose],
    uri: p.uri,
    cacheKey: p.cacheKey,
  }));
}

export function weightLabel(kg: number | null, unit: WeightUnit): string {
  return kg == null ? "" : formatWeight(kg, unit);
}

export function gallerySetView(
  set: GallerySet,
  unit: WeightUnit,
): GallerySetView {
  return {
    id: set.id,
    dateLabel: photoDateLabel(set.takenOn),
    // ⚠ Not on the canvas: the upload state stands in for the weight.
    detail:
      set.upload === "uploading"
        ? t("train:photos.gallery.uploading")
        : set.upload === "failed"
          ? t("train:photos.gallery.uploadFailed")
          : weightLabel(set.weightKg, unit),
    photos: photoTiles(set),
  };
}
