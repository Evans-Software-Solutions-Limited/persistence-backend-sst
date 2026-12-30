import { setCurrentLanguage } from "@persistence/i18n";
import { AccessibilityInfo } from "react-native";
import { usePlanSheets } from "@/state/plan-sheets";
import {
  showLoggedClientWeight,
  showLoggedFood,
  showLoggedWeight,
  showScheduledSession,
} from "@/ui/navigation/showLogged";

const mockRouter = {
  dismissTo: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
};
jest.mock("expo-router", () => ({
  router: {
    dismissTo: (...a: unknown[]) => mockRouter.dismissTo(...a),
    navigate: (...a: unknown[]) => mockRouter.navigate(...a),
    replace: (...a: unknown[]) => mockRouter.replace(...a),
  },
}));

let announced: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  announced = jest
    .spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
    .mockImplementation(() => {});
});
afterEach(() => setCurrentLanguage("en"));
const said = () => announced.mock.calls.at(-1)![0] as string;

it("food: Fuel's Log on that day and meal, in the tab already there", () => {
  showLoggedFood({ mealSlot: "lunch", userMealId: "um-l" }, "2027-01-04");
  expect(usePlanSheets.getState()).toMatchObject({
    fuelSection: "log",
    fuelDate: "2027-01-04",
    fuelMeal: { mealSlot: "lunch", userMealId: "um-l" },
  });
  expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(app)/(tabs)/fuel");
  expect(said()).toBe("Added. You're on Fuel.");
});

it("weight: weight history", () => {
  showLoggedWeight();
  expect(mockRouter.navigate).toHaveBeenCalledWith("/(app)/weight-history");
  expect(said()).toBe("Weight added. You're on your weight history.");
});

it("a client's weight: their page in place of the form", () => {
  const back = jest.fn();
  showLoggedClientWeight({ id: "c1", name: "Sam" }, false, back);
  expect(mockRouter.replace).toHaveBeenCalledWith({
    pathname: "/(app)/clients/[id]",
    params: { id: "c1", name: "Sam" },
  });
  expect(back).not.toHaveBeenCalled();
  expect(said()).toBe("Weight added. You're on Sam's page.");
});

it("a client's weight, used on their page: back to it", () => {
  const back = jest.fn();
  showLoggedClientWeight({ id: "c1" }, true, back);
  expect(back).toHaveBeenCalledTimes(1);
  expect(mockRouter.replace).not.toHaveBeenCalled();
  expect(said()).toBe("Weight added. You're on Client's page.");
});

it("a session: the calendar on its day, saying what was saved once", () => {
  const startsAt = new Date(2027, 0, 4, 9).toISOString();
  showScheduledSession(startsAt, "Saved on this phone.");
  expect(mockRouter.dismissTo).toHaveBeenCalledWith({
    pathname: "/(app)/(tabs)",
    params: { view: "calendar", day: "2027-01-04" },
  });
  expect(said()).toBe("Saved on this phone. You're on your calendar.");
});

it("speaks German", () => {
  setCurrentLanguage("de");
  showLoggedWeight();
  expect(said()).toBe(
    "Gewicht hinzugefügt. Du bist jetzt in deinem Gewichtsverlauf.",
  );
});
