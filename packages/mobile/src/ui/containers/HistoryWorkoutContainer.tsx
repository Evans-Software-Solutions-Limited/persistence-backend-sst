import { sessionDisplayName } from "@/domain/services/sessionService";
import { useMemo, useRef, useState } from "react";
import { Share } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import type { RecordResponseSummaryPR } from "@/domain/ports/storage.port";
import type { WorkoutSession } from "@/domain/models/session";
import {
  buildWorkoutSummary,
  muscleShare,
  sessionMuscleInputs,
  type SummaryRecord,
} from "@/domain/services/workoutSummary";
import { sessionTotals } from "@/domain/services/youPage";
import {
  remoteWorkout,
  remoteWorkoutRecords,
} from "@/application/queries/youRemote";
import { useAuth } from "@/ui/hooks/useAuth";
import { OnePhoneSavedContainer } from "@/ui/containers/onePhone/OnePhoneSavedContainer";
import { useOnePhoneSent } from "@/ui/hooks/useOnePhoneSession";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useTrainingLog } from "@/ui/hooks/useTrainingLog";
import { SessionSummaryPresenter } from "@/ui/presenters/SessionSummaryPresenter";
import { WorkoutDetailsPresenter } from "@/ui/presenters/WorkoutDetailsPresenter";

/** A workout's own record response entry as a summary record. */
export function toSummaryRecord(r: RecordResponseSummaryPR): SummaryRecord {
  return {
    exerciseId: r.exerciseId,
    exerciseName: r.exerciseName,
    recordType: r.recordType,
    newValue: r.newValue,
    previousValue: r.previousValue,
    setId: r.setId,
  };
}

/** The workout's 1-10 effort, or null when it has none. */
export function effortOf(w: WorkoutSession | null): number | null {
  const r = w?.rating;
  return typeof r === "number" && Number.isInteger(r) && r >= 1 && r <= 10
    ? r
    : null;
}

/**
 * <HistoryWorkoutContainer> — Y2b (PER-141): History → a past workout opens
 * the same end-of-workout carousel (`SessionSummaryPresenter`, PER-85 / row
 * 3c), from the phone's training log. Differences from the finish flow, per
 * the canvas: Close (×) instead of Continue, and the workout's name in the
 * top bar. Close returns to the same History day.
 *
 * The totals page shows the effort chip ("Effort 8/10 · Hard", PER-183)
 * from the rating kept on the workout's training log entry. A workout read
 * from the server, or logged before the phone kept the rating, has none.
 */
export function HistoryWorkoutContainer(props: { id?: string; at?: string }) {
  const params = useLocalSearchParams<{ id?: string; at?: string }>();
  const id = props.id ?? params.id;
  const at = props.at ?? params.at;
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const unit = useProfilePage().payload?.profile.weightUnit ?? "kg";
  // Read only the day the workout started (History passes it), not the
  // whole log.
  const range = useMemo(() => {
    const t = at ? Date.parse(at) : NaN;
    return Number.isFinite(t)
      ? { from: new Date(t - 86_400_000), to: new Date(t + 86_400_000) }
      : undefined;
  }, [at]);
  const log = useTrainingLog(userId, range);
  const [view, setView] = useState<"pages" | "details">("pages");

  // The sync can rename an offline workout (`local-…` → server id) while
  // this modal is open. Follow the rename by the workout's start, and never
  // drop a workout once shown: a blank modal has no Close button.
  const shown = useRef<WorkoutSession | null>(null);
  const workout = useMemo(() => {
    const prev = shown.current;
    const found =
      log.sessions.find((s) => s.id === id) ??
      (prev
        ? log.sessions.find((s) => s.startedAt === prev.startedAt)
        : null) ??
      // A workout History read from the server (BE-H1): an older month or
      // a new phone, never in this phone's log.
      remoteWorkout(id) ??
      // Opened by its start (PER-254): the sync has renamed it since.
      (props.at ? log.sessions.find((s) => s.startedAt === props.at) : null);
    shown.current = found ?? prev;
    return shown.current;
  }, [log.sessions, id, props.at]);
  // The workout's own records, "was" values included, as the finish shows.
  const records = useMemo(() => {
    const own =
      log.recordsBySession[workout?.id ?? ""] ?? log.recordsBySession[id ?? ""];
    // A workout read from the server carries its records with it.
    return own ? own.map(toSummaryRecord) : remoteWorkoutRecords(workout?.id);
  }, [log.recordsBySession, id, workout?.id]);
  const model = useMemo(
    () =>
      workout
        ? buildWorkoutSummary(
            workout,
            sessionTotals(workout).durationSeconds,
            records,
          )
        : null,
    [workout, records],
  );
  const muscles = useMemo(
    () =>
      muscleShare(workout ? sessionMuscleInputs(workout, log.musclesOf) : []),
    [workout, log.musclesOf],
  );

  // PER-254: logged for partners on this phone, it shows how each half stands.
  const sent = useOnePhoneSent(userId, workout);

  if (!model) return null;
  const rating = effortOf(workout);

  const close = () => router.back();
  const share = (message: string) => {
    void Share.share({ message }).catch(() => {});
  };

  if (sent && userId)
    return (
      <OnePhoneSavedContainer
        userId={userId}
        sent={sent}
        model={model}
        rating={rating}
        weightUnit={unit}
        onBack={close}
        onShare={share}
      />
    );
  if (view === "details")
    return (
      <WorkoutDetailsPresenter
        model={model}
        recordsCount={records.length}
        rating={rating}
        weightUnit={unit}
        onBack={() => setView("pages")}
        onShare={share}
      />
    );
  return (
    <SessionSummaryPresenter
      model={model}
      muscles={muscles}
      records={records}
      workoutsThisMonth={null}
      rating={rating}
      weightUnit={unit}
      title={sessionDisplayName(model.name)}
      onDetails={() => setView("details")}
      onClose={close}
      onShare={share}
    />
  );
}
