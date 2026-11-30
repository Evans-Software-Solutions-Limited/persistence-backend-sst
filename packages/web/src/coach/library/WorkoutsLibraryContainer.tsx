import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { isCoachApiError, newIdempotencyKey } from "../api/coachApi";
import { useOnline } from "../hooks/coachQueries";
import { clockTime } from "../lib/people";
import { Toast } from "../ui/parts";
import { useLibraryApi } from "./api";
import { AssignWorkoutContainer } from "./AssignWorkoutContainer";
import { programmesUsing } from "./programmes";
import {
  refreshWorkouts,
  useLibraryWorkouts,
  useProgrammeDetails,
  useProgrammes,
} from "./queries";
import { duplicateInput } from "./workoutBuilder";
import { WORKOUT_LIMIT } from "./WorkoutBuilderContainer";
import { WorkoutsLibrary } from "./WorkoutsLibrary";

/** C12e Library → Workouts (`/coach/library/workouts?workout=`). */
export function WorkoutsLibraryContainer() {
  const api = useLibraryApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const [search, setSearch] = useSearchParams();
  const list = useLibraryWorkouts();
  const programmes = useProgrammes();
  const details = useProgrammeDetails((programmes.data ?? []).map((p) => p.id));
  const [query, setQuery] = useState("");
  const [assignId, setAssignId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const all = list.data ?? null;
  const q = query.trim().toLowerCase();
  const shown = (all ?? []).filter(
    (w) => !q || w.name.toLowerCase().includes(q),
  );
  const selectedId = search.get("workout") ?? shown[0]?.id ?? null;
  const selected = all?.find((w) => w.id === selectedId) ?? null;

  const programmeCounts = new Map<string, number>();
  for (const d of details) {
    for (const id of new Set(d.workouts.map((w) => w.workoutId))) {
      programmeCounts.set(id, (programmeCounts.get(id) ?? 0) + 1);
    }
  }

  function show(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(null), 2500);
  }

  async function duplicate(id: string) {
    const source = all?.find((w) => w.id === id);
    if (!source) return;
    setBusy(true);
    setError(null);
    try {
      const copy = await api.createWorkout(
        duplicateInput(source),
        newIdempotencyKey(),
      );
      await refreshWorkouts(queryClient);
      setSearch({ workout: copy.id });
      show(`Created ${copy.name}`);
    } catch (e) {
      setError(
        isCoachApiError(e) && e.offline
          ? "You’re offline. Duplicating needs a connection."
          : isCoachApiError(e) && e.status === 402
            ? WORKOUT_LIMIT
            : "We couldn’t duplicate that workout. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const assigning = all?.find((w) => w.id === assignId) ?? null;

  return (
    <>
      <WorkoutsLibrary
        all={all}
        shown={shown}
        query={query}
        selected={selected}
        programmeCounts={programmeCounts}
        selectedUses={selected ? programmesUsing(selected.id, details) : []}
        offlineAsOf={
          online || !all
            ? null
            : list.dataUpdatedAt
              ? clockTime(list.dataUpdatedAt)
              : null
        }
        loadError={
          list.isError && !all
            ? "Couldn’t load your workouts. Check your connection and try again."
            : null
        }
        error={error}
        busy={busy}
        onQuery={setQuery}
        onClear={() => setQuery("")}
        onRetry={() => void list.refetch()}
        onCreate={() => void navigate("/coach/library/workouts/new")}
        onSelect={(id) => setSearch({ workout: id })}
        onEdit={(id) => void navigate(`/coach/library/workouts/${id}/edit`)}
        onDuplicate={(id) => void duplicate(id)}
        onAssign={setAssignId}
        onOpenProgramme={(id) =>
          void navigate(`/coach/library/programmes/${id}`)
        }
      />
      {assigning && (
        <AssignWorkoutContainer
          workoutId={assigning.id}
          workoutName={assigning.name}
          onDone={(message) => {
            setAssignId(null);
            show(message);
          }}
          onClose={() => setAssignId(null)}
        />
      )}
      {toast && <Toast text={toast} />}
    </>
  );
}
