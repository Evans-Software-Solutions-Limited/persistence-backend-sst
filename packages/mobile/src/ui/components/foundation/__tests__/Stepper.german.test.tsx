import { act, fireEvent } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { parseTypedNumber } from "@/shared/utils/typed-number";
import { RepRange } from "../RepRange";
import { Stepper } from "../Stepper";

const stepper = (value: number, onBlur = jest.fn()) => (
  <Stepper
    label="Gewicht"
    value={value}
    onDec={jest.fn()}
    onInc={jest.fn()}
    onType={jest.fn()}
    onBlur={onBlur}
    testID="s"
  />
);

describe("Stepper and RepRange in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it.each([
    [1.125, "1,125"],
    [82.5, "82,5"],
  ])("unmounting untouched keeps %s exactly", (value, shown) => {
    setCurrentLanguage("de");
    const onBlur = jest.fn();
    const r = renderWithTheme(stepper(value, onBlur));
    expect(r.getByTestId("s").props.value).toBe(shown);
    expect(r.getByLabelText("Gewicht verringern")).toBeTruthy();
    r.unmount();
    expect(parseTypedNumber(onBlur.mock.calls[0][0])).toBe(value);
  });

  it("rewrites the open field when the language changes", () => {
    const onBlur = jest.fn();
    const r = renderWithTheme(stepper(1.125, onBlur));
    expect(r.getByTestId("s").props.value).toBe("1.125");
    expect(r.getByLabelText("Increase gewicht")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    r.unmount();
    expect(onBlur).toHaveBeenCalledWith("1,125");
  });

  it("names the rep range in the language on screen", () => {
    const r = renderWithTheme(
      <RepRange min={8} max={10} onMin={jest.fn()} onMax={jest.fn()} />,
    );
    expect(r.getByText("Rep range")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(r.getByText("Wdh.-Bereich")).toBeTruthy();
    expect(r.getByLabelText("Max. Wiederholungen")).toBeTruthy();
  });

  it.each([
    ["en", "de", "1.125", "1,125"],
    ["de", "en", "1,125", "1.125"],
  ] as const)(
    "rewrites an open rep range when %s changes to %s",
    (from, to, before, after) => {
      setCurrentLanguage(from);
      const blur = { onMinBlur: jest.fn(), onMaxBlur: jest.fn() };
      const r = renderWithTheme(
        <RepRange
          min={8}
          max={10}
          onMin={jest.fn()}
          onMax={jest.fn()}
          minAccessibilityLabel="min"
          maxAccessibilityLabel="max"
          {...blur}
        />,
      );
      fireEvent.changeText(r.getByLabelText("min"), before);
      act(() => setCurrentLanguage(to));
      fireEvent.changeText(r.getByLabelText("max"), "12");
      r.unmount();
      expect(blur.onMinBlur).toHaveBeenLastCalledWith(after);
      expect(blur.onMaxBlur).toHaveBeenLastCalledWith("12");
    },
  );
});
