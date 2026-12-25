import { useEffect, type ReactNode } from "react";
import { StatusBar } from "react-native";

import { PaletteMode } from "./ColourMode";
import { loadAppearance, useAppMode, usePhoneFollowsApp } from "./appearance";
import type { EffectiveTheme } from "./theme.types";

/** The clock, signal and battery: light on dark, dark on light. */
export function ModeStatusBar({ mode }: { mode: EffectiveTheme }) {
  return (
    <StatusBar barStyle={mode === "dark" ? "light-content" : "dark-content"} />
  );
}

/**
 * The top of the app: reads the saved choice, and sets the mode for what sits
 * above `<ThemeProvider>` (the error screen, the update gate) and for what the
 * phone draws. There's one, in `app/_layout.tsx`.
 */
export function AppMode({ children }: { children: ReactNode }) {
  const mode = useAppMode();
  usePhoneFollowsApp();
  useEffect(() => {
    void loadAppearance();
  }, []);
  return (
    <PaletteMode mode={mode}>
      <ModeStatusBar mode={mode} />
      {children}
    </PaletteMode>
  );
}
