import { useCallback, useEffect, useState } from "react";
import { localDayISO } from "@/shared/utils";
import { useAppForeground } from "./useAppForeground";

/** Keeps a timer that fires a moment early from spinning until midnight. */
const MIN_WAIT_MS = 50;

/**
 * The phone's local date (YYYY-MM-DD), for screens that stay mounted for
 * days. Moves on at local midnight, and on return to the app, since timers
 * stop while it's in the background.
 */
export function useToday(): string {
  const [today, setToday] = useState(() => localDayISO());
  const check = useCallback(() => setToday(localDayISO()), []);
  useAppForeground(check);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    // Set again every time it fires, whether or not the date moved: a timer
    // can run early, or the clock step back, and the day is still the old one.
    const arm = () => {
      const now = new Date();
      const midnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
      );
      timer = setTimeout(
        () => {
          check();
          arm();
        },
        Math.max(MIN_WAIT_MS, midnight.getTime() - now.getTime()),
      );
    };
    arm();
    return () => clearTimeout(timer);
  }, [check]);
  return today;
}
