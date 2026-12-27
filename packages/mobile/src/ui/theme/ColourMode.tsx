import { Theme } from "@tamagui/core";
import { createContext, useContext, type ReactNode } from "react";
import { StyleSheet } from "react-native";

import { PALETTES, type Palette } from "./palette";
import type { EffectiveTheme } from "./theme.types";

/**
 * The mode everything below is drawn in. Dark when there's no provider, so a
 * presenter rendered on its own looks as it always has.
 *
 * The value is a plain string: a component re-renders for it when the mode
 * changes and at no other time.
 */
const ColourModeContext = createContext<EffectiveTheme>("dark");

/** Sets the mode for {@link usePalette} only, where there's no Tamagui yet. */
export function PaletteMode({
  mode,
  children,
}: {
  mode: EffectiveTheme;
  children: ReactNode;
}) {
  return (
    <ColourModeContext.Provider value={mode}>
      {children}
    </ColourModeContext.Provider>
  );
}

/**
 * Sets the mode for `$token` props and for {@link usePalette} together. The
 * app has one at the root; anything that stays dark has its own inside.
 */
export function ColourMode({
  mode,
  children,
}: {
  mode: EffectiveTheme;
  children: ReactNode;
}) {
  return (
    <PaletteMode mode={mode}>
      <Theme name={mode}>{children}</Theme>
    </PaletteMode>
  );
}

/** The colours for the current mode, wherever a `$token` prop can't go. */
export function usePalette(): Palette {
  return PALETTES[useContext(ColourModeContext)];
}

/**
 * Something built from the palette once per mode and shared by every caller:
 * a tone map, a set of gradient stops. Returns the hook that reads it.
 */
export function themed<T>(build: (palette: Palette) => T): () => T {
  const built: Partial<Record<EffectiveTheme, { value: T }>> = {};
  return function useThemed() {
    const palette = usePalette();
    return (built[palette.mode] ??= { value: build(palette) }).value;
  };
}

/** What `StyleSheet.create` takes; React Native doesn't export the type. */
type Sheet = Parameters<typeof StyleSheet.create>[0];

/**
 * `StyleSheet.create` for styles with colours in them. Call it at module
 * level, and the hook it returns inside the component:
 *
 *     const useStyles = themedStyles(({ color }) => ({
 *       row: { borderColor: color.$border },
 *     }));
 *     // in the component
 *     const styles = useStyles();
 *
 * Each mode's sheet is built the first time it's needed and never again, so
 * `styles.row` is the same object on every render and in every row.
 */
export function themedStyles<S extends Sheet>(
  build: (palette: Palette) => S & Sheet,
): () => Readonly<S> {
  return themed((palette) => StyleSheet.create<S>(build(palette)));
}
