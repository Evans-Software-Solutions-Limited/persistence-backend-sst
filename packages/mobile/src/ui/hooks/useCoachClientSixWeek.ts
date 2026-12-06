import { useEffect, useRef, useState } from "react";
import { useAdapters } from "@/ui/hooks/useAdapters";

export type SixWeekTrainingRead = { done: number; target: number | null };

/**
 * PER-191 (C3.1c "6-wk"): the client's Training over the last 6 weeks, an
 * online read refreshed with the page (`refreshKey`). Null until it loads,
 * when Training isn't tracked or shared, or when the read fails; a failed
 * re-read keeps what's on screen, but a refusal (403: coaching ended) drops
 * it.
 */
export function useCoachClientSixWeek(
  clientId: string,
  refreshKey = 0,
): SixWeekTrainingRead | null {
  const { api } = useAdapters();
  const [value, setValue] = useState<SixWeekTrainingRead | null>(null);
  const request = useRef(0);
  useEffect(() => {
    if (!clientId) return;
    const mine = ++request.current;
    void api.getCoachClientSixWeekTraining(clientId).then((r) => {
      if (mine !== request.current) return;
      if (r.ok) setValue(r.value);
      else if (r.error.status === 403) setValue(null);
    });
  }, [api, clientId, refreshKey]);
  return value;
}
