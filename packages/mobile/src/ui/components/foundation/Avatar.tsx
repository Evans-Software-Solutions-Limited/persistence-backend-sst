import { Text, View } from "@tamagui/core";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable } from "react-native";

import { toneTokens } from "./tones";
import { themed } from "@/ui/theme/ColourMode";

/**
 * <Avatar> — circular initials avatar with optional status dot + COACH badge.
 * Ports ~/Downloads/handoff/design-source/ui.jsx:205-234.
 * Implements 01-design-system/design.md § Foundation primitives #5 +
 * STORY-003 (AC 3.4) + STORY-005 (AC 5.4).
 *
 * No `onPress` → renders as a <View> (nest-safe inside a row Pressable, e.g.
 * the Home header avatar that opens the ProfileDrawer sits inside a row).
 */

export type AvatarTone = "primary" | "gold" | "trainer";
export type AvatarDot = "success" | "warning" | "error";

export type AvatarProps = {
  initials: string;
  /** Diameter. Default 36. */
  size?: number;
  tone?: AvatarTone;
  /** Status dot, top-right. */
  dot?: AvatarDot;
  /** Badge label (e.g. 'COACH'), bottom-right. */
  badge?: string;
  /** The badge's colour. Default: $accentTrainer. */
  badgeTone?: "trainer" | "neutral";
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
};

// Concrete gradient colours per tone (LinearGradient needs real colours, not
// tokens). 135deg from base -> depth, matching the prototype. Light's fill is
// flat: its depth shades don't keep the initials readable.
const useGradientFills = themed(
  ({ color, isDark }): Record<AvatarTone, readonly [string, string]> => ({
    primary: [color.$primary, isDark ? color.$primary7 : color.$primary],
    gold: [color.$gold, isDark ? color.$gold7 : color.$gold],
    trainer: [
      color.$accentTrainer,
      isDark ? color.$accentTrainer7 : color.$accentTrainer,
    ],
  }),
);

const useDotColours = themed(
  ({ color }): Record<AvatarDot, string> => ({
    success: color.$successLine,
    warning: color.$warningLine,
    error: color.$errorLine,
  }),
);

export function Avatar({
  initials,
  size = 36,
  tone = "primary",
  dot,
  badge,
  badgeTone = "trainer",
  onPress,
  accessibilityLabel,
  testID,
}: AvatarProps) {
  const inkToken = toneTokens(tone).ink;
  const gradient = useGradientFills()[tone];
  const dotColours = useDotColours();
  const label = accessibilityLabel ?? `Avatar ${initials}`;

  const inner = (
    <View
      width={size}
      height={size}
      borderRadius={9999}
      position="relative"
      style={{ flexShrink: 0 }}
    >
      {/* Double-ring border per prototype (boxShadow: 0 0 0 2px $bg, 0 0 0
          3.5px $border2). RN doesn't support multi-ring box-shadow, so we use
          a wrapper View for the outer ring + the gradient's own border for the
          inner gap ring. */}
      <View
        width={size}
        height={size}
        borderRadius={9999}
        borderWidth={2}
        borderColor="$border2"
        padding={1.5}
      >
        <LinearGradient
          colors={gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            width: size - 7,
            height: size - 7,
            borderRadius: 9999,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={Math.round(size * 0.36)}
            letterSpacing={-0.3}
            color={inkToken}
          >
            {initials}
          </Text>
        </LinearGradient>
      </View>

      {dot ? (
        <View
          testID={testID ? `${testID}-dot` : undefined}
          position="absolute"
          top={-1}
          right={-1}
          width={Math.max(8, size * 0.28)}
          height={Math.max(8, size * 0.28)}
          borderRadius={9999}
          backgroundColor={dotColours[dot]}
          borderWidth={2}
          borderColor="$bg"
        />
      ) : null}

      {badge ? (
        <View
          testID={testID ? `${testID}-badge` : undefined}
          position="absolute"
          right={-6}
          bottom={-4}
          backgroundColor={
            badgeTone === "neutral" ? "$surface3" : "$accentTrainer"
          }
          borderRadius={4}
          paddingVertical={2}
          paddingHorizontal={5}
          borderWidth={2}
          borderColor="$bg"
        >
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={8.5}
            letterSpacing={0.85}
            color={badgeTone === "neutral" ? "$text2" : "$ink"}
          >
            {badge}
          </Text>
        </View>
      ) : null}
    </View>
  );

  if (!onPress) {
    return (
      <View
        testID={testID}
        accessibilityRole="image"
        accessibilityLabel={label}
      >
        {inner}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      // Expand the effective touch target to the 44pt floor when the avatar is
      // smaller (default 36) — keeps the visual size, meets Apple HIG.
      hitSlop={Math.max(0, Math.ceil((44 - size) / 2))}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      {inner}
    </Pressable>
  );
}
