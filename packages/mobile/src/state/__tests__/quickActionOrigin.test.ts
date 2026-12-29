import { useFuelSheets } from "@/state/fuel-sheets";
import { useHomeSheets } from "@/state/home-sheets";
import { usePlanSheets } from "@/state/plan-sheets";

/** PER-266: what remembers that a log started from quick actions. */

beforeEach(() => useFuelSheets.getState().close());
const s = () => useFuelSheets.getState();

it("carries the origin from sheet to sheet until close", () => {
  s().openQuickAdd("lunch", null, true);
  s().openScan("lunch");
  s().openQuickLog("lunch");
  s().openSnap({ kind: "cameraDenied" }, "lunch");
  expect(s().fromQuickActions).toBe(true);
  s().close();
  expect(s().fromQuickActions).toBe(false);
});

it("is off for a flow opened anywhere else", () => {
  s().openQuickAdd("lunch");
  expect(s().fromQuickActions).toBe(false);
  s().close();
  s().openScan("lunch");
  expect(s().fromQuickActions).toBe(false);
});

it("takes it from the camera that opens after Quick add has closed", () => {
  s().openSnap({ kind: "cameraDenied" }, "lunch", null, true);
  expect(s().fromQuickActions).toBe(true);
});

it("keeps quick actions as a weigh-in origin", () => {
  useHomeSheets.getState().openWeighIn("weight", "quickActions");
  expect(useHomeSheets.getState().measurementOrigin).toBe("quickActions");
});

it("drops the meal with the Fuel request", () => {
  const plan = () => usePlanSheets.getState();
  plan().showFuelSection("log", "2027-01-04", { mealSlot: "lunch" });
  expect(plan().fuelMeal).toEqual({ mealSlot: "lunch" });
  plan().showFuelSection(null);
  expect(plan().fuelMeal).toBeNull();
});
