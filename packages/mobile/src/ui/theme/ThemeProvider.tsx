import { TamaguiProvider } from "@tamagui/core";
import { type ReactNode, createContext } from "react";

import config from "../../../tamagui.config";
import { chooseAppearance, useAppearance, useAppMode } from "./appearance";
import { ColourMode } from "./ColourMode";
import type { ThemeContextValue } from "./theme.types";
import { useAppFonts } from "./useAppFonts";

export const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Needs `<AppMode>` above it, which reads the saved Appearance. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const effectiveTheme = useAppMode();
  const { preference, isLoaded } = useAppearance();

  // Load Geist + Geist Mono before first paint so numerics render in the mono
  // typeface from the start (STORY-002 AC 2.1). On load failure we still
  // render — Tamagui falls back to the system font rather than hanging.
  const [fontsLoaded, fontError] = useAppFonts();

  // Hold first paint until fonts resolve (or error out) and the saved
  // Appearance is known. Returning null keeps the native splash visible;
  // neither wait can last: fonts report an error, and Appearance gives up.
  if ((!fontsLoaded && !fontError) || !isLoaded) {
    return null;
  }

  return (
    <ThemeContext.Provider
      value={{
        themePreference: preference,
        setThemePreference: chooseAppearance,
        effectiveTheme,
        isDark: effectiveTheme === "dark",
      }}
    >
      <TamaguiProvider config={config} defaultTheme={effectiveTheme}>
        <ColourMode mode={effectiveTheme}>{children}</ColourMode>
      </TamaguiProvider>
    </ThemeContext.Provider>
  );
}
