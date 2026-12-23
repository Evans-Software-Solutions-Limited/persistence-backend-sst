import { t } from "@persistence/i18n";
import { Text, View } from "@tamagui/core";
import { Pressable } from "react-native";
import { PLogoMark } from "@/ui/components/brand/PLogoMark";
import type { TabBarMode } from "@/ui/components/foundation/TabBar";
import { IconX } from "@/ui/components/icons";
import { color } from "@/ui/theme";
import { useLanguage } from "@/ui/hooks/useT";

/** How far P stands above the bar's top edge. */
export const P_OVERHANG = 28;
const P_SIZE = 60;
/** 3pt of page colour, then 3pt of accent, round a running P. */
const RING = 6;

const ACCENT = { athlete: color.$primary, coach: color.$accentTrainer };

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
 * clock under it; while the panel is open it is the close button.
 */
export function PButton({
  mode,
  open,
  elapsed,
  onPress,
}: {
  mode: TabBarMode;
  open: boolean;
  /** The running workout's clock, or null when nothing runs. */
  elapsed: string | null;
  onPress: () => void;
}) {
  // `pButtonLabel` reads the language on screen.
  useLanguage();
  const accent = ACCENT[mode];
  const live = elapsed !== null && !open;
  return (
    <View alignItems="center" width={86} pointerEvents="box-none">
      {live ? (
        <View
          testID="p-button-ring"
          position="absolute"
          top={-RING}
          width={P_SIZE + RING * 2}
          height={P_SIZE + RING * 2}
          borderRadius={P_SIZE / 2 + RING}
          borderWidth={3}
          borderColor={accent}
          backgroundColor="$bg"
          pointerEvents="none"
          style={{
            shadowColor: accent,
            shadowOpacity: 0.6,
            shadowRadius: 11,
            shadowOffset: { width: 0, height: 0 },
          }}
        />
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
          backgroundColor: open ? color.$text : accent,
          opacity: pressed ? 0.85 : 1,
          shadowColor: accent,
          shadowOpacity: 0.35,
          shadowRadius: 11,
          shadowOffset: { width: 0, height: 8 },
        })}
      >
        {open ? (
          <IconX size={26} color={color.$bg} strokeWidth={2.25} />
        ) : (
          <PLogoMark size={29} color={color.$bg} />
        )}
      </Pressable>
      {live ? (
        <Text
          testID="p-button-timer"
          marginTop={10}
          fontFamily="$mono"
          fontWeight="700"
          fontSize={11}
          lineHeight={13}
          color={accent}
          numberOfLines={1}
          allowFontScaling={false}
          // The button's own label says it.
          accessibilityElementsHidden
          importantForAccessibility="no"
          pointerEvents="none"
        >
          {elapsed}
        </Text>
      ) : null}
    </View>
  );
}
