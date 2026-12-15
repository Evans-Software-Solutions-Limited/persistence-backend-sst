import { useCallback } from "react";
import { useFocusEffect } from "expo-router";
import { lockLandscape, lockPortrait } from "@/lib/screenOrientation";

/**
 * Turns the screen landscape while `on` and the screen has focus, and back
 * to portrait otherwise, on blur and on unmount (Brad, 15 Dec: the photo
 * compare's Side by side view). A no-op on a binary that can't turn.
 */
export function useLandscapeWhile(on: boolean): void {
  useFocusEffect(
    useCallback(() => {
      void (on ? lockLandscape() : lockPortrait());
      return () => {
        void lockPortrait();
      };
    }, [on]),
  );
}
