import { useEffect, useState } from "react";
import type { ActiveProgramme } from "@/domain/models/progress";
import type { ProgramDetail } from "@/domain/models/program";
import type { SessionWorkoutOption } from "@/domain/models/coachCalendar";
import { useAdapters } from "@/ui/hooks/useAdapters";

export type ClientProgrammeWorkouts = {
  /** The programme's workouts in programme order, once each, with `from`. */
  options: SessionWorkoutOption[];
  /** The client's Next in a sequence programme, or null. */
  nextWorkoutId: string | null;
};

const NONE: ClientProgrammeWorkouts = { options: [], nextWorkoutId: null };

/** The programme's workouts as the schedule sheet offers them. */
export function programmeWorkoutOptions(
  live: Pick<ActiveProgramme, "name">,
  detail: Pick<ProgramDetail, "workouts" | "assignments">,
  clientId: string,
): ClientProgrammeWorkouts {
  const seen = new Set<string>();
  const options: SessionWorkoutOption[] = [];
  for (const w of [...detail.workouts].sort(
    (a, b) => a.position - b.position,
  )) {
    if (seen.has(w.workoutId)) continue;
    seen.add(w.workoutId);
    options.push({ id: w.workoutId, name: w.name, from: live.name });
  }
  const next =
    detail.assignments.find((a) => a.clientId === clientId)?.next?.workoutId ??
    null;
  return {
    options,
    nextWorkoutId: next && seen.has(next) ? next : null,
  };
}

/**
 * PER-195 (C4c "Upper B · from Lean bulk"): the workouts of the client's
 * live programme, for the schedule sheet's Workout row. Reads the live
 * programme (`GET /trainers/me/clients/:id/active-programme`), then its
 * detail (`GET /trainers/me/programs/:id`, which only answers for the
 * coach's own programme). Nothing while either read is out or fails, for
 * no client, or for a programme another coach set: the sheet then offers
 * the coach's library alone. No dates: programme work never shows them.
 */
export function useClientProgrammeWorkouts(
  clientId: string | null,
): ClientProgrammeWorkouts {
  const { api } = useAdapters();
  const [state, setState] = useState<{
    clientId: string;
    value: ClientProgrammeWorkouts;
  } | null>(null);

  useEffect(() => {
    if (!clientId) return;
    let live = true;
    void (async () => {
      const active = await api.getClientActiveProgramme(clientId);
      if (!active.ok || !active.value) return;
      const detail = await api.getProgram(active.value.programId);
      if (!live || !detail.ok) return;
      setState({
        clientId,
        value: programmeWorkoutOptions(active.value, detail.value, clientId),
      });
    })();
    return () => {
      live = false;
    };
  }, [api, clientId]);

  return state && state.clientId === clientId ? state.value : NONE;
}
