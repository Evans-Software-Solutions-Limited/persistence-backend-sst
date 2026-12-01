import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";

// spec-12.5 (T-12.5.2, PER-163): the checklist rows are memoised. Count real
// row renders by spying on the `Text` each row draws its label with.
const mockLabelRender = jest.fn();
jest.mock("@/ui/components", () => {
  const actual = jest.requireActual("@/ui/components");
  const React = jest.requireActual("react") as typeof import("react");
  function SpiedText(props: { children?: unknown; variant?: string }) {
    if (props.variant === "body") mockLabelRender(props.children);
    return React.createElement(actual.Text, props);
  }
  return { ...actual, Text: SpiedText };
});

// eslint-disable-next-line import/first
import { FilterAxisDetailPresenter } from "../FilterAxisDetailPresenter";

const ITEMS = [
  { key: "chest", label: "Chest" },
  { key: "back", label: "Back" },
  { key: "legs", label: "Legs" },
];

function rendersOf(label: string): number {
  return mockLabelRender.mock.calls.filter(([c]) => c === label).length;
}

beforeEach(() => mockLabelRender.mockClear());

describe("FilterAxisDetailPresenter row memoisation", () => {
  it("doesn't re-render rows on an unrelated parent update, and still calls the newest onToggle", () => {
    const first = jest.fn();
    const r = renderWithTheme(
      <FilterAxisDetailPresenter
        items={ITEMS}
        selectedKeys={["chest"]}
        onToggle={first}
        testID="f"
      />,
    );
    expect(rendersOf("Chest")).toBe(1);
    expect(rendersOf("Back")).toBe(1);

    // The axis screens re-render with a fresh inline onToggle and a fresh
    // (equal) selectedKeys array on every pending-filter change.
    const second = jest.fn();
    r.rerender(
      <FilterAxisDetailPresenter
        items={ITEMS}
        selectedKeys={["chest"]}
        onToggle={second}
        testID="f"
      />,
    );
    expect(rendersOf("Chest")).toBe(1);
    expect(rendersOf("Back")).toBe(1);
    expect(rendersOf("Legs")).toBe(1);

    fireEvent.press(r.getByTestId("f-row-legs"));
    expect(second).toHaveBeenCalledWith("legs");
    expect(first).not.toHaveBeenCalled();
  });

  it("re-renders only the row whose selection changed", () => {
    const onToggle = jest.fn();
    const r = renderWithTheme(
      <FilterAxisDetailPresenter
        items={ITEMS}
        selectedKeys={[]}
        onToggle={onToggle}
        testID="f"
      />,
    );
    r.rerender(
      <FilterAxisDetailPresenter
        items={ITEMS}
        selectedKeys={["back"]}
        onToggle={onToggle}
        testID="f"
      />,
    );
    expect(rendersOf("Back")).toBe(2);
    expect(rendersOf("Chest")).toBe(1);
    expect(rendersOf("Legs")).toBe(1);
    expect(r.getByTestId("f-row-back").props.accessibilityState.checked).toBe(
      true,
    );
  });

  it("renders sublabels and a list without a testID prefix", () => {
    const r = renderWithTheme(
      <FilterAxisDetailPresenter
        items={[{ key: "mine", label: "Mine", sublabel: "Exercises I made" }]}
        selectedKeys={[]}
        onToggle={() => {}}
      />,
    );
    expect(r.getByText("Exercises I made")).toBeTruthy();
    expect(r.getByTestId("filter-axis-row-mine")).toBeTruthy();
  });
});
