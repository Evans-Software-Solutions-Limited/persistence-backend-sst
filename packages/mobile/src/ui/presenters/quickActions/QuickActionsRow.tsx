import { Text, View } from "@tamagui/core";
import type { Ref } from "react";
import { Pressable, type HostInstance } from "react-native";
import type { TabBarIcon, TabBarMode } from "@/ui/components/foundation/TabBar";
import { IconChevronR, IconPlay } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { color } from "@/ui/theme";

export type QuickActionRow = {
  id: string;
  icon: TabBarIcon;
  title: string;
  subtitle?: string;
  isNew?: boolean;
  /** Can't be used right now (a start action while a workout runs). */
  disabled?: boolean;
  /** Changes what the panel shows, rather than closing it. */
  staysOpen?: boolean;
  /** Starts a workout: a play mark for the arrow, and "Start Push A" spoken. */
  startLabel?: string;
  onPress: () => void;
};

/** The panel's colours in each mode. */
export const TONE = {
  athlete: {
    accent: color.$primary,
    ink: color.$primaryInk,
    tile: "rgba(34,211,238,0.10)",
  },
  coach: {
    accent: color.$accentTrainer,
    ink: "#1E1236",
    tile: "rgba(167,139,250,0.14)",
  },
} as const;

/** One row of the quick actions panel. */
export function QuickActionsRow({
  row,
  mode,
  first,
  ref,
}: {
  row: QuickActionRow;
  mode: TabBarMode;
  first: boolean;
  ref?: Ref<HostInstance>;
}) {
  const t = useT();
  const tone = TONE[mode];
  const Icon = row.icon;
  const body = (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      minHeight={52}
      paddingVertical={10}
      borderTopWidth={first ? 0 : 1}
      borderTopColor="$border"
      opacity={row.disabled ? 0.4 : 1}
    >
      <View
        width={36}
        height={36}
        borderRadius={10}
        alignItems="center"
        justifyContent="center"
        backgroundColor={tone.tile}
      >
        <Icon size={20} color={tone.accent} strokeWidth={1.75} />
      </View>
      <View flex={1} gap={2}>
        <View flexDirection="row" alignItems="center" gap={6}>
          <Text
            flexShrink={1}
            fontFamily="$body"
            fontWeight="600"
            fontSize={14}
            lineHeight={18}
            color="$text"
          >
            {row.title}
          </Text>
          {row.isNew ? (
            <View
              backgroundColor="$primary"
              borderRadius={4}
              paddingVertical={3}
              paddingHorizontal={5}
            >
              <Text
                fontFamily="$mono"
                fontWeight="700"
                fontSize={9}
                lineHeight={9}
                letterSpacing={0.8}
                color="$primaryInk"
                allowFontScaling={false}
              >
                {t("train:quickActions.new")}
              </Text>
            </View>
          ) : null}
        </View>
        {row.subtitle ? (
          <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
            {row.subtitle}
          </Text>
        ) : null}
      </View>
      {row.startLabel ? (
        <IconPlay size={16} color={tone.accent} />
      ) : (
        <IconChevronR size={16} color={color.$text3} />
      )}
    </View>
  );
  const label = [
    row.startLabel ?? row.title,
    row.isNew ? t("train:quickActions.newSpoken") : null,
    row.subtitle,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Pressable
      ref={ref}
      testID={`quick-action-${row.id}`}
      onPress={row.onPress}
      disabled={row.disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: row.disabled === true }}
    >
      {body}
    </Pressable>
  );
}
