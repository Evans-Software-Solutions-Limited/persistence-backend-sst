import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

/**
 * Whether the app is in the foreground, and a call each time it comes back.
 * iOS's brief "inactive" (Control Centre, the share sheet) counts as neither.
 */
export function useAppForeground(onReturn?: () => void): boolean {
  const [foreground, setForeground] = useState(
    AppState.currentState !== "background",
  );
  const away = useRef(!foreground);
  const latest = useRef(onReturn);
  latest.current = onReturn;
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        away.current = true;
        setForeground(false);
      } else if (state === "active") {
        setForeground(true);
        if (away.current) latest.current?.();
        away.current = false;
      }
    });
    return () => subscription.remove();
  }, []);
  return foreground;
}
