import { useEffect, useState } from "react";

/** How often the week panel's clock ticks ("Next", "Sent today"). */
export const WEEK_CLOCK_MS = 60_000;

/** `Date.now()`, refreshed every minute while mounted (PER-224). */
export function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), WEEK_CLOCK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}
