import { useCallback, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { t as translate } from "@persistence/i18n";
import { useT } from "@/ui/hooks/useT";
import {
  changeProgressPhotoSetDateCommand,
  deleteProgressPhotoSetCommand,
  resolvePhotoSetId,
} from "@/application/commands/progressPhotos.command";
import type { ProgressPhotoPose } from "@/domain/models/progressPhotos";
import {
  photoDateLabel,
  weightVsLatestKg,
  type GallerySet,
} from "@/domain/services/progressPhotos.service";
import {
  fixedNumber,
  localDayISO,
  weightInUnit,
  type WeightUnit,
} from "@/shared/utils";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useProgressPhotos } from "@/ui/hooks/useProgressPhotos";
import {
  ProgressPhotoViewerPresenter,
  VIEWER_STAT,
} from "@/ui/presenters/progressPhotos/ProgressPhotoViewerPresenter";
import { POSE_LABEL, poseFromLabel, weightLabel } from "./progressPhotoViews";
import { showPopUp } from "@/ui/components/foundation";

/** "−0.5 kg" / "+0.3 kg" / "0.0 kg" in the athlete's unit. */
export function signedWeight(deltaKg: number, unit: WeightUnit): string {
  const value = weightInUnit(Math.abs(deltaKg), unit);
  const rounded = Math.round(value * 10) / 10;
  const sign = rounded === 0 ? "" : deltaKg < 0 ? "−" : "+";
  return `${sign}${fixedNumber(rounded, 1)} ${unit}`;
}

export function viewerData(
  set: GallerySet,
  latest: GallerySet,
  unit: WeightUnit,
): { value: string; label: string }[] {
  const delta = weightVsLatestKg(set, latest);
  return [
    {
      value: weightLabel(set.weightKg, unit) || "—",
      label: VIEWER_STAT.weight,
    },
    {
      value:
        set.bodyFat == null
          ? "—"
          : translate("train:photos.viewer.percent", {
              number: fixedNumber(set.bodyFat, 1),
            }),
      label: VIEWER_STAT.bodyFat,
    },
    {
      value:
        set.id === latest.id
          ? translate("train:photos.viewer.latest")
          : delta == null
            ? "—"
            : signedWeight(delta, unit),
      label: VIEWER_STAT.vsLatest,
    },
  ];
}

const POSE_KEYS = {
  front: "train:photos.pose.front",
  side: "train:photos.pose.side",
  back: "train:photos.pose.back",
} as const satisfies Record<ProgressPhotoPose, string>;

/** The empty viewer's controls do nothing. */
const noop = () => undefined;

/**
 * Y3c photo viewer — `/(app)/progress-photo-viewer?setId=&pose=` (PER-137).
 * Portrait (Brad, 15 Dec: landscape is for the compare's Side by side; the
 * gallery opens this from a date's "Edit", or a tile with one date). One
 * dropdown switches pose and date, changes the
 * set's day (Brad, 15 Dec, offline-safe); delete removes
 * the whole set (offline-safe) after a confirm.
 */
export function ProgressPhotoViewerContainer() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{ setId?: string; pose?: string }>();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const photos = useProgressPhotos();
  const profile = useProfilePage();
  const unit = profile.payload?.profile.weightUnit ?? "kg";

  const [setId, setSetId] = useState(params.setId ?? null);
  const [pose, setPose] = useState<ProgressPhotoPose>(
    poseFromLabel(params.pose),
  );
  const [open, setOpen] = useState(false);

  const sets = photos.sets;
  // A phone set that uploaded while open keeps showing under its server id.
  const currentId = setId ? resolvePhotoSetId(setId) : null;
  const set = sets.find((s) => s.id === currentId) ?? sets[0] ?? null;
  const latest = sets[0] ?? null;

  const reloadAll = photos.reloadAll;
  const onChangeDate = useCallback(
    (day: string) => {
      if (!set || !userId || day > localDayISO()) return;
      setOpen(false);
      changeProgressPhotoSetDateCommand(storage, userId, set.id, day);
      // Keep showing this set wherever it now sorts.
      setSetId(set.id);
      reloadAll();
    },
    [set, userId, storage, reloadAll],
  );
  const onDelete = useCallback(() => {
    if (!set || !userId) return;
    // PER-184: Delete sits in the dropdown now; close it under the confirm.
    setOpen(false);
    showPopUp(
      t("train:photos.viewer.deleteTitle"),
      t("train:photos.viewer.deleteBody", {
        date: photoDateLabel(set.takenOn),
      }),
      [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("delete"),
          style: "destructive",
          onPress: () => {
            deleteProgressPhotoSetCommand(storage, userId, set.id);
            const next = sets.find((s) => s.id !== set.id) ?? null;
            reloadAll();
            if (next) setSetId(next.id);
            else router.back();
          },
        },
      ],
    );
  }, [set, userId, storage, sets, reloadAll, router, t]);

  if (!set || !latest) {
    return (
      <ProgressPhotoViewerPresenter
        photo={null}
        pose={POSE_LABEL[pose]}
        dateLabel=""
        takenOn=""
        maxDate={localDayISO()}
        data={[]}
        accessibilityLabel={t("train:photos.viewer.noPhotos")}
        open={false}
        dates={[]}
        onClose={() => router.back()}
        onToggle={noop}
        onSelectPose={noop}
        onSelectDate={noop}
        onAdd={() => router.push("/(app)/progress-photos-add" as never)}
        onChangeDate={noop}
        onDelete={noop}
      />
    );
  }

  const photo = set.photos.find((p) => p.pose === pose) ?? set.photos[0];
  const dateLabel = photoDateLabel(set.takenOn, true);
  const weight = weightLabel(set.weightKg, unit);

  return (
    <ProgressPhotoViewerPresenter
      photo={photo ? { uri: photo.uri, cacheKey: photo.cacheKey } : null}
      pose={POSE_LABEL[pose]}
      dateLabel={dateLabel}
      takenOn={set.takenOn}
      maxDate={localDayISO()}
      data={viewerData(set, latest, unit)}
      accessibilityLabel={
        weight
          ? t("train:photos.viewer.labelWeight", {
              pose: t(POSE_KEYS[pose]),
              date: dateLabel,
              weight,
            })
          : t("train:photos.viewer.label", {
              pose: t(POSE_KEYS[pose]),
              date: dateLabel,
            })
      }
      open={open}
      dates={sets.map((s) => ({
        id: s.id,
        label: photoDateLabel(s.takenOn, true),
        weight: weightLabel(s.weightKg, unit),
        selected: s.id === set.id,
      }))}
      onClose={() => router.back()}
      onToggle={() => setOpen((o) => !o)}
      onSelectPose={(label) => setPose(poseFromLabel(label))}
      onSelectDate={(id) => {
        setSetId(id);
        setOpen(false);
      }}
      onAdd={() => router.push("/(app)/progress-photos-add" as never)}
      onChangeDate={onChangeDate}
      onDelete={onDelete}
    />
  );
}
