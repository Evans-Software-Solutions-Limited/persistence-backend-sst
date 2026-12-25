import { useEffect, type ReactNode } from "react";
import { StatusBar } from "react-native";

import { ColourMode, PaletteMode } from "./ColourMode";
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

/**
 * A whole screen that's dark in both modes: a full-screen camera, the photo
 * viewer, photo compare. It takes the status bar with it, and gives it back
 * when it closes. For a dark window inside an ordinary page use
 * `<ColourMode mode="dark">`, which leaves the status bar alone.
 */
export function StayDark({ children }: { children: ReactNode }) {
  return (
    <ColourMode mode="dark">
      <ModeStatusBar mode="dark" />
      {children}
    </ColourMode>
  );
}
