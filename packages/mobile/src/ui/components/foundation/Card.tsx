import { View } from "@tamagui/core";
import type { ReactNode } from "react";
import {
  type AccessibilityRole,
  type AccessibilityState,
  Pressable,
  type ViewStyle,
} from "react-native";

import { themed, usePalette } from "@/ui/theme/ColourMode";
import { type Tone, toneTokens } from "./tones";

/**
 * <Card> — base elevated surface, the universal "block" wrapper.
 * Ports ~/Downloads/handoff/design-source/ui.jsx:7-25.
 * Implements 01-design-system/design.md § Foundation primitives #1 +
 * STORY-003 / STORY-005 ACs.
 */

/** Border-accent palette — full <Btn> tone set so domain-derived tones pass through. */
export type CardAccent = Tone;
/** Glow ring — narrower, reserved for the three primary brand accents. */
export type CardGlow = "primary" | "gold" | "trainer";

export type CardProps = {
  /** Base surface tier: 0=$surface, 1=$cardRaised (default), 2=$surface3. */
  surface?: 0 | 1 | 2;
  /** Padding. Default 16. */
  pad?: number;
  /** Horizontal / vertical padding overrides. A `style` padding cannot do this: the `padding` prop wins over `style` in Tamagui. */
  padX?: number;
  padY?: number;
  /** Border radius. Default 14. */
  radius?: number;
  /** Adds a coloured glow ring + shadow. */
  glow?: CardGlow;
  /** Tints the border with $<accent>Dim. */
  accent?: CardAccent;
  /** When supplied the card is a Pressable; otherwise a plain View. */
  onPress?: () => void;
  children: ReactNode;
  style?: ViewStyle;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
};

/**
 * Each shadow's colour and strength. Dark is as it always was. In light the
 * colour has to be solid: Tamagui drops the alpha from a `shadowColor` that
 * comes with a `shadowOpacity`, which only black on black gets away with.
 * Gold doesn't glow on white; it keeps its edge.
 */
const useShadows = themed(({ color, pick, shadowOpacity }) => {
  const card = {
    shadowColor: pick("rgba(0,0,0,0.4)", color.$shadow),
    shadowOpacity: pick(1, shadowOpacity(0.4)),
  };
  return {
    none: card,
    primary: {
      shadowColor: pick(color.$primaryGlow, color.$primaryLine),
      shadowOpacity: pick(1, 0.26),
    },
    gold: pick({ shadowColor: color.$goldGlow, shadowOpacity: 1 }, card),
    trainer: {
      shadowColor: pick(color.$accentTrainerGlow, color.$accentTrainerLine),
      shadowOpacity: pick(1, 0.26),
    },
  };
});

const SURFACE_TOKENS = ["$surface", "$cardRaised", "$surface3"] as const;

export function Card({
  surface = 1,
  pad = 16,
  padX,
  padY,
  radius = 14,
  glow,
  accent,
  onPress,
  children,
  style,
  testID,
  accessibilityLabel,
  accessibilityRole,
  accessibilityState,
}: CardProps) {
  const { isDark } = usePalette();
  const backgroundColor = SURFACE_TOKENS[surface] ?? SURFACE_TOKENS[1];

  // A tinted edge as faint as dark's can't be seen on white.
  const rim = isDark ? "dim" : "glow";
  // Border: accent tint > glow ring > default hairline.
  const borderColor = accent
    ? toneTokens(accent)[rim]
    : glow
      ? toneTokens(glow)[rim]
      : "$border";

  // Shadow — matches the prototype's Card exactly (ui.jsx):
  //   glow:    `0 0 0 1px ${glow}-dim, 0 8px 24px ${glow}-glow`
  //   no glow: `--shadow-card` (0 8px 24px rgba(0,0,0,0.4) + inset highlight)
  // Both are the SAME `0 8px 24px` directional drop — only the colour differs.
  // The `0 0 0 1px ${glow}-dim` ring is the border (set above via `glow`'s dim
  // tone), so here we only emit the coloured drop. shadowColor carries the
  // glow token's native alpha (gold 0.20 / primary·trainer 0.22) — a subtle
  // lift, NOT the radial neon halo a previous build shipped.
  const shadow = useShadows()[glow ?? "none"];
  const glowStyle: ViewStyle = {
    ...shadow,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: glow ? 6 : 4,
  };

  const content = (
    <View
      testID={testID}
      backgroundColor={backgroundColor}
      borderColor={borderColor}
      borderWidth={1}
      borderRadius={radius}
      padding={pad}
      {...(padX !== undefined ? { paddingHorizontal: padX } : {})}
      {...(padY !== undefined ? { paddingVertical: padY } : {})}
      position="relative"
      style={{ ...glowStyle, ...(style ?? {}) }}
      // a11y forwarded explicitly (STORY-005 AC 5.4) — only when not pressable;
      // the Pressable owns a11y in the pressable branch.
      {...(onPress
        ? {}
        : {
            accessibilityLabel,
            accessibilityRole,
            accessibilityState,
          })}
    >
      {children}
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <Pressable
      onPress={onPress}
      testID={testID ? `${testID}-pressable` : undefined}
      accessibilityRole={accessibilityRole ?? "button"}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      {content}
    </Pressable>
  );
}
