import { useCallback, useEffect, useRef, useState } from "react";
import type { HealthDailySteps } from "@/domain/ports/health.port";
import { useAdapters } from "./useAdapters";

export type StepsHistoryStatus =
  | "loading"
  | "unavailable"
  | "permission"
  | "ready"
  | "error";

export type StepsHistoryState = {
  status: StepsHistoryStatus;
  /** The range's daily buckets, earliest first (empty until ready). */
  buckets: readonly HealthDailySteps[];
  /** Read the range again (retry, refocus after granting Health). */
  reload: () => void;
};

/**
 * Reads `days` of step history from the health port on demand, for the Steps
 * history screen. Separate from `useHealthData`'s 7-day read, which Home and
 * You keep as it is. Checks availability and whether steps were ever asked
 * for, so the screen can tell "not connected" apart from "no steps".
 */
export function useStepsHistory(days: number): StepsHistoryState {
  const { health } = useAdapters();
  const [status, setStatus] = useState<StepsHistoryStatus>("loading");
  const [buckets, setBuckets] = useState<readonly HealthDailySteps[]>([]);
  const [rev, setRev] = useState(0);
  // Only the latest ask may land: a quick 7 → 90 → 30 tap must end on 30.
  const ask = useRef(0);

  useEffect(() => {
    const id = ++ask.current;
    const live = () => id === ask.current;
    setStatus("loading");
    void (async () => {
      try {
        if (!(await health.isAvailable())) {
          if (live()) setStatus("unavailable");
          return;
        }
        // Only "never asked" stops here. iOS reports HealthKit *write*
        // permission, never read, so "denied" can still read steps: try the
        // read and let its permission_denied answer decide.
        const perms = await health.getPermissionStatus();
        if (perms.steps === "not_determined") {
          if (live()) setStatus("permission");
          return;
        }
        const result = await health.getStepsLastNDays(days);
        if (!live()) return;
        if (result.ok) {
          setBuckets(result.value);
          setStatus("ready");
        } else {
          setStatus(
            result.error.code === "permission_denied" ? "permission" : "error",
          );
        }
      } catch {
        if (live()) setStatus("error");
      }
    })();
  }, [health, days, rev]);

  const reload = useCallback(() => setRev((r) => r + 1), []);

  return { status, buckets, reload };
}
