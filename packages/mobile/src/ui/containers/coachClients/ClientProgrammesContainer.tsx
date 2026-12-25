import { useLanguage, useT } from "@/ui/hooks/useT";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useGetPrograms } from "@/ui/hooks/useGetPrograms";
import { useRefreshOnFocus } from "@/ui/hooks/useRefreshOnFocus";
import type { ProgramDetail } from "@/domain/models/program";
import type { ActiveProgramme } from "@/domain/models/progress";
import type { CoachClientAssignment } from "@/domain/ports/api.port";
import type { ClientWorkoutRow } from "@/domain/models/clientWorkout";
import { firstNameOf } from "@/ui/containers/coachPhotos/coachPhotoViews";
import {
  clientProgrammes,
  recordSlots,
  singleWorkouts,
} from "@/domain/services/coachClientProgrammes.service";
import { useCoachClientTrainingWeek } from "@/ui/hooks/useCoachClientSections";
import {
  heroLine,
  nextSession,
  type NextSession,
} from "@/domain/services/coachQuickEdit.service";
import { ClientNextSessionPresenter } from "@/ui/presenters/coach/ClientNextSessionPresenter";
import { ClientProgrammesPresenter } from "@/ui/presenters/coach/ClientProgrammesPresenter";
import { programmeLine } from "@/ui/presenters/coach/ClientTrainingPresenter";

/**
 * PER-140: fills the C3.1 Training tab's `programmes` slot (PER-151) on
 * iPhone. Reads the coach's programme list (cached), then the detail of each
 * programme with clients on it — the detail lists its workouts and each
 * client's Next (PER-152's `next`). The single workouts are their own read
 * (`?scope=single`): Client Detail's list stops at 20 rows, which a long
 * sequence programme fills. Online reads, refreshed with the screen
 * (`refreshKey`) and whenever Client Detail regains focus (back from a
 * session started here).
 */
