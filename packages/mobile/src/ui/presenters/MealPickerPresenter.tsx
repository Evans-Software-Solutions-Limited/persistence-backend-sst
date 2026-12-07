import { useState } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { IconCheck, IconChevronD } from "@/ui/components/icons";
import { color } from "@/ui/theme/tokens";

/**
 * <MealPickerPresenter> — the "Meal" field shared by the Snap, Scan and
 * Search drawers. PER-174 (canvas N2b / N2c / N30): it picks one of Your
 * meals ("Meal 4"), not one of the four fixed slots. The row reads
 * "Meal  [Meal 4 ⌄]"; tapping the value lists the meals below it, with a tick
 * on the current one. Pure apart from its open/closed state.
 */

/** One of Your meals, as the picker lists it. */
export type MealChoice = { key: string; label: string };

export type MealPickerProps = {
  meals: readonly MealChoice[];
  /** The picked meal's key. */
  value: string;
  onChange: (key: string) => void;
  testID?: string;
};

const HAIRLINE = "rgba(255,255,255,0.06)";

export function MealPickerPresenter({
  meals,
  value,
  onChange,
  testID = "meal-picker",
}: MealPickerProps) {
  const [open, setOpen] = useState(false);
  const label = meals.find((m) => m.key === value)?.label ?? "";
  return (
    <View>
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        paddingVertical={10}
      >
        <Text fontFamily="$body" fontWeight="500" fontSize={15} color="$text">
          Meal
        </Text>
        <Pressable
          onPress={() => setOpen((o) => !o)}
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={`Meal, ${label}`}
          accessibilityState={{ expanded: open }}
        >
          <View
            flexDirection="row"
            alignItems="center"
            justifyContent="flex-end"
            gap={6}
            height={40}
            minWidth={88}
            paddingHorizontal={14}
            borderRadius={12}
            borderWidth={1}
            borderColor="rgba(255,255,255,0.08)"
            backgroundColor="$surface2"
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={15}
              color="$text"
              numberOfLines={1}
              testID={`${testID}-value`}
            >
              {label}
            </Text>
            <IconChevronD size={14} color={color.$text} />
          </View>
        </Pressable>
      </View>
      {open ? (
        <MealOptions
          meals={meals}
          value={value}
          onPick={(key) => {
            onChange(key);
            setOpen(false);
          }}
          testID={testID}
        />
      ) : null}
    </View>
  );
}

/** Your meals as a list, the current one ticked. Shared with the Search
 * drawer's meal title (N30). */
export function MealOptions({
  meals,
  value,
  onPick,
  testID,
}: {
  meals: readonly MealChoice[];
  value: string;
  onPick: (key: string) => void;
  testID: string;
}) {
  return (
    <View testID={`${testID}-options`}>
      {meals.map((m) => (
        <Pressable
          key={m.key}
          onPress={() => onPick(m.key)}
          testID={`${testID}-option-${m.key}`}
          accessibilityRole="radio"
          accessibilityState={{ checked: m.key === value }}
        >
          <View
            flexDirection="row"
            alignItems="center"
            justifyContent="space-between"
            height={44}
            borderBottomWidth={1}
            borderColor={HAIRLINE}
          >
            <Text
              fontFamily="$body"
              fontSize={15}
              color="$text"
              numberOfLines={1}
            >
              {m.label}
            </Text>
            {m.key === value ? (
              <IconCheck size={16} color={color.$text} />
            ) : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
}
