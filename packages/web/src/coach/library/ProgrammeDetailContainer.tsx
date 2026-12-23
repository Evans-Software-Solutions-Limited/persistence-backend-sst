import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import { useOnline } from "../hooks/coachQueries";
import { clockTime } from "../lib/people";
import { LoadError, Loading, Toast } from "../ui/parts";
import { useLibraryApi } from "./api";
import { AssignProgrammeContainer } from "./AssignProgrammeContainer";
import { ProgrammeDetail } from "./ProgrammeDetail";
import { workoutsById } from "./programmes";
import { refreshProgrammes, useLibraryWorkouts, useProgramme } from "./queries";
import { useDuplicateProgramme } from "./useDuplicateProgramme";

/** C12b Programme detail (`/coach/library/programmes/:programId`). */
export function ProgrammeDetailContainer() {
  const t = useT();
  const { programId } = useParams();
  const api = useLibraryApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const detail = useProgramme(programId);
  const workouts = useLibraryWorkouts();
  const duplicate = useDuplicateProgramme();
  const [assigning, setAssigning] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Hide the toast after 2.5 s. The timer is cleared when the toast changes or
  // the page unmounts, so it never sets state on an unmounted page.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function show(message: string) {
    setToast(message);
  }

  if (!detail.data) {
    if (detail.isError) {
      const gone = isCoachApiError(detail.error) && detail.error.status === 404;
      return (
        <LoadError
          message={
            gone
              ? t("webCoachTools:programmes.notInLibrary")
              : t("webCoachTools:programmes.loadFailed")
          }
          onRetry={() => void detail.refetch()}
        />
      );
    }
    return <Loading />;
  }

  const prog = detail.data;
  const removing = prog.assignments.find((a) => a.id === removeId) ?? null;

  async function confirmRemove() {
    if (!removing) return;
    setRemoveBusy(true);
    setError(null);
    try {
      await api.unassignProgramme(prog.id, removing.id);
      await refreshProgrammes(queryClient);
      show(
        removing.clientName
          ? t("webCoachTools:programmes.removed", { name: removing.clientName })
          : t("webCoachTools:programmes.clientRemoved"),
      );
    } catch (e) {
      setError(
        isCoachApiError(e) && e.offline
          ? t("webCoachTools:programmes.offlineRemove")
          : t("webCoachTools:programmes.removeFailed"),
      );
    } finally {
      setRemoveBusy(false);
      setRemoveId(null);
    }
  }

  return (
    <>
      <ProgrammeDetail
        key={prog.id}
        programme={prog}
        workouts={workoutsById(workouts.data)}
        offlineAsOf={
          online
            ? null
            : detail.dataUpdatedAt
              ? clockTime(detail.dataUpdatedAt)
              : null
        }
        error={error ?? duplicate.error}
        removing={removing}
        removeBusy={removeBusy}
        onEdit={() =>
          void navigate(`/coach/library/programmes/${prog.id}/edit`)
        }
        onAssign={() => setAssigning(true)}
        duplicating={duplicate.busy}
        onDuplicate={() =>
          void duplicate.run(prog.id).then((copy) => {
            if (copy) void navigate(`/coach/library/programmes/${copy.id}`);
          })
        }
        onOpenWorkout={(id) =>
          void navigate(`/coach/library/workouts?workout=${id}`)
        }
        onAskRemove={setRemoveId}
        onCancelRemove={() => setRemoveId(null)}
        onConfirmRemove={() => void confirmRemove()}
      />
      {assigning && (
        <AssignProgrammeContainer
          programmeId={prog.id}
          onDone={(message) => {
            setAssigning(false);
            show(message);
          }}
          onClose={() => setAssigning(false)}
        />
      )}
      {toast && <Toast text={toast} />}
    </>
  );
}
