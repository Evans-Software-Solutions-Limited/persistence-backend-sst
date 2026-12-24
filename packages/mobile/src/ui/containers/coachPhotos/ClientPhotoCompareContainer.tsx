import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { CompareMode } from "@/domain/models/coachProgressPhotos";
import {
  chronological,
  compareStrip,
  photoForPose,
  pickCompareSide,
  placedComparePair,
} from "@/domain/services/coachProgressPhotos.service";
import { photoDateLabel } from "@/domain/services/progressPhotos.service";
import { weightInUnit, type WeightUnit } from "@/shared/utils";
import { useCoachClientPhotos } from "@/ui/hooks/useCoachClientPhotos";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useLandscapeWhile } from "@/ui/hooks/useLandscapeWhile";
import { useNoBackSwipeWhile } from "@/ui/hooks/useNoBackSwipeWhile";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { PhotoComparePresenter } from "@/ui/presenters/coachPhotos/PhotoComparePresenter";
import {
  POSE_LABEL,
  firstNameOf,
  photoView,
  photosState,
  poseKey,
  showingOffline,
} from "./coachPhotoViews";
import { useT } from "@/ui/hooks/useT";

/**
 * C3.4c photo compare (PER-138), `/clients/[id]/photos-compare`. Opens on
 * the first and latest sets (or `setId` against the latest), front pose
 * unless `pose` says otherwise. The coach places each side (Brad, 15 Dec):
 * tap a photo, then a date or thumbnail; ⇄ swaps. Reads the photos again on open, so view
 * links are fresh; the server's refusal replaces anything shown.
 */
export function ClientPhotoCompareContainer() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{
    id: string;
    name?: string;
    pose?: string;
    setId?: string;
  }>();
  const clientId = params.id ?? "";
  const online = useOnlineStatus();
  const weightUnit: WeightUnit =
    useProfilePage().payload?.profile.weightUnit ?? "kg";
  const photos = useCoachClientPhotos(clientId);
  const [pose, setPose] = useState(poseKey(params.pose));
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
  const pairIds: [string, string] | null =
    picked ??
    (params.setId && latestId && params.setId !== latestId
      ? [params.setId, latestId]
      : null);
  const pair = placedComparePair(sets, pairIds);
  const baseState = photosState(photos, online);
  const state = baseState === "ready" && !pair ? "single" : baseState;
  const side = (s: (typeof sets)[number]) => ({
    id: s.id,
    dateLabel: photoDateLabel(s.takenOn),
    photo: photoView(photoForPose(s, pose)),
  });
  const strip = pair
    ? compareStrip(...chronological(pair[0], pair[1]), (kg) =>
        weightInUnit(kg, weightUnit),
      )
    : null;
  const ids: [string, string] | null = pair ? [pair[0].id, pair[1].id] : null;

  return (
    <PhotoComparePresenter
      state={state}
      clientName={params.name || t("coach:calendar.client")}
      clientFirst={firstNameOf(params.name)}
      pose={POSE_LABEL[pose]}
      mode={mode}
      left={pair ? side(pair[0]) : null}
      right={pair ? side(pair[1]) : null}
      dates={sets.map((s) => ({
        id: s.id,
        dateLabel: photoDateLabel(s.takenOn),
      }))}
      strip={strip ? { ...strip, weightUnit } : null}
      thumbs={sets.map((s) => ({
        ...side(s),
        selected: pair ? pair.some((x) => x.id === s.id) : false,
      }))}
      wipe={wipe}
      offline={showingOffline(photos, online)}
      onBack={() => router.back()}
      onPose={(label) => setPose(poseKey(label))}
      onMode={setMode}
      onWipe={setWipe}
      onPick={(slot, id) => ids && setPicked(pickCompareSide(ids, slot, id))}
      onSwap={() => ids && setPicked([ids[1], ids[0]])}
      onRetry={() => void photos.refresh()}
    />
  );
}
