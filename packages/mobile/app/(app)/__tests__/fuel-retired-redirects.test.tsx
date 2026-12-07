import { render } from "@testing-library/react-native";
import { usePlanSheets } from "@/state/plan-sheets";
import PlanTodayRedirect from "../fuel/plan-today";
import ShoppingRedirect from "../fuel/shopping";

const mockRedirect = jest.fn((_props: { href: unknown }) => null);
jest.mock("expo-router", () => ({
  Redirect: (props: { href: unknown }) => mockRedirect(props),
}));

beforeEach(() => {
  mockRedirect.mockClear();
  usePlanSheets.getState().showFuelSection(null);
});

describe("/fuel/plan-today (retired, kept for old links — PER-178)", () => {
  it("opens Fuel on the Plan tab, where saved plans live", () => {
    render(<PlanTodayRedirect />);
    expect(mockRedirect).toHaveBeenLastCalledWith({
      href: "/(app)/(tabs)/fuel",
    });
    expect(usePlanSheets.getState().fuelSection).toBe("plan");
  });
});

describe("/fuel/shopping (retired, kept for old links — PER-178)", () => {
  it("opens the one shopping list across plans (N23)", () => {
    render(<ShoppingRedirect />);
    expect(mockRedirect).toHaveBeenLastCalledWith({
      href: "/(app)/fuel/plans-shopping",
    });
    // It never touches the Fuel section: only the list opens.
    expect(usePlanSheets.getState().fuelSection).toBeNull();
  });
});
