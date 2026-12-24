import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { t as translate, translator } from "@persistence/i18n";
import { useT } from "@/ui/hooks/useT";
import { resolvePhotoSetId } from "@/application/commands/progressPhotos.command";
import type { CompareMode } from "@/domain/models/coachProgressPhotos";
import type { ProgressPhotoPose } from "@/domain/models/progressPhotos";
import {
  chronological,
  compareStrip,
  pickCompareSide,
  placedComparePair,
  type CompareStripSource,
} from "@/domain/services/coachProgressPhotos.service";
import {
  photoDateLabel,
  type GallerySet,
} from "@/domain/services/progressPhotos.service";
import { weightInUnit, type WeightUnit } from "@/shared/utils";
import { useLandscapeWhile } from "@/ui/hooks/useLandscapeWhile";
import { useNoBackSwipeWhile } from "@/ui/hooks/useNoBackSwipeWhile";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useProgressPhotos } from "@/ui/hooks/useProgressPhotos";
import { PhotoComparePresenter } from "@/ui/presenters/coachPhotos/PhotoComparePresenter";
import { POSE_LABEL, poseFromLabel } from "./progressPhotoViews";

/** ⚠ Not on a canvas (Brad, 15 Dec): the athlete's compare copy. */
export const OWN_COMPARE_FOOTNOTE = translator("en")(
  "train:photos.compare.footnote",
);
export function ownCompareSingleBody(count: number): string {
  return count === 0
    ? translate("train:photos.compare.none")
    : translate("train:photos.compare.one");
}

function stripSource(set: GallerySet): CompareStripSource {
  return {
    takenOn: set.takenOn,
    weight: set.weightKg == null ? null : { kg: set.weightKg },
    bodyFat: set.bodyFat == null ? null : { percentage: set.bodyFat },
  };
}

function sideOf(set: GallerySet, pose: ProgressPhotoPose) {
  const photo = set.photos.find((p) => p.pose === pose);
  return {
    id: set.id,
    dateLabel: photoDateLabel(set.takenOn),
    photo: photo ? { id: photo.cacheKey, uri: photo.uri } : null,
  };
}

/**
 * The athlete's own side-by-side compare — `/(app)/progress-photos-compare
 * ?setId=&pose=` (Brad, 15 Dec: "comparing doesn't let me click side by
 * side"). The coach's compare (C3.4c) in the athlete's colours, over the
 * gallery's sets (cached, offline too). Opens on the first and latest sets,
 * or `setId` against the latest (a gallery photo's tap); a date opens its
 * list, ⇄ swaps. Always opens on the Overview.
 */
export function ProgressPhotoCompareContainer() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{
    setId?: string;
    pose?: string;
  }>();
  const photos = useProgressPhotos();
  const weightUnit: WeightUnit =
    useProfilePage().payload?.profile.weightUnit ?? "kg";
  const [pose, setPose] = useState(poseFromLabel(params.pose));
  const [mode, setMode] = useState<CompareMode>("overview");
  // Side by side fills a landscape screen.
  useLandscapeWhile(mode === "side");
  // A drag on the wipe or a landscape photo moves the photo, never the
  // screen back (Brad, 15 Dec). The back button still works.
  useNoBackSwipeWhile(mode !== "overview");
  const [wipe, setWipe] = useState(0.5);
  const [picked, setPicked] = useState<[string, string] | null>(null);

  const sets = photos.sets;
  const latestId = sets[0]?.id ?? null;
  // A phone set that uploaded while open keeps its place under its server id.
  const openedId = params.setId ? resolvePhotoSetId(params.setId) : null;
  const pair = placedComparePair(
    sets,
    picked
      ? [resolvePhotoSetId(picked[0]), resolvePhotoSetId(picked[1])]
      : openedId && latestId && openedId !== latestId
        ? [openedId, latestId]
        : null,
  );
  const ids: [string, string] | null = pair ? [pair[0].id, pair[1].id] : null;
  const strip = pair
    ? compareStrip(
        ...chronological(stripSource(pair[0]), stripSource(pair[1])),
        (kg) => weightInUnit(kg, weightUnit),
      )
    : null;

  return (
    <PhotoComparePresenter
      state={pair ? "ready" : "single"}
      clientName={t("train:photos.gallery.title")}
      clientFirst={t("train:photos.compare.you")}
      accent="primary"
      footnote={t("train:photos.compare.footnote")}
      singleBody={ownCompareSingleBody(sets.length)}
      pose={POSE_LABEL[pose]}
      mode={mode}
      left={pair ? sideOf(pair[0], pose) : null}
      right={pair ? sideOf(pair[1], pose) : null}
      dates={sets.map((s) => ({
        id: s.id,
        dateLabel: photoDateLabel(s.takenOn),
      }))}
      strip={strip ? { ...strip, weightUnit } : null}
      thumbs={sets.map((s) => ({
        ...sideOf(s, pose),
        selected: ids ? ids.includes(s.id) : false,
      }))}
      wipe={wipe}
      offline={false}
      onBack={() => router.back()}
      onPose={(label) => setPose(poseFromLabel(label))}
      onMode={setMode}
      onWipe={setWipe}
      onPick={(slot, id) => ids && setPicked(pickCompareSide(ids, slot, id))}
      onSwap={() => ids && setPicked([ids[1], ids[0]])}
      onRetry={() => undefined}
    />
  );
}
