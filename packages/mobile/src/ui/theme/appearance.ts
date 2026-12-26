import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect } from "react";
import { Appearance, useColorScheme } from "react-native";
import { create } from "zustand";

import { isDiagnosticsAllowed } from "@/diagnostics/allowed";
import type { EffectiveTheme, ThemePreference } from "./theme.types";

const STORAGE_KEY = "@persistence/theme-preference";
/** How long the splash waits for the phone's storage before it opens in dark. */
export const APPEARANCE_WAIT_MS = 1500;

type AppearanceState = {
  preference: ThemePreference;
  /** The saved choice has been read, or won't be. */
  isLoaded: boolean;
};

/**
 * The Appearance setting (PER-261, canvas LM3): kept on this phone, and shared
 * by athlete and coach. A store, because the update gate and the error screen
 * need it and sit above the theme.
 */
export const useAppearance = create<AppearanceState>(() => ({
  preference: "dark",
  isLoaded: false,
}));

/**
 * Whether Appearance can be chosen. Staging and development builds only, until
 * every screen has been checked in light. A build that doesn't say what it is
 * counts as production.
 *
 * While this is false the app is dark, whatever is saved or set on the phone.
 */
export function isAppearanceOffered(): boolean {
  return isDiagnosticsAllowed();
}

const isPreference = (value: unknown): value is ThemePreference =>
  value === "dark" || value === "light" || value === "system";

/**
 * Reads the saved choice. An answer that comes after the wait is ignored:
 * using it would change the colours of a page that's already open.
 */
export async function loadAppearance(): Promise<void> {
  if (useAppearance.getState().isLoaded) return;
  let stored: string | null = null;
  if (isAppearanceOffered()) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      stored = await Promise.race([
        AsyncStorage.getItem(STORAGE_KEY),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), APPEARANCE_WAIT_MS);
        }),
      ]);
    } catch {
      // Open in dark, the default.
    } finally {
      clearTimeout(timer);
    }
  }
  if (useAppearance.getState().isLoaded) return;
  useAppearance.setState({
    isLoaded: true,
    ...(isPreference(stored) ? { preference: stored } : {}),
  });
}

/** Changes the app at once, and saves the choice for next time. */
export function chooseAppearance(preference: ThemePreference): void {
  useAppearance.setState({ preference, isLoaded: true });
  AsyncStorage.setItem(STORAGE_KEY, preference).catch(() => {
    // It still applies until the app is closed.
  });
}

/** The mode the app is in now. Automatic follows the phone as it changes. */
export function useAppMode(): EffectiveTheme {
  const preference = useAppearance((s) => s.preference);
  const phone = useColorScheme();
  if (!isAppearanceOffered()) return "dark";
  if (preference === "system") return phone === "light" ? "light" : "dark";
  return preference;
}

/**
 * Puts what the phone draws for us in the same mode: keyboards, alerts, action
 * sheets, date pickers and the photo picker.
 */
export function usePhoneFollowsApp(): void {
  const { preference, isLoaded } = useAppearance();
  const wanted = isAppearanceOffered() ? preference : "dark";
  useEffect(() => {
    if (isLoaded)
      Appearance.setColorScheme(wanted === "system" ? "unspecified" : wanted);
  }, [isLoaded, wanted]);
}
