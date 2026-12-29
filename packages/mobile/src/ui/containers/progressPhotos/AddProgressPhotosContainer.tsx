import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { useT } from "@/ui/hooks/useT";
import {
  declinePhotoSharingCommand,
  grantPhotoSharingCommand,
  savePendingProgressPhotosCommand,
} from "@/application/commands/progressPhotos.command";
import {
  PROGRESS_PHOTO_POSES,
  type PendingProgressPhoto,
  type ProgressPhotoPose,
} from "@/domain/models/progressPhotos";
import {
  coachesToAskAboutSharing,
  photoDateLabel,
  weightNear,
} from "@/domain/services/progressPhotos.service";
import { localDayISO } from "@/shared/utils";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useGetBodyMeasurements } from "@/ui/hooks/useGetBodyMeasurements";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useProgressPhotoCapture } from "@/ui/hooks/useProgressPhotoCapture";
import { useProgressPhotos } from "@/ui/hooks/useProgressPhotos";
import { AddProgressPhotosPresenter } from "@/ui/presenters/progressPhotos/AddProgressPhotosPresenter";
import { POSE_LABEL, weightLabel } from "./progressPhotoViews";
import { showPopUp } from "@/ui/components/foundation";

/**
 * Y3b Add photos — `/(app)/progress-photos-add` (PER-137). Each slot takes
 * one pose with the phone's camera or library; the date defaults to today,
 * follows a library photo's EXIF date, and can be set to any past day
 * (Brad, 15 Dec); Save keeps the set on the
 * phone; the upload worker sends it once online. Athletes with a
 * coach who can't see their photos yet get the one-time sharing prompt.
 */
export function AddProgressPhotosContainer() {
  const t = useT();
  const router = useRouter();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const { captureDated } = useProgressPhotoCapture();
  // Mounted so the sharing status is fresh for the prompt.
  useProgressPhotos();
  const body = useGetBodyMeasurements();
  const profile = useProfilePage();
  const unit = profile.payload?.profile.weightUnit ?? "kg";

  const [photos, setPhotos] = useState<
    Partial<Record<ProgressPhotoPose, PendingProgressPhoto>>
  >({});
  const [busy, setBusy] = useState<ProgressPhotoPose | null>(null);
  const [saving, setSaving] = useState(false);
  const busyRef = useRef(false);

  const today = useMemo(() => localDayISO(), []);
  // Brad, 15 Dec: the day the photos were taken. Follows a picked photo's
  // EXIF date until the athlete picks a day themselves.
  const [takenOn, setTakenOn] = useState(today);
  const dateChosenRef = useRef(false);
  const weightKg = useMemo(
    () => weightNear(body.data ?? [], takenOn),
    [body.data, takenOn],
  );

  const onTakePose = useCallback(
    async (pose: ProgressPhotoPose) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(pose);
      try {
        const picked = await captureDated(pose);
        if (picked) {
          setPhotos((prev) => ({ ...prev, [pose]: picked.photo }));
          if (picked.takenOn && !dateChosenRef.current) {
            setTakenOn(picked.takenOn);
          }
        }
      } catch (err) {
        console.warn(
          "[AddProgressPhotos] capture failed:",
          err instanceof Error ? err.message : err,
        );
        showPopUp(t("somethingWentWrong"), t("train:photos.add.useFailed"));
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [captureDated, t],
  );

  const onChangeDate = useCallback(
    (day: string) => {
      if (day > today) return;
      dateChosenRef.current = true;
      setTakenOn(day);
    },
    [today],
  );

  const taken = PROGRESS_PHOTO_POSES.filter((p) => photos[p]).length;
  const canSave = taken === PROGRESS_PHOTO_POSES.length && userId !== null;

  const askToShare = useCallback(
    (uid: string) => {
      const cache = storage.getCachedProgressPhotos(uid);
      const trainerIds = coachesToAskAboutSharing(cache);
      if (trainerIds.length === 0) return;
      showPopUp(
        t("train:photos.add.sharingTitle"),
        // The app shows the wording the backend serves (`PHOTO_SHARING_COPY`,
        // approved by Brad on 26 Nov 2026); ours is only used if a cached
        // status has none.
        cache?.photoSharing?.copy || t("train:photos.add.sharingCopy"),
        [
          {
            text: t("train:photos.add.notNow"),
            style: "cancel",
            onPress: () => declinePhotoSharingCommand(storage, uid, trainerIds),
          },
          {
            text: t("train:photos.add.share"),
            onPress: () => grantPhotoSharingCommand(storage, uid, trainerIds),
          },
        ],
        { dismissible: false },
      );
    },
    [storage, t],
  );

  const onSave = useCallback(() => {
    if (!canSave || saving || !userId) return;
    setSaving(true);
    try {
      savePendingProgressPhotosCommand(storage, userId, {
        takenOn,
        photos: PROGRESS_PHOTO_POSES.map((p) => photos[p]!),
      });
    } catch (err) {
      setSaving(false);
      console.warn("[AddProgressPhotos] save failed:", err);
      showPopUp(t("somethingWentWrong"), t("train:photos.add.saveFailed"));
      return;
    }
    // The upload worker sees the new set and uploads it once online.
    router.back();
    askToShare(userId);
  }, [
    canSave,
    saving,
    userId,
    storage,
    takenOn,
    photos,
    router,
    askToShare,
    t,
  ]);

  return (
    <AddProgressPhotosPresenter
      slots={PROGRESS_PHOTO_POSES.map((pose) => ({
        pose,
        label: POSE_LABEL[pose],
        photo: photos[pose] ? { uri: photos[pose].uri } : null,
        busy: busy === pose,
      }))}
      dateLabel={
        takenOn === today
          ? t("train:photos.add.today", { date: photoDateLabel(today) })
          : photoDateLabel(takenOn, true)
      }
      takenOn={takenOn}
      maxDate={today}
      onChangeDate={onChangeDate}
      weightLabel={weightLabel(weightKg, unit) || "—"}
      canSave={canSave}
      ctaLabel={
        taken === PROGRESS_PHOTO_POSES.length
          ? t("train:photos.add.save")
          : t("train:photos.add.more", {
              number: PROGRESS_PHOTO_POSES.length - taken,
            })
      }
      isSaving={saving}
      onBack={() => router.back()}
      onTakePose={(pose) => void onTakePose(pose)}
      onSave={onSave}
    />
  );
}
