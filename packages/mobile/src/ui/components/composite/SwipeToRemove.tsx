import { Text, View } from "@tamagui/core";
import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
  Pressable,
} from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { IconTrash } from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import { fitWord } from "@/shared/utils/fitWord";

/** How much of the row is uncovered while it rests open. */
const OPEN_WIDTH = 88;
/** Let go this far across, and the row is removed without a tap. */
const FULL_SWIPE = 0.55;
const DRAG_START = 10;
/** Further than any screen. */
const NEVER = 10_000;
/** Starts closer to the left edge belong to the iOS back swipe. */
const BACK_SWIPE_EDGE = 32;

const REMOVE_ACTION = "remove";

type RowAccessibility = {
  accessibilityActions?: AccessibilityActionInfo[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
};
const RowAccessibilityContext = createContext<RowAccessibility>({});

/**
 * Remove, as an action for people who can't swipe. Spread it on the row's own
 * `Pressable`: a screen reader only offers the actions of the element it is on.
 * Empty outside a {@link SwipeToRemove}.
 */
export const useSwipeRowAccessibility = () =>
  useContext(RowAccessibilityContext);

export type SwipeToRemoveProps = {
  /** The row. Its `Pressable` spreads `useSwipeRowAccessibility()`. */
  children: ReactNode;
  onRemove: () => void;
  /** The word on the red panel. */
  label: string;
  /** What a screen reader calls the action, such as "Remove notification". */
  accessibilityLabel: string;
  testID?: string;
  enabled?: boolean;
};

/**
 * <SwipeToRemove> — swipe a row left to reveal Remove, or swipe it all the way
 * to remove it at once. The parent takes the row away in `onRemove`.
 *
 * ⚠ In a recycling list, give it a `key` with the row's id, or the next row
 * takes over this one's open position.
 */
export function SwipeToRemove({
  children,
  onRemove,
  label,
  accessibilityLabel,
  testID,
  enabled = true,
}: SwipeToRemoveProps) {
  const [isOpen, setIsOpen] = useState(false);
  const rowWidth = useSharedValue(0);
  const isFullSwipe = useRef(false);
  const onRemoveRef = useRef(onRemove);
  onRemoveRef.current = onRemove;

  const rowAccessibility = useMemo<RowAccessibility>(
    () =>
      enabled
        ? {
            accessibilityActions: [
              { name: REMOVE_ACTION, label: accessibilityLabel },
            ],
            onAccessibilityAction: ({ nativeEvent }) => {
              if (nativeEvent.actionName === REMOVE_ACTION)
                onRemoveRef.current();
            },
          }
        : {},
    [enabled, accessibilityLabel],
  );

  return (
    <View
      onLayout={({ nativeEvent }) => {
        rowWidth.value = nativeEvent.layout.width;
      }}
    >
      <ReanimatedSwipeable
        testID={testID}
        enabled={enabled}
        rightThreshold={OPEN_WIDTH / 2}
        // Dragging right does nothing on a closed row, so leave it to the
        // back swipe, which iOS 26 takes from anywhere on the page.
        dragOffsetFromLeft={isOpen ? DRAG_START : NEVER}
        hitSlop={{ left: -BACK_SWIPE_EDGE }}
        onSwipeableWillOpen={() => {
          setIsOpen(true);
          if (isFullSwipe.current) onRemoveRef.current();
        }}
        onSwipeableWillClose={() => setIsOpen(false)}
        renderRightActions={(_progress, translation, methods) => (
          <RemovePanel
            label={label}
            testID={testID ? `${testID}-remove` : undefined}
            translation={translation}
            rowWidth={rowWidth}
            onFullSwipe={(isFull) => {
              isFullSwipe.current = isFull;
            }}
            onPress={() => {
              methods.close();
              onRemoveRef.current();
            }}
          />
        )}
      >
        <RowAccessibilityContext.Provider value={rowAccessibility}>
          {children}
        </RowAccessibilityContext.Provider>
      </ReanimatedSwipeable>
    </View>
  );
}

/**
 * The red panel. It is as wide as the gap the row leaves, so it never shows
 * through a see-through row, and fills the whole gap on a full swipe.
 */
function RemovePanel({
  label,
  testID,
  translation,
  rowWidth,
  onFullSwipe,
  onPress,
}: {
  label: string;
  testID?: string;
  translation: SharedValue<number>;
  rowWidth: SharedValue<number>;
  onFullSwipe: (isFull: boolean) => void;
  onPress: () => void;
}) {
  const { color, pick } = usePalette();
  const ink = pick("#fff", color.$onDanger);
  // Sent to JS as it changes, so it is there before the release is: by the time
  // the release arrives, the row is already moving back.
  useAnimatedReaction(
    () =>
      rowWidth.value > 0 && -translation.value >= rowWidth.value * FULL_SWIPE,
    (isFull, wasFull) => {
      if (wasFull !== null && isFull !== wasFull)
        scheduleOnRN(onFullSwipe, isFull);
    },
  );
  const gap = useAnimatedStyle(() => ({
    width: Math.max(0, -translation.value),
  }));

  return (
    // Hidden from screen readers: the row carries the action instead.
    <View
      width={OPEN_WIDTH}
      height="100%"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={[
          { position: "absolute", top: 0, bottom: 0, right: 0 },
          { overflow: "hidden" },
          gap,
        ]}
      >
        <Pressable
          testID={testID}
          onPress={onPress}
          style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.8 : 1 })}
        >
          <View flex={1} alignItems="flex-end" backgroundColor="$error">
            <View
              flex={1}
              width={OPEN_WIDTH}
              alignItems="center"
              justifyContent="center"
              gap={3}
            >
              <IconTrash size={18} color={ink} strokeWidth={2.2} />
              <Text
                fontFamily="$body"
                fontSize={11}
                fontWeight="700"
                color={ink}
                {...fitWord(label)}
              >
                {label}
              </Text>
            </View>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}
