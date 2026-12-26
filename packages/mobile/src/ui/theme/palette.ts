import { darkColours, lightColours, type Colours } from "./colours";
import type { EffectiveTheme } from "./theme.types";
import { tint } from "./tint";

/** The accents that have a fill, a Text and a Line colour. */
export type Accent =
  | "primary"
  | "accentTrainer"
  | "gold"
  | "ember"
  | "success"
  | "warning"
  | "error"
  | "info";

/**
 * Everything a style needs to follow the mode. There are exactly two of these,
 * built once, so passing one around or listing it as a dependency is free.
 *
 * The strengths are the dark ones, as the code has them today. Light works out
 * its own, by the ratios the boards use.
 */
export type Palette = {
  mode: EffectiveTheme;
  isDark: boolean;
  /** Every named colour, for this mode. */
  color: Colours;
  /** A white line or veil at a strength with no name: `line(0.12)`. */
  line: (strength: number) => string;
  /** A soft accent fill: `wash("primary", 0.12)`. */
  wash: (accent: Accent, strength: number) => string;
  /** A see-through accent outline, bar or glow: `edge("primary", 0.45)`. */
  edge: (accent: Accent, strength: number) => string;
  /** `shadowOpacity` for something that floats, with `color.$shadow`: always a
   * solid colour, as Tamagui drops the alpha from one that has both. */
  shadowOpacity: (strength: number) => number;
  /** The way out for a dark value with no name: `pick(today's, light)`. */
  pick: <D, L>(dark: D, light: L) => D | L;
};

const WHITE = "#FFFFFF";
const INK = "#0F172A";

const round = (n: number) => Math.min(1, Math.round(n * 1000) / 1000);

export const PALETTES: Readonly<Record<EffectiveTheme, Palette>> = {
  dark: Object.freeze<Palette>({
    mode: "dark",
    isDark: true,
    color: darkColours,
    line: (strength) => tint(WHITE, strength),
    wash: (accent, strength) => tint(darkColours[`$${accent}`], strength),
    edge: (accent, strength) => tint(darkColours[`$${accent}`], strength),
    shadowOpacity: (strength) => strength,
    pick: (dark) => dark,
  }),
  light: Object.freeze<Palette>({
    mode: "light",
    isDark: false,
    color: lightColours,
    line: (strength) => tint(INK, round(strength * 1.65)),
    wash: (accent, strength) =>
      tint(lightColours[`$${accent}`], round(strength * 1.4)),
    edge: (accent, strength) =>
      tint(lightColours[`$${accent}Line`], round(strength * 1.15)),
    // LM1b has two: a card at .10 (dark .40) and a sheet at .16 (dark .60).
    shadowOpacity: (strength) =>
      Math.min(strength, strength < 0.5 ? 0.1 : 0.16),
    pick: (_dark, light) => light,
  }),
};
