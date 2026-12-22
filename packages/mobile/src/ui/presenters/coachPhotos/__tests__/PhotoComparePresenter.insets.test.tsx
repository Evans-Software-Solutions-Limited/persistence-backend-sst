import { fireEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  PhotoComparePresenter,
  type PhotoCompareProps,
} from "../PhotoComparePresenter";

const side = (id: string, dateLabel: string) => ({
  id,
  dateLabel,
  photo: null,
});

const PROPS: PhotoCompareProps = {
  state: "ready",
  clientName: "Marcus Reid",
  clientFirst: "Marcus",
  pose: "Front",
  mode: "overview",
  left: side("a", "15 Sep"),
  right: side("b", "26 Oct"),
  dates: [
    { id: "b", dateLabel: "26 Oct" },
    { id: "a", dateLabel: "15 Sep" },
  ],
  strip: {
    weight: { from: "80.2", to: "82.4" },
    weightUnit: "kg",
    bodyFat: { from: "15.2", to: "14.5" },
    apart: { value: "6", unit: "weeks" },
  },
  thumbs: [
    { ...side("b", "26 Oct"), selected: true },
    { ...side("a", "15 Sep"), selected: true },
  ],
  wipe: 0.5,
  offline: false,
  onBack: jest.fn(),
  onPose: jest.fn(),
  onMode: jest.fn(),
  onWipe: jest.fn(),
  onPick: jest.fn(),
  onSwap: jest.fn(),
  onRetry: jest.fn(),
};

function renderCompare(bottom: number) {
  return renderWithTheme(
    <SafeAreaInsetsContext.Provider
      value={{ top: 44, left: 0, right: 0, bottom }}
    >
      <PhotoComparePresenter {...PROPS} />
    </SafeAreaInsetsContext.Provider>,
  );
}

type Node = ReturnType<ReturnType<typeof renderCompare>["getByTestId"]>;

/** Space kept clear below `node` by the host views around it. */
function clearBelow(node: Node): number {
  let total = 0;
  for (let n = node.parent; n; n = n.parent) {
    if (typeof n.type !== "string") continue;
    total += Number(StyleSheet.flatten(n.props.style)?.paddingBottom ?? 0);
  }
  return total;
}

describe("the compare page's bottom edge", () => {
  it.each([
    ["clears the home indicator", 34, 34],
    ["keeps 12pt on a phone without one", 0, 12],
  ])("%s", (_name, inset, expected) => {
    const view = renderCompare(inset);
    const scroll = view.getByTestId("photo-compare-scroll");
    expect(clearBelow(scroll)).toBe(expected);

    // The padding is outside the scroll, so rows that fit stay fixed.
    fireEvent(scroll, "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } },
    });
    fireEvent(scroll, "contentSizeChange", 390, 700);
    expect(view.getByTestId("photo-compare-scroll").props.scrollEnabled).toBe(
      false,
    );
    expect(
      StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom,
    ).toBeUndefined();
  });
});
