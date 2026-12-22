import { useCallback, useEffect, useState } from "react";
import { localDayISO } from "@/shared/utils";
import { useAppForeground } from "./useAppForeground";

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
    const now = new Date();
    const midnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
    );
    const timer = setTimeout(check, midnight.getTime() - now.getTime());
    return () => clearTimeout(timer);
  }, [today, check]);
  return today;
}
