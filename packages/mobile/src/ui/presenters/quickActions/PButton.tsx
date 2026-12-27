import { t } from "@persistence/i18n";
import { Text, View } from "@tamagui/core";
import { Pressable, StyleSheet } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import { PLogoMark } from "@/ui/components/brand/PLogoMark";
import type { TabBarMode } from "@/ui/components/foundation/TabBar";
import { IconX } from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import { useLanguage } from "@/ui/hooks/useT";

/** How far P stands above the bar's top edge. */
export const P_OVERHANG = 28;
const P_SIZE = 60;
/** 3pt of page colour, then 3pt of accent, round a running P. */
const RING = 6;

const styles = StyleSheet.create({
  centre: { alignItems: "center", justifyContent: "center" },
});

const ACCENT = { athlete: "primary", coach: "accentTrainer" } as const;

/** What a screen reader says for each state of P. */
export function pButtonLabel(
  mode: TabBarMode,
  open: boolean,
  elapsed: string | null,
): string {
  if (open) return t("train:quickActions.close");
  const name =
    mode === "coach"
      ? t("train:quickActions.coachPanel")
      : t("train:quickActions.quickLog");
  return elapsed ? t("train:quickActions.running", { elapsed, name }) : name;
}

/**
 * <PButton>: the P in the tab bar's dip (PER-242, canvas FA6–FA8, FC5–FC7).
 * Opens the quick actions; while a workout runs it wears a ring and shows the
 * clock under it; while the panel is open it is the close button. Its mark
 * turns into the X as the panel comes up, and back as it leaves.
 */
export function PButton({
  mode,
  open,
  elapsed,
  shown,
  onPress,
}: {
  mode: TabBarMode;
  open: boolean;
  /** The running workout's clock, or null when nothing runs. */
  elapsed: string | null;
  /** How far the panel is up, 0 to 1. */
  shown: SharedValue<number>;
  onPress: () => void;
}) {
  // `pButtonLabel` reads the language on screen.
  useLanguage();
  const { color, pick } = usePalette();
  const accent = ACCENT[mode];
  const fill = color[`$${accent}`];
  const ring = color[`$${accent}Line`];
  const words = color[`$${accent}Text`];
  /** On white the glow is the line colour: the fill's own all but vanishes. */
  const glow = pick(fill, ring);
  /** The mark sits on the fill, so light draws it in ink. */
  const mark = pick(color.$bg, color[`$${accent}Ink`]);
  const live = elapsed !== null && !open;
  const closedStyle = useAnimatedStyle(() => ({ opacity: 1 - shown.value }));
  const openStyle = useAnimatedStyle(() => ({ opacity: shown.value }));
  const markStyle = useAnimatedStyle(() => ({
    opacity: 1 - shown.value,
    transform: [{ rotate: `${shown.value * 90}deg` }],
  }));
  const crossStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ rotate: `${(shown.value - 1) * 90}deg` }],
  }));
  return (
    <View alignItems="center" width={86} pointerEvents="box-none">
      {live ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              top: -RING,
              left: 0,
              right: 0,
              alignItems: "center",
            },
            closedStyle,
          ]}
        >
          <View
            testID="p-button-ring"
            width={P_SIZE + RING * 2}
            height={P_SIZE + RING * 2}
            borderRadius={P_SIZE / 2 + RING}
            borderWidth={3}
            borderColor={ring}
            backgroundColor="$bg"
            pointerEvents="none"
            style={{
              shadowColor: glow,
              shadowOpacity: pick(0.6, 0.28),
              shadowRadius: 11,
              shadowOffset: { width: 0, height: 0 },
            }}
          />
        </Animated.View>
      ) : null}
      <Pressable
        testID="p-button"
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={pButtonLabel(mode, open, elapsed)}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => ({
          width: P_SIZE,
          height: P_SIZE,
          borderRadius: P_SIZE / 2,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: fill,
          outlineWidth: 1,
          outlineColor: color[`$${accent}Edge`],
          outlineOffset: -1,
          opacity: pressed ? 0.85 : 1,
          shadowColor: glow,
          shadowOpacity: pick(0.35, 0.28),
          shadowRadius: 11,
          shadowOffset: { width: 0, height: 8 },
        })}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: P_SIZE / 2, backgroundColor: color.$text },
            openStyle,
          ]}
        />
        <Animated.View style={markStyle}>
          <PLogoMark size={29} color={mark} />
        </Animated.View>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.centre, crossStyle]}
        >
          <IconX
            size={26}
            color={pick(color.$bg, color.$surface)}
            strokeWidth={2.25}
          />
        </Animated.View>
      </Pressable>
      {live ? (
        <Animated.View pointerEvents="none" style={closedStyle}>
          <Text
            testID="p-button-timer"
            marginTop={10}
            fontFamily="$mono"
            fontWeight="700"
            fontSize={11}
            lineHeight={13}
            color={words}
            numberOfLines={1}
            allowFontScaling={false}
            // The button's own label says it.
            accessibilityElementsHidden
            importantForAccessibility="no"
            pointerEvents="none"
          >
            {elapsed}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}