export function ClientProgrammesContainer({
  clientId,
  clientName,
  activeProgramme,
  refreshKey,
  onAssignProgramme,
  onAssignWorkout,
  onStartSession,
  onSwap,
  onQuickEdit,
  onOpenWorkout,
}: {
  clientId: string;
  clientName: string | null;
  activeProgramme: ActiveProgramme | null;
  refreshKey: number;
  onAssignProgramme: () => void;
  onAssignWorkout: () => void;
  onStartSession: (workoutId: string) => void;
  /** PER-190: Swap on a single workout. */
  onSwap?: (assignment: CoachClientAssignment) => void;
  /** PER-214 (K3b): Quick edit on the Next hero; no handler, no hero. */
  onQuickEdit?: (next: NextSession) => void;
  /** PER-262 (C14a): open a workout to change it. */
  onOpenWorkout: (workout: { workoutId: string; name: string }) => void;
}) {
  const t = useT();
  const { api } = useAdapters();
  const programs = useGetPrograms(true);
  // PER-191: "Done · record" from the last 7 days' sessions that completed
  // a programme slot (cached read, shared with the Training tab's Last 7
  // days).
  const week = useCoachClientTrainingWeek(clientId);
  const records = useMemo(
    () => recordSlots(week.data?.sessions ?? []),
    [week.data],
  );
  useLanguage(); // The services below give text in it.
  const refreshPrograms = programs.refresh;
  const [details, setDetails] = useState<ProgramDetail[] | null>(null);
  const [singles, setSingles] = useState<CoachClientAssignment[] | null>(null);
  const [singlesFailed, setSinglesFailed] = useState(false);
  const singlesRequest = useRef(0);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [focus, setFocus] = useState(0);
  const request = useRef(0);
  // A failed re-read (focus, refresh) keeps what's on screen: the error
  // shows only when nothing has loaded yet (#598).
  const loaded = useRef({ details: false, singles: false });

  // Programmes with clients on them; the detail says which client.
  const liveIds = useMemo(
    () =>
      (programs.data ?? [])
        .filter((p) => p.activeClientCount > 0)
        .map((p) => p.id),
    [programs.data],
  );
  const idsKey = liveIds.join(",");

  useEffect(() => {
    if (refreshKey > 0) void refreshPrograms();
  }, [refreshKey, refreshPrograms]);

  // Back on Client Detail (e.g. after a session started here): the singles
  // and each programme's Next may have moved, so read them again.
  const onFocus = useCallback(() => {
    setFocus((n) => n + 1);
    void refreshPrograms();
  }, [refreshPrograms]);
  useRefreshOnFocus(onFocus);

  useEffect(() => {
    if (programs.data === null) return;
    const mine = ++request.current;
    const ids = idsKey ? idsKey.split(",") : [];
    void Promise.all(ids.map((id) => api.getProgram(id))).then((results) => {
      if (mine !== request.current) return;
      const ok = results.flatMap((r) => (r.ok ? [r.value] : []));
      // A programme deleted meanwhile reads as not found; skip it. Anything
      // else (offline, server) means the order can't be trusted.
      const broken = results.some(
        (r) => !r.ok && r.error.status !== 404 && r.error.code !== "not_found",
      );
      if (broken && loaded.current.details) return;
      setFailed(broken);
      setDetails(broken ? null : ok);
      if (!broken) loaded.current.details = true;
    });
  }, [api, idsKey, programs.data, refreshKey, retry, focus]);

  useEffect(() => {
    const mine = ++singlesRequest.current;
    void api.getClientSingleWorkouts(clientId).then((result) => {
      if (mine !== singlesRequest.current) return;
      if (!result.ok) {
        if (!loaded.current.singles) setSinglesFailed(true);
        return;
      }
      loaded.current.singles = true;
      setSinglesFailed(false);
      setSingles(result.value);
    });
  }, [api, clientId, refreshKey, retry, focus]);

  // PER-262: which workouts are the client's own version, and when each was
  // last done. The rows open without it, so a failure isn't shown.
  const [rows, setRows] = useState<ClientWorkoutRow[]>([]);
  useEffect(() => {
    let alive = true;
    void api.getClientWorkouts(clientId).then((r) => {
      if (alive && r.ok) setRows(r.value.workouts);
    });
    return () => {
      alive = false;
    };
  }, [api, clientId, refreshKey, retry, focus]);

  const onRetry = useCallback(() => {
    setFailed(false);
    setSinglesFailed(false);
    setRetry((n) => n + 1);
    void refreshPrograms();
  }, [refreshPrograms]);

  const status =
    failed || singlesFailed || (programs.data === null && programs.error)
      ? "error"
      : details === null || singles === null
        ? "loading"
        : "ready";

  // PER-214 (K3b): the client's Next and its exercise count. The count is
  // its own read of Next's workout; the hero shows without it meanwhile.
  const next = useMemo(
    () => (details ? nextSession(details, clientId) : null),
    [details, clientId],
  );
  const nextWorkoutId = next?.workoutId ?? null;
  const [exerciseCount, setExerciseCount] = useState<{
    workoutId: string;
    count: number;
  } | null>(null);
  useEffect(() => {
    if (!nextWorkoutId || !onQuickEdit) return;
    let alive = true;
    void api.getWorkout(nextWorkoutId).then((r) => {
      if (alive && r.ok)
        setExerciseCount({
          workoutId: nextWorkoutId,
          count: r.value.exercises.length,
        });
    });
    return () => {
      alive = false;
    };
  }, [api, nextWorkoutId, onQuickEdit, focus, refreshKey]);

  const hero =
    next && onQuickEdit ? (
      <ClientNextSessionPresenter
        name={next.workoutName}
        line={heroLine(
          next,
          exerciseCount?.workoutId === next.workoutId
            ? exerciseCount.count
            : null,
        )}
        onStartSession={() => onStartSession(next.workoutId)}
        onQuickEdit={() => onQuickEdit(next)}
      />
    ) : undefined;

  return (
    <ClientProgrammesPresenter
      hero={hero}
      status={status}
      programmes={details ? clientProgrammes(details, clientId, rows) : []}
      singles={singleWorkouts(singles ?? [])}
      fallbackLine={programmeLine(activeProgramme)}
      onAssignProgramme={onAssignProgramme}
      onAssignWorkout={onAssignWorkout}
      onStartSession={onStartSession}
      onOpenWorkout={onOpenWorkout}
      versionLabel={t("coach:clientWorkout.version", {
        name: firstNameOf(clientName),
      })}
      heroAssignmentId={next?.programmeAssignmentId ?? null}
      onSwap={onSwap}
      onRetry={onRetry}
      recordSlots={records}
    />
  );
}
