import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import type {
  ClientWorkoutError,
  FinishedWorkout,
} from "@/domain/models/clientWorkout";
import {
  finishedDay,
  finishedRow,
  finishedStats,
  openProblem,
  refusedLine,
} from "@/domain/services/clientWorkoutView.service";
import { firstName } from "@/domain/services/coachQuickEdit.service";
import { useClientWorkoutEdit } from "@/state/client-workout-edit";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useOpenClientWorkout } from "@/ui/hooks/useOpenClientWorkout";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useT } from "@/ui/hooks/useT";
import { FinishedWorkoutPresenter } from "@/ui/presenters/coach/FinishedWorkoutPresenter";

/**
 * PER-262 (canvas C14g): a client's finished workout, read online. "Change
 * this workout" opens what the client has of it now; once that's saved, this
 * screen steps aside too, so the coach lands back where they started.
 */

type Loaded =
  | { status: "loading" }
  | { status: "problem"; error: ClientWorkoutError }
  | { status: "ready"; workout: FinishedWorkout };

export function FinishedWorkoutContainer() {
  const t = useT();
  const router = useRouter();
  const {
    id: clientId,
    sessionId,
    name,
    editKey,
  } = useLocalSearchParams<{
    id: string;
    sessionId: string;
    name?: string;
    editKey?: string;
  }>();
  const { api } = useAdapters();
  const unit = useProfilePage().payload?.profile.weightUnit ?? "kg";
  const { openWorkout } = useOpenClientWorkout();
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const who = firstName(name) ?? t("coach:words.thisClient");

  useEffect(() => {
    if (!clientId || !sessionId) return;
    let alive = true;
    void api.getClientFinishedWorkout(clientId, sessionId).then((r) => {
      if (!alive) return;
      setLoaded(
        r.ok
          ? { status: "ready", workout: r.value }
          : { status: "problem", error: r.error },
      );
    });
    return () => {
      alive = false;
    };
  }, [api, clientId, sessionId, attempt]);

  // The change made from here was saved: carry on back to the opener, which
  // takes the result.
  const opened = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!opened.current || !editKey) return;
      opened.current = false;
      if (
        useClientWorkoutEdit.getState().results[editKey] &&
        router.canGoBack()
      )
        router.back();
    }, [editKey, router]),
  );

  const workout = loaded.status === "ready" ? loaded.workout : null;
  const problem =
    loaded.status === "problem" ? openProblem(loaded.error) : null;
  return (
    <FinishedWorkoutPresenter
      status={loaded.status}
      eyebrow={[
        name ?? t("coach:calendar.client"),
        workout ? finishedDay(workout.completedAt) : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      name={workout?.name ?? ""}
      stats={workout ? finishedStats(workout, unit) : []}
      rows={
        workout
          ? workout.exercises.map((e, i) => {
              const row = finishedRow(e, i, unit);
              return {
                ...row,
                note: row.note
                  ? t("coach:clientWorkout.clientSaid", {
                      name: who,
                      text: row.note,
                    })
                  : null,
              };
            })
          : []
      }
      problem={
        problem === null || loaded.status !== "problem"
          ? null
          : problem === "refused"
            ? {
                text: refusedLine(loaded.error.serverCode, who),
                canRetry: false,
              }
            : { text: t("coach:quickEdit.loadFailed"), canRetry: true }
      }
      onRetry={() => {
        setLoaded({ status: "loading" });
        setAttempt((n) => n + 1);
      }}
      onChange={
        workout && (workout.currentWorkoutId ?? workout.workoutId)
          ? () => {
              opened.current = true;
              openWorkout({
                clientId,
                clientName: name ?? null,
                workoutId: (workout.currentWorkoutId ?? workout.workoutId)!,
                workoutName: workout.name,
                key: editKey,
              });
            }
          : null
      }
      onBack={() => router.back()}
    />
  );
}
