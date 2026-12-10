import { Text, View } from "@tamagui/core";
import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { Pressable } from "react-native";

import { NEUTRAL_HEX } from "@/ui/components/foundation/tones";
import { color } from "@/ui/theme/tokens";

/**
 * <FilterChip> — pill-shaped quick-filter toggle for the Train > Exercises
 * filter rail.
 * Source: ~/Downloads/handoff/design-source/prototype-hubs.jsx:110–117
 * (`TrainExercisesContent`) + screens/library.jsx:131–142.
 *
 * 32pt tall, 14pt horizontal padding. Inactive = `$surface2` fill + `$text2`
 * label + `$border`. Active = `$primary` fill + `$primaryInk` label + `$primary`
 * border.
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
  const hasLabel = children !== undefined && children !== null;
  // lucide can't read a Tamagui `$token`, so the tint is a concrete colour.
  const tintedIcon = isValidElement(icon)
    ? cloneElement(icon as ReactElement<{ color?: string }>, {
        color: active ? color.$primaryInk : NEUTRAL_HEX.text2,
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
        height={32}
        minWidth={32}
        paddingHorizontal={hasLabel ? 14 : 10}
        gap={6}
        borderRadius={9999}
        flexDirection="row"
        alignItems="center"
        justifyContent="center"
        backgroundColor={active ? "$primary" : "$surface2"}
        borderWidth={1}
        borderColor={active ? "$primary" : "$border"}
      >
        {tintedIcon}
        {hasLabel ? (
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={12.5}
            color={active ? "$primaryInk" : "$text2"}
          >
            {children}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
