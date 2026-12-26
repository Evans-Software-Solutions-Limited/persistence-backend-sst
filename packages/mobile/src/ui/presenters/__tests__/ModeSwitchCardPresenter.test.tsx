import { fireEvent } from "@testing-library/react-native";

import { StyleSheet } from "react-native";

import { IconUsers } from "@/ui/components/icons";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { ModeSwitchCardPresenter } from "../ModeSwitchCardPresenter";

/**
 * Spec: specs/08-profile-settings/requirements.md STORY-003 (AC 3.3–3.6)
 *       specs/08-profile-settings/design.md § <ModeSwitchCardPresenter>
 */
describe("ModeSwitchCardPresenter", () => {
  it("athlete variant: Coach mode copy + Switch CTA targeting coach", () => {
    const onSwitch = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      <ModeSwitchCardPresenter
        mode="athlete"
        onSwitch={onSwitch}
        testID="card"
      />,
    );
    expect(getByText("Coach mode")).toBeTruthy();
    expect(getByText("Switch to manage your clients")).toBeTruthy();
    expect(getByText("Switch")).toBeTruthy();

    fireEvent.press(getByTestId("card-cta"));
    expect(onSwitch).toHaveBeenCalledWith("coach");
  });

  it("coach variant with a known client count: Coaching N clients", () => {
    const onSwitch = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      <ModeSwitchCardPresenter
        mode="coach"
        clientCount={8}
        onSwitch={onSwitch}
        testID="card"
      />,
    );
    expect(getByText("Coaching 8 clients")).toBeTruthy();
    expect(getByText("Athletes feel like normal users")).toBeTruthy();
    expect(getByText("Athlete")).toBeTruthy();

    fireEvent.press(getByTestId("card-cta"));
    expect(onSwitch).toHaveBeenCalledWith("athlete");
  });

  it("coach variant without a count falls back to count-free copy (AC 3.6)", () => {
    const { getByText } = renderWithTheme(
      <ModeSwitchCardPresenter mode="coach" onSwitch={jest.fn()} />,
    );
    expect(getByText("Coaching your clients")).toBeTruthy();
  });

  it.each([
    // Blue all through: the icon, its square and the button.
    ["athlete", "#22D3EE", "rgba(34,211,238,0.10)", "#22D3EE"],
    // Only the button has a colour.
    ["coach", "#C2C2CE", "#1A1D29", "rgba(167,139,250,0.10)"],
  ] as const)("in %s mode", (mode, icon, square, button) => {
    const { UNSAFE_getByType, getByTestId } = renderWithTheme(
      <ModeSwitchCardPresenter
        mode={mode}
        onSwitch={jest.fn()}
        testID="card"
      />,
    );
    const drawn = UNSAFE_getByType(IconUsers);
    const fills = (n: typeof drawn) =>
      n
        .findAll((c) => typeof c.type === "string")
        .map((c) => StyleSheet.flatten(c.props.style)?.backgroundColor)
        .filter(Boolean);
    expect(drawn.props.color).toBe(icon);
    expect(StyleSheet.flatten(drawn.parent!.props.style)).toMatchObject({
      backgroundColor: square,
    });
    expect(fills(getByTestId("card-cta"))).toEqual([button]);
  });
});
