// Shared tone → token mapping for the foundation primitives.
//
// The prototype JSX addresses colours as CSS vars like `var(--primary)`,
// `var(--primary-dim)`, `var(--trainer)`. Our Tamagui token surface names the
// coach accent `accentTrainer` (not `trainer`), so primitives can't naively
// interpolate `$${tone}`. This module is the single source of truth that maps
// a semantic tone to its concrete token references for each treatment
// (solid / dim / glow / ink / depth / bright).
//
// Implements the tone palettes referenced across 01-design-system/design.md
// § Foundation primitives (Card accent, Btn variant×tone, Pill, IconBtn, …).

import { themed } from "@/ui/theme/ColourMode";

/** Full 6-tone palette shared by Btn, Card accent, IconBtn, etc. */
export type Tone =
  | "primary"
  | "gold"
  | "trainer"
  | "ember"
  | "success"
  | "error";

/** Pill / IconBtn add a `neutral` (and IconBtn a `ghost`) option. */
export type PillTone = Tone | "neutral";

type ToneTokens = {
  /** Solid fill. */
  base: string;
  /** Words and icons. */
  text: string;
  /** Rings, bars, underlines and outlines. */
  line: string;
  /** The rim of a solid fill: only light has one. */
  edge: string;
  /** Loud highlight variant (falls back to base where no Bright token). */
  bright: string;
  /** Pressed / depth shade (falls back to base where no 7 token). */
  depth: string;
  /** Soft fill background (10-12% alpha). */
  dim: string;
  /** Outer glow (20-22% alpha). */
  glow: string;
  /** Readable ink colour on a solid fill of `base`. */
  ink: string;
};

/**
 * Tone → concrete token reference map. Values are Tamagui token strings
 * (`$primary`, `$accentTrainerDim`, …) resolvable in any style prop.
 *
 * Note `trainer` maps to the `$accentTrainer*` family (coach-mode accent).
 * `ember` / `success` / `error` reuse `base`/`$ink` for the depth/ink
 * slots the handoff palette doesn't define a dedicated token for.
 */
export const TONE_TOKENS: Record<Tone, ToneTokens> = {
  primary: {
    base: "$primary",
    text: "$primaryText",
    line: "$primaryLine",
    edge: "$primaryEdge",
    bright: "$primaryBright",
    depth: "$primary7",
    dim: "$primaryDim",
    glow: "$primaryGlow",
    ink: "$primaryInk",
  },
  gold: {
    base: "$gold",
    text: "$goldText",
    line: "$goldLine",
    edge: "$goldEdge",
    bright: "$goldBright",
    depth: "$gold7",
    dim: "$goldDim",
    glow: "$goldGlow",
    ink: "$goldInk",
  },
  trainer: {
    base: "$accentTrainer",
    text: "$accentTrainerText",
    line: "$accentTrainerLine",
    edge: "$accentTrainerEdge",
    bright: "$accentTrainerBright",
    depth: "$accentTrainer7",
    dim: "$accentTrainerDim",
    glow: "$accentTrainerGlow",
    ink: "$accentTrainerInk",
  },
  ember: {
    base: "$ember",
    text: "$emberText",
    line: "$emberLine",
    edge: "$emberEdge",
    bright: "$ember",
    depth: "$ember",
    dim: "$emberDim",
    glow: "$emberGlow",
    ink: "$ink",
  },
  success: {
    base: "$success",
    text: "$successText",
    line: "$successLine",
    edge: "$successEdge",
    bright: "$success",
    depth: "$success",
    dim: "$successDim",
    glow: "$successDim",
    ink: "$ink",
  },
  error: {
    base: "$error",
    text: "$errorText",
    line: "$errorLine",
    edge: "$errorEdge",
    bright: "$error",
    depth: "$error",
    dim: "$errorDim",
    glow: "$errorDim",
    ink: "$ink",
  },
};

/** Resolve a tone to its token bundle. */
export function toneTokens(tone: Tone): ToneTokens {
  return TONE_TOKENS[tone];
}

const NAMES = {
  primary: "primary",
  gold: "gold",
  trainer: "accentTrainer",
  ember: "ember",
  success: "success",
  error: "error",
} as const satisfies Record<Tone, string>;

export type ToneColours = {
  base: string;
  text: string;
  line: string;
  ink: string;
  dim: string;
  glow: string;
};

/**
 * Every tone's concrete colours in the current mode, for what can't resolve a
 * `$token`: SVG icons, bottom-sheet styles, gradients and `StyleSheet`.
 */
export const useToneColours = themed(({ color }) => {
  const of = (tone: Tone): ToneColours => {
    const name = NAMES[tone];
    const tokens = TONE_TOKENS[tone];
    const value = (token: string) => color[token as keyof typeof color];
    return {
      base: color[`$${name}`],
      text: color[`$${name}Text`],
      line: color[`$${name}Line`],
      ink: value(tokens.ink),
      dim: value(tokens.dim),
      glow: value(tokens.glow),
    };
  };
  return {
    primary: of("primary"),
    gold: of("gold"),
    trainer: of("trainer"),
    ember: of("ember"),
    success: of("success"),
    error: of("error"),
  } satisfies Record<Tone, ToneColours>;
});
