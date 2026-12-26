import { useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
  type ViewInstance,
} from "react-native";
import { Text, View } from "@tamagui/core";
import { IconCheck, IconChevronD } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { displayDefaultName } from "@/domain/services/userMeals.service";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <MealPickerPresenter> — the "Meal" field shared by the Snap, Scan and
 * Search drawers. PER-174 (canvas N2b / N2c / N30): it picks one of Your
 * meals ("Meal 4"), not one of the four fixed slots. The row reads
 * "Meal  [Meal 4 ⌄]"; tapping the value drops a list of the meals down over
 * the sheet (anchored under the value, flipping above it near the bottom of
 * the screen), with a tick on the current one. Pure apart from its
 * open/closed state.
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

/** Where the trigger sits on screen (window coordinates). */
type Anchor = { x: number; y: number; width: number; height: number };

const MENU_WIDTH = 220;
const MENU_ROW = 44;
const MENU_GAP = 6;
const SCREEN_MARGIN = 12;

/**
 * Where the dropdown card goes: under the trigger, right edges aligned, or
 * above it when there isn't room below. Clamped inside the window. Before the
 * trigger has been measured it sits a third of the way down, centred.
 */
export function dropdownPosition(
  anchor: Anchor | null,
  count: number,
  window: { width: number; height: number },
): { top: number; left: number; width: number; maxHeight: number } {
  const width = Math.min(MENU_WIDTH, window.width - SCREEN_MARGIN * 2);
  const wanted = count * MENU_ROW + 8;
  if (!anchor) {
    return {
      top: window.height / 3,
      left: (window.width - width) / 2,
      width,
      maxHeight: Math.min(wanted, window.height / 2),
    };
  }
  const left = Math.max(
    SCREEN_MARGIN,
    Math.min(
      anchor.x + anchor.width - width,
      window.width - width - SCREEN_MARGIN,
    ),
  );
  const below = anchor.y + anchor.height + MENU_GAP;
  const roomBelow = window.height - below - SCREEN_MARGIN;
  const roomAbove = anchor.y - MENU_GAP - SCREEN_MARGIN;
  if (wanted <= roomBelow || roomBelow >= roomAbove) {
    return { top: below, left, width, maxHeight: Math.min(wanted, roomBelow) };
  }
  const maxHeight = Math.min(wanted, roomAbove);
  return { top: anchor.y - MENU_GAP - maxHeight, left, width, maxHeight };
}

export function MealPickerPresenter({
  meals,
  value,
  onChange,
  testID = "meal-picker",
}: MealPickerProps) {
  const { color, shadowOpacity } = usePalette();
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const triggerRef = useRef<ViewInstance>(null);
  const window = useWindowDimensions();
  const t = useT();
  const label = displayDefaultName(
    meals.find((m) => m.key === value)?.label ?? "",
  );

  // The list opens as a dropdown floating over the sheet (a transparent
  // modal anchored to the value), not inline: inline it pushed every field
  // below it down the sheet. Tap outside or Android back closes it.
  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setAnchor(null);
    setOpen(true);
    triggerRef.current?.measureInWindow((x, y, width, height) =>
      setAnchor({ x, y, width, height }),
    );
  };
  const position = dropdownPosition(anchor, meals.length, window);

  return (
    <View>
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        paddingVertical={10}
      >
        <Text fontFamily="$body" fontWeight="500" fontSize={15} color="$text">
          {t("fuel:mealsPicker.meal")}
        </Text>
        <Pressable
          ref={triggerRef}
          onPress={toggle}
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={t("fuel:mealsPicker.value", { name: label })}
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
            borderColor="$hairline"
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
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
      >
        <Pressable
          style={{ flex: 1 }}
          onPress={() => setOpen(false)}
          accessibilityLabel={t("fuel:mealsPicker.closeList")}
          testID={`${testID}-backdrop`}
        >
          <View
            position="absolute"
            top={position.top}
            left={position.left}
            width={position.width}
            maxHeight={position.maxHeight}
            borderRadius={14}
            borderWidth={1}
            borderColor="$border2"
            backgroundColor="$surface3"
            paddingHorizontal={14}
            paddingVertical={4}
            overflow="hidden"
            style={{
              shadowColor: color.$shadow,
              shadowOpacity: shadowOpacity(0.4),
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 8 },
              elevation: 12,
            }}
            testID={`${testID}-dropdown`}
          >
            <ScrollView bounces={false} keyboardShouldPersistTaps="handled">
              <MealOptions
                meals={meals}
                value={value}
                onPick={(key) => {
                  onChange(key);
                  setOpen(false);
                }}
                testID={testID}
              />
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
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
  const { color } = usePalette();
  // Re-renders the names when the language changes.
  useT();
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
            borderColor="$border"
          >
            <Text
              fontFamily="$body"
              fontSize={15}
              color="$text"
              numberOfLines={1}
            >
              {displayDefaultName(m.label)}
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
