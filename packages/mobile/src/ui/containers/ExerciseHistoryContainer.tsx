import { t } from "@persistence/i18n";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { remoteWorkout } from "@/application/queries/youRemote";
import { DAY_MS, type HistoryRange } from "@/domain/services/historyChart";
import { showPopUp } from "@/ui/components/foundation";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useExercise } from "@/ui/hooks/useExercise";
import { useExerciseHistory } from "@/ui/hooks/useExerciseHistory";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useLanguage } from "@/ui/hooks/useT";
import { useYouRemote } from "@/ui/hooks/useYouRemote";
import { ExerciseHistoryPresenter } from "@/ui/presenters/ExerciseHistoryPresenter";
import {
  exerciseFacts,
  exerciseHistoryView,
  exerciseMetrics,
  exerciseWorkoutView,
  firstMetric,
  type ExerciseMetric,
} from "@/ui/presenters/history/exerciseHistoryView";

/** `/(app)/exercises/[id]/history`, from the exercise page (PER-247). */
export function ExerciseHistoryContainer() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const { exercise } = useExercise(id || null);
  const history = useExerciseHistory(id);
  const weightUnit = useProfilePage().payload?.profile.weightUnit ?? "kg";
  const language = useLanguage();
  const remote = useYouRemote();
  const isFocused = useIsFocused();
  const [range, setRange] = useState<HistoryRange>("3m");
  const [chosen, setChosen] = useState<ExerciseMetric | null>(null);

  const category = exercise?.category ?? null;
  const { overview, workouts } = history;
  const shown = useMemo(() => {
    void language; // Its text follows the language.
    const points = overview?.points ?? [];
    const metrics = exerciseMetrics(
      category,
      points,
      (workouts ?? []).flatMap((w) => w.sets),
    );
    const metric =
      chosen && metrics.includes(chosen)
        ? chosen
        : firstMetric(metrics, points);
    return {
      metrics,
      metric,
      view: exerciseHistoryView(points, {
        metric,
        weightUnit,
        range,
        now: new Date(),
      }),
      facts: overview ? exerciseFacts(overview, metrics, weightUnit) : [],
    };
  }, [overview, workouts, category, chosen, weightUnit, range, language]);
  const { metrics } = shown;
  const rows = useMemo(() => {
    void language;
    return (workouts ?? []).map((w) =>
      exerciseWorkoutView(w, metrics, weightUnit),
    );
  }, [workouts, metrics, weightUnit, language]);

  // One tap at a time, until the workout has opened and closed again.
  const [openingId, setOpeningId] = useState<string | null>(null);
  const busy = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (isFocused) busy.current = false;
  }, [isFocused]);

  const onOpenWorkout = useCallback(
    async (workoutId: string) => {
      const workout = workouts?.find((w) => w.id === workoutId);
      if (!workout || !userId || busy.current) return;
      busy.current = true;
      // The workout's page shows what this phone logged or has read from the
      // server, and nothing at all otherwise: read its day first if needed.
      const at = Date.parse(workout.startedAt);
      const logged = storage
        .getTrainingLog(userId, {
          from: new Date(at - DAY_MS).toISOString(),
          to: new Date(at + DAY_MS).toISOString(),
        })
        .find((s) => s.id === workoutId || Date.parse(s.startedAt) === at);
      if (!logged && !remoteWorkout(workoutId)) {
        setOpeningId(workoutId);
        await remote.historyDay?.(workout.day);
        if (!live.current) return;
        setOpeningId(null);
        if (!remoteWorkout(workoutId)) {
          busy.current = false;
          showPopUp(
            t("train:exercise.history.openErrorTitle"),
            t("train:exercise.history.openErrorBody"),
          );
          return;
        }
      }
      router.push({
        pathname: "/(app)/history-workout",
        params: { id: logged?.id ?? workoutId, at: workout.startedAt },
      } as never);
    },
    [workouts, userId, storage, remote],
  );
  const onBack = useCallback(() => router.back(), []);

  const failure = history.error
    ? history.error.code === "network"
      ? "offline"
      : "error"
    : null;
  return (
    <ExerciseHistoryPresenter
      exerciseName={exercise?.name ?? null}
      status={
        workouts
          ? workouts.length
            ? "ready"
            : "empty"
          : (failure ?? "loading")
      }
      saved={failure}
      {...shown}
      onMetricChange={setChosen}
      range={range}
      onRangeChange={setRange}
      weightUnit={weightUnit}
      workouts={rows}
      openingId={openingId}
      hasMore={history.hasMore}
      isLoadingMore={history.isLoadingMore}
      moreFailed={history.moreFailed}
      isRefreshing={history.isRefreshing}
      onBack={onBack}
      onRefresh={history.refresh}
      onLoadMore={history.loadMore}
      onOpenWorkout={onOpenWorkout}
    />
  );
}
