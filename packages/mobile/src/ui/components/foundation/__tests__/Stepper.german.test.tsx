import { act } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { parseTypedNumber } from "@/shared/utils/typed-number";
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

describe("Stepper in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it.each([
    [1.125, "1,125"],
    [82.5, "82,5"],
  ])("unmounting untouched keeps %s exactly", (value, shown) => {
    setCurrentLanguage("de");
    const onBlur = jest.fn();
    const r = renderWithTheme(stepper(value, onBlur));
    expect(r.getByTestId("s").props.value).toBe(shown);
    r.unmount();
    expect(parseTypedNumber(onBlur.mock.calls[0][0])).toBe(value);
  });

  it("rewrites the open field when the language changes", () => {
    const onBlur = jest.fn();
    const r = renderWithTheme(stepper(1.125, onBlur));
    expect(r.getByTestId("s").props.value).toBe("1.125");
    act(() => setCurrentLanguage("de"));
    r.unmount();
    expect(onBlur).toHaveBeenCalledWith("1,125");
  });
});
