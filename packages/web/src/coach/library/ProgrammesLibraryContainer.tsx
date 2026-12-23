import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import { useOnline } from "../hooks/coachQueries";
import { clockTime } from "../lib/people";
import { Toast } from "../ui/parts";
import { useLibraryApi } from "./api";
import { AssignProgrammeContainer } from "./AssignProgrammeContainer";
import { useDuplicateProgramme } from "./useDuplicateProgramme";
import { filterProgrammes, whoIsOn, type ProgrammeFilter } from "./programmes";
import {
  libraryKeys,
  refreshProgrammes,
  useLibraryWorkouts,
  useProgrammes,
} from "./queries";
import { ProgrammesLibrary, type DeleteAsk } from "./ProgrammesLibrary";

/** C12a Library → Programmes (`/coach/library/programmes`). */
export function ProgrammesLibraryContainer() {
  const t = useT();
  const api = useLibraryApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const list = useProgrammes();
  // C12a "Workouts 18" in the tabs; shared with the Workouts tab's read.
  const workouts = useLibraryWorkouts();
  const [filter, setFilter] = useState<ProgrammeFilter>("active");
  const [query, setQuery] = useState("");
  const [assignId, setAssignId] = useState<string | null>(null);
  const [deleteAsk, setDeleteAsk] = useState<DeleteAsk | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Hide the toast after 2.5 s. The timer is cleared when the toast changes or
  // the page unmounts, so it never sets state on an unmounted page.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const duplicate = useDuplicateProgramme();

  const all = list.data ?? null;
  const counts = {
    active: (all ?? []).filter((p) => p.activeClientCount > 0).length,
    drafts: (all ?? []).filter((p) => p.activeClientCount === 0).length,
  };

  function show(message: string) {
    setToast(message);
  }

  async function askDelete(id: string) {
    const programme = all?.find((p) => p.id === id);
    if (!programme) return;
    setError(null);
    if (programme.activeClientCount === 0) {
      setDeleteAsk({ programme, blockedBy: null });
      return;
    }
    // S11: name who is on it, from the programme's own read.
    try {
      const detail = await queryClient.fetchQuery({
        queryKey: libraryKeys.programme(id),
        queryFn: () => api.programme(id),
      });
      setDeleteAsk({
        programme,
        blockedBy: whoIsOn(detail.assignments) || null,
      });
    } catch {
      setDeleteAsk({
        programme,
        blockedBy: t("webCoachTools:programmes.clientsOnProgramme"),
      });
    }
  }

  async function confirmDelete() {
    if (!deleteAsk) return;
    setDeleting(true);
    try {
      await api.deleteProgramme(deleteAsk.programme.id);
      await refreshProgrammes(queryClient);
      setDeleteAsk(null);
      show(t("webCoachTools:programmes.deleted"));
    } catch (e) {
      if (isCoachApiError(e) && e.status === 409) {
        // Someone was assigned since the list loaded: say who, keep 409.
        await refreshProgrammes(queryClient);
        await askDelete(deleteAsk.programme.id);
        setDeleteAsk((ask) =>
          ask
            ? {
                ...ask,
                blockedBy:
                  ask.blockedBy ??
                  t("webCoachTools:programmes.clientsOnProgramme"),
              }
            : ask,
        );
      } else {
        setDeleteAsk(null);
        setError(
          isCoachApiError(e) && e.offline
            ? t("webCoachTools:programmes.offlineDelete")
            : t("webCoachTools:programmes.deleteFailed"),
        );
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <ProgrammesLibrary
        all={all}
        shown={all ? filterProgrammes(all, filter, query) : []}
        filter={filter}
        query={query}
        counts={counts}
        offlineAsOf={
          online || !all
            ? null
            : list.dataUpdatedAt
              ? clockTime(list.dataUpdatedAt)
              : null
        }
        loadError={
          list.isError && !all
            ? t("webCoachTools:programmes.loadListFailed")
            : null
        }
        error={error ?? duplicate.error}
        deleteAsk={deleteAsk}
        deleting={deleting}
        onFilter={setFilter}
        onQuery={setQuery}
        onClear={() => {
          // S3: clear the search; with no search, it's the filter that's empty.
          if (query) setQuery("");
          else setFilter(filter === "active" ? "drafts" : "active");
        }}
        onRetry={() => void list.refetch()}
        onNew={() => void navigate("/coach/library/programmes/new")}
        onOpen={(id) => void navigate(`/coach/library/programmes/${id}`)}
        onAssign={setAssignId}
        duplicating={duplicate.busy}
        onDuplicate={(id) =>
          void duplicate.run(id).then((copy) => {
            if (copy)
              show(t("webCoachTools:programmes.created", { name: copy.name }));
          })
        }
        onAskDelete={(id) => void askDelete(id)}
        onCancelDelete={() => setDeleteAsk(null)}
        onConfirmDelete={() => void confirmDelete()}
        workoutCount={workouts.data ? workouts.data.length : null}
      />
      {assignId && (
        <AssignProgrammeContainer
          programmeId={assignId}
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
