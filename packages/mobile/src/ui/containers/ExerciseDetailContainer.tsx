import { t } from "@persistence/i18n";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Linking } from "react-native";

import { showPopUp } from "@/ui/components/foundation";
import { ExerciseDetailPresenter } from "@/ui/presenters/ExerciseDetailPresenter";
import { useAuth } from "@/ui/hooks/useAuth";
import { useExercise } from "@/ui/hooks/useExercise";
import { useExercisePerformanceSummary } from "@/ui/hooks/useExercisePerformanceSummary";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useGetPRHistory } from "@/ui/hooks/useGetPRHistory";
import { exerciseRecordCards } from "@/ui/presenters/exerciseRecordCards";
import { useLanguage } from "@/ui/hooks/useT";
import { exerciseMedia } from "@/domain/services/exerciseMedia.service";

/**
 * <ExerciseDetailContainer> — wires the `/(app)/exercises/[id]` route to the
 * cache-first `useExercise` read. Pushed from the Train > Exercises list
 * (and stacked under a workout when an exercise is opened from a workout's
 * detail), so Back returns to whatever pushed it.
 *
 * Ownership = `exercise.createdBy === session.userId`; only owners see the Edit
 * affordance (AC 7.3) and only owners can open the editor route.
 *
 * Spec: specs/04-workout-management/requirements.md STORY-007
 */
export function ExerciseDetailContainer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exerciseId = id ?? null;
  const { api } = useAdapters();
  const { exercise, isLoading, error, refresh } = useExercise(exerciseId);
  const performance = useExercisePerformanceSummary(exerciseId);
  const profile = useProfilePage();
  // The server applies this limit after exercise scoping. Filtering a global
  // top-N list here made long-standing records disappear once other exercises
  // produced enough newer PRs.
  const prHistory = useGetPRHistory(50, exerciseId);
  const { session } = useAuth();
  const isFocused = useIsFocused();
  // Never say "no records yet" before the server has answered once.
  const recordsAsked = useRef(false);
  if (!prHistory.isStale || prHistory.error) recordsAsked.current = true;
  const language = useLanguage();
  const weightUnit = profile.payload?.profile.weightUnit ?? "kg";
  const estimate = performance.data?.estimatedOneRepMax ?? null;
  const records = useMemo(() => {
    void language; // The labels follow the language.
    return exerciseRecordCards(prHistory.data ?? [], estimate, weightUnit);
  }, [prHistory.data, estimate, weightUnit, language]);
  const trackedEstimateRef = useRef<string | null>(null);

  useEffect(() => {
    const oneRepMax = performance.data?.estimatedOneRepMax;
    if (!exerciseId || !oneRepMax) return;
    const key = `${exerciseId}:${oneRepMax.estimateKg}`;
    if (trackedEstimateRef.current === key) return;
    trackedEstimateRef.current = key;
    void api.trackAnalyticsEvent({ name: "estimated_1rm_banner_viewed" });
  }, [api, exerciseId, performance.data?.estimatedOneRepMax]);

  const isOwner =
    exercise !== null &&
    exercise.createdBy !== null &&
    exercise.createdBy === session?.userId;

  const onClose = useCallback(() => router.back(), []);
  // Only rendered behind the owner+exercise gate (`isOwner` requires a loaded
  // exercise, which requires a non-null id), so `exerciseId` is always set here.
  const onEdit = useCallback(() => {
    router.push(`/(app)/exercises/${exerciseId}/edit` as never);
  }, [exerciseId]);
  const onViewHistory = useCallback(() => {
    router.push(`/(app)/exercises/${exerciseId}/history` as never);
  }, [exerciseId]);
  const onRetry = useCallback(() => {
    void refresh();
  }, [refresh]);
  // No in-app video player is installed, so a video demonstration opens in
  // the system handler. (A GIF or still in `videoUrl` shows inline instead —
  // see `exerciseMedia`.)
  const videoUrl = exercise ? exerciseMedia(exercise).videoUrl : null;
  const onOpenVideo = useCallback(() => {
    if (!videoUrl) return;
    void Linking.openURL(videoUrl).catch(() => {
      showPopUp(
        t("train:exercise.detail.videoError"),
        t("train:exercise.detail.videoErrorBody"),
      );
    });
  }, [videoUrl]);

  return (
    <ExerciseDetailPresenter
      exercise={exercise}
      isLoading={isLoading}
      error={error}
      isOwner={isOwner}
      onClose={onClose}
      onEdit={onEdit}
      onOpenVideo={onOpenVideo}
      onRetry={onRetry}
      records={records}
      recordsStatus={
        !recordsAsked.current || prHistory.isRefreshing || performance.isLoading
          ? "loading"
          : prHistory.error || performance.error
            ? "error"
            : "ready"
      }
      isFocused={isFocused}
      onViewHistory={onViewHistory}
    />
  );
}
