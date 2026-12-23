import { useState } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { messageAt } from "@/lib/form";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import { useOnline, useRoster } from "../hooks/coachQueries";
import { useLibraryApi } from "./api";
import {
  assignProgrammeError,
  assignProgrammeResolver,
  type AssignProgrammeValues,
} from "./assignForm";
import {
  AssignProgrammeDialog,
  type AssignFailure,
  type AssignOption,
} from "./AssignProgrammeDialog";
import { isLive, totalWorkouts } from "./programmes";
import { refreshProgrammes, useProgramme } from "./queries";

/**
 * C12d Assign programme: several clients at once, no start date (sequence
 * mode, PER-112), and the two Show in… switches. Each client is one call to
 * the existing assign route; refusals are listed per client (S10) and only
 * those clients stay picked.
 */
export function AssignProgrammeContainer({
  programmeId,
  initialClientIds = [],
  onDone,
  onClose,
}: {
  programmeId: string;
  /** PER-140: clients picked when it opens (from a client's page). */
  initialClientIds?: string[];
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const api = useLibraryApi();
  const queryClient = useQueryClient();
  const online = useOnline();
  const roster = useRoster();
  const detail = useProgramme(programmeId);
  const [query, setQuery] = useState("");
  const [failures, setFailures] = useState<AssignFailure[]>([]);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<AssignProgrammeValues>({
    resolver: assignProgrammeResolver,
    defaultValues: {
      clientIds: initialClientIds,
      showInPlan: true,
      showInLibrary: true,
    },
  });
  const values = form.watch();

  const onIt = new Set(
    (detail.data?.assignments ?? []).filter(isLive).map((a) => a.clientId),
  );
  const q = query.trim().toLowerCase();
  const options: AssignOption[] | null = roster.data
    ? roster.data.data
        .filter((c) => c.status === "active")
        .filter((c) => !q || c.name.toLowerCase().includes(q))
        .map((c) => ({
          id: c.id,
          name: c.name,
          initials: c.initials,
          onIt: onIt.has(c.id),
        }))
    : null;

  const total = detail.data ? totalWorkouts(detail.data) : null;
  const names = new Map(
    (roster.data?.data ?? []).map((c) => [c.id, c.name] as const),
  );

  async function submit(v: AssignProgrammeValues) {
    setError(null);
    setFailures([]);
    const failed: AssignFailure[] = [];
    const failedIds: string[] = [];
    let done = 0;
    for (const clientId of v.clientIds) {
      try {
        await api.assignProgramme(programmeId, {
          clientId,
          showInPlan: v.showInPlan,
          showInLibrary: v.showInLibrary,
        });
        done += 1;
      } catch (e) {
        if (isCoachApiError(e) && e.offline) {
          failedIds.push(clientId);
          setError(t("webCoachTools:assign.offline"));
          continue;
        }
        failedIds.push(clientId);
        failed.push({
          name: names.get(clientId) ?? t("webCoachTools:programmes.aClient"),
          message: assignProgrammeError(isCoachApiError(e) ? e.code : null),
        });
      }
    }
    if (done > 0) await refreshProgrammes(queryClient);
    if (failedIds.length === 0) {
      onDone(
        done === 1 && names.has(v.clientIds[0]!)
          ? t("webCoachTools:assign.assignedTo", {
              name: names.get(v.clientIds[0]!)!,
            })
          : t("webCoachTools:assign.assignedToCount", { count: done }),
      );
      return;
    }
    setFailures(failed);
    form.setValue("clientIds", failedIds);
  }

  return (
    <AssignProgrammeDialog
      programmeName={detail.data?.name ?? t("webCoachTools:say.programme")}
      workoutsLine={
        detail.data
          ? total === null
            ? t("webCoachTools:say.ongoing")
            : t("webCoachTools:programmes.workoutCount", { count: total })
          : null
      }
      query={query}
      options={options}
      selected={values.clientIds}
      showInPlan={values.showInPlan}
      showInLibrary={values.showInLibrary}
      fieldError={messageAt(form.formState.errors, "clientIds") ?? null}
      failures={failures}
      error={error}
      busy={form.formState.isSubmitting}
      offline={!online}
      onQuery={setQuery}
      onToggle={(id) => {
        const next = values.clientIds.includes(id)
          ? values.clientIds.filter((c) => c !== id)
          : [...values.clientIds, id];
        form.setValue("clientIds", next, {
          shouldValidate: form.formState.isSubmitted,
        });
      }}
      onShowInPlan={(v) => form.setValue("showInPlan", v)}
      onShowInLibrary={(v) => form.setValue("showInLibrary", v)}
      onSubmit={() => void form.handleSubmit(submit)()}
      onClose={onClose}
    />
  );
}
