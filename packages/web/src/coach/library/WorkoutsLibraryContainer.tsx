import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { isCoachApiError, newIdempotencyKey } from "../api/coachApi";
import { useOnline } from "../hooks/coachQueries";
import { clockTime } from "../lib/people";
import { Toast } from "../ui/parts";
import { useLibraryApi } from "./api";
import { programmesUsing } from "./programmes";
import {
  refreshWorkouts,
  useLibraryWorkouts,
  useProgrammeDetails,
  useProgrammes,
} from "./queries";
import { duplicateInput } from "./workoutBuilder";
import { workoutLimitMessage } from "./workoutForm";
import { WorkoutsLibrary } from "./WorkoutsLibrary";

/** C12e Library → Workouts (`/coach/library/workouts?workout=`). */
export function WorkoutsLibraryContainer() {
  const t = useT();
  const api = useLibraryApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const [search, setSearch] = useSearchParams();
  const list = useLibraryWorkouts();
  const programmes = useProgrammes();
  const details = useProgrammeDetails((programmes.data ?? []).map((p) => p.id));
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Hide the toast after 2.5 s. The timer is cleared when the toast changes or
  // the page unmounts, so it never sets state on an unmounted page.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);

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
      show(t("webCoachTools:workouts.created", { name: copy.name }));
    } catch (e) {
      setError(
        isCoachApiError(e) && e.offline
          ? t("webCoachTools:workouts.offlineDuplicate")
          : isCoachApiError(e) && e.status === 402
            ? workoutLimitMessage()
            : t("webCoachTools:workouts.duplicateFailed"),
      );
    } finally {
      setBusy(false);
    }
  }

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
            ? t("webCoachTools:workouts.loadListFailed")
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
        onOpenProgramme={(id) =>
          void navigate(`/coach/library/programmes/${id}`)
        }
        programmeCount={programmes.data ? programmes.data.length : null}
      />
      {toast && <Toast text={toast} />}
    </>
  );
}
