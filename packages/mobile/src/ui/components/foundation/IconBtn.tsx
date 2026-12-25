import { Text, View } from "@tamagui/core";
import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  type AccessibilityState,
  type GestureResponderEvent,
  Pressable,
} from "react-native";

import { type Tone, toneTokens } from "./tones";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";
import { type ColourName, type Colours, darkColours } from "@/ui/theme/colours";

/**
 * <IconBtn> — circular icon button for header / floating / row actions.
 * Ports ~/Downloads/handoff/design-source/ui.jsx:255-275.
 * Implements 01-design-system/design.md § Foundation primitives #4 +
 * STORY-003 (AC 3.4) + STORY-005 (AC 5.4).
 *
 * No `onPress` → renders as a <View> so it's safe to nest inside a row-level
 * Pressable without triggering nested-button warnings. With `onPress`,
 * `event.stopPropagation()` is baked in so taps don't bubble to a parent row.
 */

export type IconBtnTone = Tone | "neutral" | "ghost";

export type IconBtnProps = {
  icon: ReactNode;
  onPress?: (event: GestureResponderEvent) => void;
  /** Default 'neutral'. Full <Btn> palette + ghost so domain tones pass through. */
  tone?: IconBtnTone;
  /** Diameter. Default 36. */
  size?: number;
  /** Active state — primary-dim fill + primary fg regardless of tone. */
  active?: boolean;
  /**
   * Unread/notification count rendered as a small ember badge at the top-right.
   * Hidden when 0 or undefined; capped at "99+". Used by the header bell.
   */
  badgeCount?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  testID?: string;
};

function resolveTone(tone: IconBtnTone): { bg: string; border: string } {
  if (tone === "neutral") return { bg: "$surface2", border: "$border" };
  if (tone === "ghost") return { bg: "transparent", border: "transparent" };
  const t = toneTokens(tone);
  return { bg: t.dim, border: t.dim };
}

/** A concrete colour: SVG can't resolve a `$token`. */
function foreground(
  tone: IconBtnTone,
  active: boolean,
  color: Colours,
): string {
  if (active) return color.$primaryText;
  if (tone === "neutral" || tone === "ghost") return color.$text2;
  return color[toneTokens(tone).text as ColourName];
}

export function IconBtn({
  icon,
  onPress,
  tone = "neutral",
  size = 36,
  active = false,
  badgeCount,
  disabled = false,
  accessibilityLabel,
  accessibilityState,
  testID,
}: IconBtnProps) {
  const t = useT();
  const { color, pick } = usePalette();
  const resolved = resolveTone(tone);
  const bg = active ? "$primaryDim" : resolved.bg;
  const border = active ? "$primaryDim" : resolved.border;
  // Concrete hex for the icon glyph — lucide/react-native-svg can't resolve a
  // Tamagui `$token` string, so the tint must be a real colour value.
  const fgHex = foreground(tone, active, color);

  // Inject the resolved foreground onto the icon. `iconDefaults()` sets
  // `color: "currentColor"` (a placeholder SVG can't inherit from at the Svg
  // root), so we override that; an explicit concrete colour from the caller is
  // preserved.
  const iconColor = (icon as { props?: { color?: unknown } })?.props?.color;
  const callerSetConcreteColor =
    typeof iconColor === "string" && iconColor !== "currentColor";
  const tintedIcon =
    isValidElement(icon) && !callerSetConcreteColor
      ? cloneElement(icon as ReactElement<{ color?: string }>, {
          color: fgHex,
        })
      : icon;

  const showBadge = typeof badgeCount === "number" && badgeCount > 0;
  const badgeLabel = showBadge
    ? badgeCount > 99
      ? "99+"
      : String(badgeCount)
    : null;

  const circle = (
    <View style={{ flexShrink: 0, position: "relative" }}>
      <View
        width={size}
        height={size}
        minWidth={size}
        minHeight={size}
        borderRadius={9999}
        flexDirection="row"
        alignItems="center"
        justifyContent="center"
        backgroundColor={bg}
        borderColor={border}
        borderWidth={1}
        style={{ flexShrink: 0 }}
      >
        {tintedIcon}
      </View>
      {badgeLabel !== null && (
        <View
          position="absolute"
          top={-4}
          right={-4}
          minWidth={18}
          height={18}
          paddingHorizontal={5}
          borderRadius={9999}
          backgroundColor="$ember"
          borderColor="$bg"
          borderWidth={2}
          alignItems="center"
          justifyContent="center"
          testID={testID ? `${testID}-badge` : undefined}
          accessibilityLabel={t("unread", { number: badgeCount })}
        >
          <Text
            color={pick("#fff", color.$ink)}
            fontSize={10}
            fontWeight="700"
            lineHeight={12}
            numberOfLines={1}
          >
            {badgeLabel}
          </Text>
        </View>
      )}
    </View>
  );

  if (!onPress) {
    // Non-pressable: a plain View, nest-safe inside a row Pressable.
    return (
      <View
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        style={{ flexShrink: 0 }}
      >
        {circle}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected: active, ...accessibilityState }}
      // Expand the effective touch target to the 44pt floor (Apple HIG) when
      // the visual diameter is smaller — keeps the 36pt look, 44pt tap area.
      hitSlop={Math.max(0, Math.ceil((44 - size) / 2))}
      onPress={(event) => {
        // Don't let the tap bubble to a parent row Pressable.
        event?.stopPropagation?.();
        onPress(event);
      }}
      style={({ pressed }) => ({
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        flexShrink: 0,
      })}
    >
      {circle}
    </Pressable>
  );
}

/** The resolved foreground colour (concrete hex) for a tone — primitives use
 * this to colour an icon glyph passed to a non-Tamagui (SVG) consumer. Dark
 * only, for files not converted to light yet. */
export function iconBtnForeground(tone: IconBtnTone, active = false): string {
  return foreground(tone, active, darkColours);
}
