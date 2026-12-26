import { Text, View } from "@tamagui/core";
import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { Pressable } from "react-native";

import { IconChevronR, iconDefaults } from "../icons";
import { Skeleton } from "../Skeleton";
import { type Tone, toneTokens, useToneColours } from "../foundation/tones";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <DrawerRow> — icon + title/sub stack + trailing slot + chevron. A row of
 * the profile menu, straight on the panel like a <FlatRow>, with no box of its
 * own (PER-242). <DrawerSection> draws the hairlines between rows.
 * Source: extra.jsx:119.
 * Implements 01-design-system/design.md § Composite primitives #2 +
 * STORY-004 AC 4.6 (loading skeleton).
 */

/**
 * One word stays whole and more take two lines, getting smaller only when the
 * phone's text size leaves no room for that.
 */
const fitTitle = (title: string) => ({
  numberOfLines: /\s/.test(title.trim()) ? 2 : 1,
  adjustsFontSizeToFit: true,
  minimumFontScale: 0.45,
});

export type DrawerRowProps = {
  /** Drawn in the tone's colour: an icon alone has none, and comes out black. */
  icon: ReactNode;
  /** The icon and its square. `error` colours the title too. */
  tone?: Extract<Tone, "primary" | "trainer" | "error">;
  title: string;
  sub?: string;
  trailing?: ReactNode;
  onPress?: () => void;
  /** Swap title/sub for skeleton blocks (offline-first cache-loading state). */
  loading?: boolean;
  testID?: string;
  accessibilityLabel?: string;
};

export function DrawerRow({
  icon,
  tone = "primary",
  title,
  sub,
  trailing,
  onPress,
  loading = false,
  testID,
  accessibilityLabel,
}: DrawerRowProps) {
  const { color } = usePalette();
  const tones = useToneColours();
  const body = (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      width="100%"
      paddingVertical={12}
      minHeight={52}
    >
      <View
        width={36}
        height={36}
        borderRadius={10}
        backgroundColor={toneTokens(tone).dim}
        alignItems="center"
        justifyContent="center"
      >
        {isValidElement(icon)
          ? cloneElement(icon as ReactElement<{ color?: string }>, {
              color: tones[tone].text,
            })
          : icon}
      </View>

      <View flex={1}>
        {loading ? (
          <View gap={6}>
            <Skeleton
              width={54}
              height={12}
              variant="text"
              testID={testID ? `${testID}-skeleton-title` : undefined}
            />
            <Skeleton width={80} height={10} variant="text" />
          </View>
        ) : (
          <>
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={20}
              letterSpacing={-0.3}
              color={tone === "error" ? "$errorText" : "$text"}
              {...fitTitle(title)}
            >
              {title}
            </Text>
            {sub ? (
              <Text
                fontFamily="$body"
                fontSize={11}
                color="$text3"
                marginTop={1}
                // Past 3x (33pt) "Permanently" is wider than the row and splits.
                maxFontSizeMultiplier={3}
              >
                {sub}
              </Text>
            ) : null}
          </>
        )}
      </View>

      {trailing}
      <IconChevronR {...iconDefaults({ size: 14 })} color={color.$text3} />
    </View>
  );

  if (!onPress || loading) {
    return (
      <View testID={testID} accessibilityLabel={accessibilityLabel}>
        {body}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      {body}
    </Pressable>
  );
}
