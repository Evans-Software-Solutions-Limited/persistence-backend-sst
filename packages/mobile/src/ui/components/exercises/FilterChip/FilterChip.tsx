import { Text, View } from "@tamagui/core";
import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { Pressable } from "react-native";

import { themed, usePalette } from "@/ui/theme/ColourMode";

/**
 * <FilterChip> — pill-shaped quick-filter toggle for the Train > Exercises
 * filter rail.
 * Source: ~/Downloads/handoff/design-source/prototype-hubs.jsx:110–117
 * (`TrainExercisesContent`) + screens/library.jsx:131–142.
 *
 * PER-247 (canvas T5 `.chip`): 34pt tall, 14pt horizontal padding. Inactive =
 * `$surface2` fill + `$text2` label + `$border2`. Active = a cyan tint with a
 * `$primary` label and border.
 *
 * `icon` puts a glyph before the label (or alone, for an icon-only chip such
 * as the rail's advanced-filters button), tinted to match the label.
 */

/** Pressable feedback — dim to 0.85 while pressed; never shrink in the rail.
 * Extracted so both press branches are unit-testable. */
export const chipPressStyle = ({ pressed }: { pressed: boolean }) => ({
  opacity: pressed ? 0.85 : 1,
  flexShrink: 0,
});

const useFills = themed(({ color, wash }) => ({
  on: wash("primary", 0.12),
  off: color.$surface2,
}));

export type FilterChipProps = {
  active?: boolean;
  onPress: () => void;
  children?: ReactNode;
  icon?: ReactNode;
  accessibilityLabel?: string;
  testID?: string;
};

export function FilterChip({
  active = false,
  onPress,
  children,
  icon,
  accessibilityLabel,
  testID,
}: FilterChipProps) {
  const { color } = usePalette();
  const fills = useFills();
  const hasLabel = children !== undefined && children !== null;
  // lucide can't read a Tamagui `$token`, so the tint is a concrete colour.
  const tintedIcon = isValidElement(icon)
    ? cloneElement(icon as ReactElement<{ color?: string }>, {
        color: active ? color.$primaryText : color.$text2,
      })
    : icon;
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      style={chipPressStyle}
    >
      <View
        height={34}
        minWidth={34}
        paddingHorizontal={hasLabel ? 14 : 12}
        gap={6}
        borderRadius={9999}
        flexDirection="row"
        alignItems="center"
        justifyContent="center"
        borderWidth={1}
        borderColor={active ? "$primaryLine" : "$border2"}
        style={{ backgroundColor: active ? fills.on : fills.off }}
      >
        {tintedIcon}
        {hasLabel ? (
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={13}
            color={active ? "$primaryText" : "$text2"}
          >
            {children}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
