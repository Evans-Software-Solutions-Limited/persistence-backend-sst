import { fireEvent } from "@testing-library/react-native";
import { ScrollView } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { ClientTabStrip, isClientTab } from "../ClientTabStrip";

/** PER-189: the C3b / C3.xb client tab strip. */

function layout(x: number, width: number) {
  return { nativeEvent: { layout: { x, y: 0, width, height: 36 } } };
}

function flat(style: unknown): Record<string, unknown> {
  return Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
}

describe("ClientTabStrip", () => {
  it("shows a count after a tab's label (C3b 'Check-ins 1'), none at 0", () => {
    const view = renderWithTheme(
      <ClientTabStrip
        active="overview"
        onChange={jest.fn()}
        counts={{ "check-ins": 1, photos: 0 }}
      />,
    );
    expect(view.getByTestId("client-tab-check-ins-count").props.children).toBe(
      "1",
    );
    expect(view.getByLabelText("Check-ins, 1 to review")).toBeTruthy();
    expect(view.queryByTestId("client-tab-photos-count")).toBeNull();
  });

  it("sits 12pt down with 6pt gaps under the full header, 10/2 under the compact one", () => {
    const full = renderWithTheme(
      <ClientTabStrip active="overview" onChange={jest.fn()} />,
    );
    expect(flat(full.getByTestId("client-tabs").props.style).marginTop).toBe(
      12,
    );
    expect(
      flat(full.UNSAFE_getByType(ScrollView).props.contentContainerStyle).gap,
    ).toBe(6);
    full.unmount();
    const compact = renderWithTheme(
      <ClientTabStrip active="training" onChange={jest.fn()} compact />,
    );
    expect(flat(compact.getByTestId("client-tabs").props.style).marginTop).toBe(
      10,
    );
    expect(
      flat(compact.UNSAFE_getByType(ScrollView).props.contentContainerStyle)
        .gap,
    ).toBe(2);
  });

  it("calls onChange with the tab pressed", () => {
    const onChange = jest.fn();
    const view = renderWithTheme(
      <ClientTabStrip active="overview" onChange={onChange} />,
    );
    fireEvent.press(view.getByTestId("client-tab-habits"));
    expect(onChange).toHaveBeenCalledWith("habits");
  });

  it("scrolls the open tab into view only when it is out of view (C3.5d)", () => {
    const scrollTo = jest
      .spyOn(ScrollView.prototype, "scrollTo")
      .mockImplementation(() => {});
    try {
      const onChange = jest.fn();
      const view = renderWithTheme(
        <ClientTabStrip active="habits" onChange={onChange} compact />,
      );
      const scroll = view.UNSAFE_getByType(ScrollView);
      // Tab layouts before the strip's width is known: nothing to do yet.
      fireEvent(
        view.getByTestId("client-tab-overview"),
        "layout",
        layout(0, 80),
      );
      fireEvent(view.getByTestId("client-tab-body"), "layout", layout(380, 50));
      fireEvent(
        view.getByTestId("client-tab-habits"),
        "layout",
        layout(432, 60),
      );
      expect(scrollTo).not.toHaveBeenCalled();
      // The strip is 350 wide: Habits (432–492) is off to the right.
      fireEvent(scroll, "layout", layout(0, 350));
      expect(scrollTo).toHaveBeenLastCalledWith({ x: 166, animated: false });
      scrollTo.mockClear();

      // Overview, now off to the left, is scrolled back with a margin.
      view.rerender(
        <ClientTabStrip active="overview" onChange={onChange} compact />,
      );
      expect(scrollTo).toHaveBeenLastCalledWith({ x: 0, animated: false });
      scrollTo.mockClear();

      // Body (380–430) is in view after the coach scrolls to 120: no jump.
      fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 120 } } });
      view.rerender(
        <ClientTabStrip active="body" onChange={onChange} compact />,
      );
      expect(scrollTo).not.toHaveBeenCalled();
    } finally {
      scrollTo.mockRestore();
    }
  });

  it("isClientTab", () => {
    expect(isClientTab("habits")).toBe(true);
    expect(isClientTab("nope")).toBe(false);
    expect(isClientTab(3)).toBe(false);
  });
});
