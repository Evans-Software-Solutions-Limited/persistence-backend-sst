import { act, fireEvent } from "@testing-library/react-native";
import { Pressable, StyleSheet, Text } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { SwipeToRemove, useSwipeRowAccessibility } from "../SwipeToRemove";

type Reaction = {
  prepare: () => boolean;
  react: (now: boolean, before: boolean | null) => void;
};
const mockSwipe = {
  props: {} as Record<string, unknown>,
  translation: { value: 0 },
  close: jest.fn(),
  reaction: null as Reaction | null,
};
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockSwipe.props = props;
    const actions = props.renderRightActions as (
      ...args: unknown[]
    ) => React.ReactNode;
    return (
      <>
        {props.children as React.ReactNode}
        {actions({ value: 0 }, mockSwipe.translation, {
          close: mockSwipe.close,
        })}
      </>
    );
  },
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: jest.requireActual<object>("react-native"),
  useAnimatedStyle: (style: () => object) => style(),
  // One shared value for the life of the row, as on a phone.
  useSharedValue: (init: unknown) =>
    jest.requireActual<typeof import("react")>("react").useRef({ value: init })
      .current,
  useAnimatedReaction: (
    prepare: Reaction["prepare"],
    react: Reaction["react"],
  ) => {
    mockSwipe.reaction = { prepare, react };
  },
}));
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) =>
    fn(...args),
}));

function Row() {
  return (
    <Pressable
      testID="row"
      accessibilityRole="button"
      {...useSwipeRowAccessibility()}
    >
      <Text>Hello</Text>
    </Pressable>
  );
}
const onRemove = jest.fn();
const show = (enabled?: boolean) =>
  renderWithTheme(
    <SwipeToRemove
      testID="swipe"
      label="Remove"
      accessibilityLabel="Remove notification"
      onRemove={onRemove}
      enabled={enabled}
    >
      <Row />
    </SwipeToRemove>,
  );
const hidden = { includeHiddenElements: true };

/** Drag the row `distance` to the left, step by step, and let go. */
let wasFull: boolean | null = null;
const drag = (distance: number) => {
  mockSwipe.translation.value = -distance;
  const isFull = mockSwipe.reaction!.prepare();
  mockSwipe.reaction!.react(isFull, wasFull);
  wasFull = isFull;
};
const letGo = () =>
  act(() => (mockSwipe.props.onSwipeableWillOpen as () => void)());
const layOut = (ui: ReturnType<typeof show>) => {
  const parents = ui.UNSAFE_root.findAll(
    (node: { props: Record<string, unknown> }) => !!node.props.onLayout,
  );
  act(() =>
    (parents[0]!.props.onLayout as (e: unknown) => void)({
      nativeEvent: { layout: { width: 400 } },
    }),
  );
};

beforeEach(() => {
  onRemove.mockClear();
  mockSwipe.close.mockClear();
  mockSwipe.translation.value = 0;
  wasFull = null;
});

describe("SwipeToRemove", () => {
  it("shows Remove after a short swipe, and a tap on it removes", () => {
    const ui = show();
    layOut(ui);
    drag(0);
    drag(90);
    letGo();
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.press(ui.getByTestId("swipe-remove", hidden));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(mockSwipe.close).toHaveBeenCalled();
  });

  it("dims Remove while it's held", () => {
    const ui = show();
    const remove = () => ui.getByTestId("swipe-remove", hidden);
    expect(StyleSheet.flatten(remove().props.style).opacity).toBe(1);
    fireEvent(remove(), "responderGrant", {
      nativeEvent: {},
      persist: () => {},
      currentTarget: { measure: () => {} },
    });
    expect(StyleSheet.flatten(remove().props.style).opacity).toBe(0.8);
  });

  it("removes on a full swipe", () => {
    layOut(show());
    drag(0);
    drag(230);
    letGo();
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("doesn't when the row is dragged back before letting go", () => {
    layOut(show());
    drag(0);
    drag(230);
    drag(100);
    letGo();
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("leaves right swipes to the back gesture until the row is open", () => {
    layOut(show());
    expect(mockSwipe.props.dragOffsetFromLeft).toBeGreaterThan(2_000);
    expect(mockSwipe.props.hitSlop).toEqual({ left: -32 });
    letGo();
    expect(mockSwipe.props.dragOffsetFromLeft).toBe(10);
    act(() => (mockSwipe.props.onSwipeableWillClose as () => void)());
    expect(mockSwipe.props.dragOffsetFromLeft).toBeGreaterThan(2_000);
  });

  it("gives screen readers the action on the row, not a hidden button", () => {
    const ui = show();
    const row = ui.getByTestId("row");
    expect(row.props.accessibilityActions).toEqual([
      { name: "remove", label: "Remove notification" },
    ]);
    expect(ui.queryByTestId("swipe-remove")).toBeNull();
    fireEvent(row, "accessibilityAction", {
      nativeEvent: { actionName: "activate" },
    });
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent(row, "accessibilityAction", {
      nativeEvent: { actionName: "remove" },
    });
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("does nothing when turned off", () => {
    const ui = show(false);
    expect(mockSwipe.props.enabled).toBe(false);
    expect(ui.getByTestId("row").props.accessibilityActions).toBeUndefined();
  });
});
