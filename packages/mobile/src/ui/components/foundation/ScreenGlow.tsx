import { StyleSheet } from "react-native";
import { Defs, Ellipse, RadialGradient, Stop, Svg } from "react-native-svg";
import { themed } from "@/ui/theme/ColourMode";
import type { Palette } from "@/ui/theme/palette";

/** Athlete screens glow cyan; coach-mode screens glow violet. */
export type ScreenGlowTone = "athlete" | "coach";

/**
 * Canvas glow colours. Athlete: `primary` at 9%. Coach: the trainer violet
 * `rgba(167,139,250,.11)` (PER-167). On the light page they
 * are a little stronger (PER-261).
 */
export const screenGlowTones = ({
  color,
  pick,
}: Palette): Record<
  ScreenGlowTone,
  { stopColor: string; stopOpacity: number; page: string }
> => ({
  athlete: {
    stopColor: color.$primary,
    stopOpacity: pick(0.09, 0.14),
    page: color.$bg,
  },
  coach: {
    stopColor: color.$accentTrainer,
    stopOpacity: pick(0.11, 0.18),
    page: color.$bg,
  },
});

const useScreenGlowTones = themed(screenGlowTones);

/**
 * <ScreenGlow> — the one screen background: a faint glow at the top of every
 * phone, over `bg`. Canvas: `radial-gradient(90% 40% at 50% 12%, primary 9%,
 * transparent 70%)` ("Persistence — UX passes", 23 Oct 2026); coach mode
 * swaps in the trainer violet at 11%. Absolute, behind the content, never
 * interactive.
 *
 * Screens don't render this themselves: `<ScreenBackground>` draws it once
 * per screen from the navigators (PER-167).
 */
export function ScreenGlow({ tone = "athlete" }: { tone?: ScreenGlowTone }) {
  const stop = useScreenGlowTones()[tone];
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="screen-glow"
    >
      <Defs>
        <RadialGradient id="screen-glow" cx="50%" cy="50%" r="50%">
          <Stop
            offset="0"
            stopColor={stop.stopColor}
            stopOpacity={stop.stopOpacity}
          />
          <Stop offset="0.7" stopColor={stop.page} stopOpacity={0} />
          <Stop offset="1" stopColor={stop.page} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx="50%" cy="12%" rx="90%" ry="40%" fill="url(#screen-glow)" />
    </Svg>
  );
}
