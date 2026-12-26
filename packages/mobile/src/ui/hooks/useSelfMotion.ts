import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** A phone setting that can change while the app is open; null until known. */
function useSetting(
  read: () => Promise<boolean>,
  event: "screenReaderChanged" | "reduceMotionChanged",
): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    let changed = false;
    const sub = AccessibilityInfo.addEventListener(event, (enabled) => {
      changed = true;
      setOn(enabled);
    });
    void read().then(
      (enabled) => {
        if (live && !changed) setOn(enabled);
      },
      () => undefined,
    );
    return () => {
      live = false;
      sub?.remove();
    };
  }, [read, event]);
  return on;
}

const readScreenReader = () => AccessibilityInfo.isScreenReaderEnabled();
const readReduceMotion = () => AccessibilityInfo.isReduceMotionEnabled();

/**
 * Whether something may move by itself: only once the phone has said that
 * neither a screen reader nor Reduce Motion is on, and no longer than that.
 * (`useReducedMotionGate` reads Reduce Motion once, when the app starts.)
 */
export function useSelfMotion(): boolean {
  const reader = useSetting(readScreenReader, "screenReaderChanged");
  const reduced = useSetting(readReduceMotion, "reduceMotionChanged");
  return reader === false && reduced === false;
}
