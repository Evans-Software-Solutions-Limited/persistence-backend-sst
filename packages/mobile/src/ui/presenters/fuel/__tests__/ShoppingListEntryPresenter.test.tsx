import { fireEvent, within } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  ShoppingListEntryPresenter,
  shoppingEntryBadge,
  shoppingEntrySub,
} from "../ShoppingListEntryPresenter";

describe("shoppingEntrySub", () => {
  it("explains how to fill an empty list", () => {
    expect(shoppingEntrySub({ plans: 0, items: 0, done: 0 })).toBe(
      "Empty. Add a plan from the Plan tab to see what to buy, by aisle.",
    );
  });

  it("counts plans and ticks", () => {
    expect(shoppingEntrySub({ plans: 1, items: 0, done: 0 })).toBe(
      "1 plan · nothing to buy yet",
    );
    expect(shoppingEntrySub({ plans: 2, items: 9, done: 3 })).toBe(
      "2 plans · 3 of 9 items ticked",
    );
    expect(shoppingEntrySub({ plans: 2, items: 9, done: 9 })).toBe(
      "2 plans · all 9 items ticked",
    );
  });
});

describe("shoppingEntryBadge", () => {
  it("shows the items left to buy, and nothing when none are left", () => {
    expect(shoppingEntryBadge({ plans: 2, items: 9, done: 3 })).toBe("6");
    expect(shoppingEntryBadge({ plans: 2, items: 9, done: 9 })).toBeNull();
    expect(shoppingEntryBadge({ plans: 0, items: 0, done: 0 })).toBeNull();
  });
});

describe("ShoppingListEntryPresenter", () => {
  it("is a button named for the list and what's on it", () => {
    const onPress = jest.fn();
    const { getByLabelText, getByTestId } = renderWithTheme(
      <ShoppingListEntryPresenter
        entry={{ plans: 1, items: 4, done: 1 }}
        onPress={onPress}
      />,
    );
    const btn = getByLabelText("Shopping list. 1 plan · 1 of 4 items ticked");
    expect(btn.props.accessibilityRole).toBe("button");
    expect(
      within(getByTestId("shopping-entry-count")).getByText("3"),
    ).toBeTruthy();
    fireEvent.press(getByTestId("shopping-entry"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
