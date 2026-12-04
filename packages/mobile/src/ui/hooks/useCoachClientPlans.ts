import { useEffect, useMemo, useRef, useState } from "react";
import {
  clientProgrammes,
  type ClientProgramme,
} from "@/domain/services/coachClientProgrammes.service";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useGetPrograms } from "@/ui/hooks/useGetPrograms";

/**
 * PER-190: the programmes a client is on from this coach, for the Overview's
 * plan line ("2 plans", C3b). Same reads as the Training tab's Programmes
 * (PER-140): the coach's programme list (cached), then the detail of each
 * programme with clients on it. Null until it loads, or when a read fails
 * with nothing loaded yet (the plan line then shows the live programme
 * alone). A failed re-read keeps what's loaded. Reads again on each
 * `refreshKey` bump.
 */
export function useCoachClientPlans(
  clientId: string,
  refreshKey: number,
): ClientProgramme[] | null {
  const { api } = useAdapters();
  const programs = useGetPrograms(clientId.length > 0);
  const refreshPrograms = programs.refresh;
  const [plans, setPlans] = useState<ClientProgramme[] | null>(null);
  const request = useRef(0);

  useEffect(() => {
    if (refreshKey > 0) void refreshPrograms({ silent: true });
  }, [refreshKey, refreshPrograms]);

  const idsKey = useMemo(
    () =>
      (programs.data ?? [])
        .filter((p) => p.activeClientCount > 0)
        .map((p) => p.id)
        .join(","),
    [programs.data],
  );

  useEffect(() => {
    if (programs.data === null || !clientId) return;
    const mine = ++request.current;
    const ids = idsKey ? idsKey.split(",") : [];
    void Promise.all(ids.map((id) => api.getProgram(id))).then((results) => {
      if (mine !== request.current) return;
      // A programme deleted meanwhile reads as not found; skip it. Anything
      // else means the count can't be trusted: keep what's shown.
      const broken = results.some(
        (r) => !r.ok && r.error.status !== 404 && r.error.code !== "not_found",
      );
      if (broken) return;
      const ok = results.flatMap((r) => (r.ok ? [r.value] : []));
      setPlans(clientProgrammes(ok, clientId));
    });
  }, [api, clientId, idsKey, programs.data, refreshKey]);

  return plans;
}
