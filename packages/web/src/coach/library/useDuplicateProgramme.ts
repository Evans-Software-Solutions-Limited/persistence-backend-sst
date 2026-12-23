import { useRef, useState } from "react";
import { t } from "@persistence/i18n";
import { useQueryClient } from "@tanstack/react-query";
import { isCoachApiError } from "../api/coachApi";
import { useLibraryApi } from "./api";
import { copyName } from "./programmes";
import { libraryKeys, refreshProgrammes } from "./queries";
import type { ProgramDetail } from "./types";

/**
 * Duplicate (Brad, 29 Nov): "Copy of …" with the same length, days and
 * workouts in the same order. The copy points at the same workouts; it
 * doesn't copy them. Built from the existing read and create routes.
 */
export function useDuplicateProgramme() {
  const api = useLibraryApi();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Guards a second click before React re-renders with `busy`: the create
  // has no idempotency key, so a second run would make a second copy.
  const inFlight = useRef(false);

  async function run(id: string): Promise<ProgramDetail | null> {
    if (inFlight.current) return null;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const source = await queryClient.fetchQuery({
        queryKey: libraryKeys.programme(id),
        queryFn: () => api.programme(id),
      });
      const copy = await api.createProgramme({
        name: copyName(source.name),
        description: source.description,
        durationWeeks: source.durationWeeks,
        daysPerWeek: source.daysPerWeek,
        workoutIds: [...source.workouts]
          .sort((a, b) => a.position - b.position)
          .map((w) => w.workoutId),
      });
      queryClient.setQueryData(libraryKeys.programme(copy.id), copy);
      await refreshProgrammes(queryClient);
      return copy;
    } catch (e) {
      setError(
        isCoachApiError(e) && e.offline
          ? t("webCoachTools:programmes.offlineDuplicate")
          : t("webCoachTools:programmes.duplicateFailed"),
      );
      return null;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return { run, error, busy };
}
