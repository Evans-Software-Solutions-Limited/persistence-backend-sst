import { setCurrentLanguage } from "@persistence/i18n";
import {
  ACTIVITY_LEVELS,
  MEAL_SLOTS,
  MACRO_PRESETS,
  entryShownLabel,
  entryDisplayLabel,
  foodOwnServing,
  goalLabel,
} from "@/domain/services/nutrition.service";

const lookups = {
  food: () => undefined,
  recipe: () => undefined,
  meal: () => undefined,
};

afterEach(() => setCurrentLanguage("en"));

describe("nutrition.service words in German (PER-246)", () => {
  it("reads labels in the language on screen, even ones already held", () => {
    const goal = goalLabel(-1);
    const level = ACTIVITY_LEVELS[0]!;
    expect([goal.name, level.label]).toEqual(["Aggressive cut", "Sedentary"]);

    setCurrentLanguage("de");

    expect([goal.name, goal.sub]).toEqual(["Harte Diät", "~1 kg/Wo. abnehmen"]);
    expect([level.id, level.label]).toEqual(["sedentary", "Sitzend"]);
    expect(MACRO_PRESETS.map((p) => p.label)).toContain("Wenig KH");
    expect(MEAL_SLOTS.map((s) => s.label)).toEqual([
      "Frühstück",
      "Mittagessen",
      "Snack",
      "Abendessen",
    ]);
  });

  it("writes a serving with a comma and the food's own unit", () => {
    const food = { servingSize: 100, servingUnit: "g", servingQuantity: 37.5 };
    expect(foodOwnServing(food).label).toBe("1 serving (37.5 g)");
    setCurrentLanguage("de");
    expect(foodOwnServing(food).label).toBe("1 Portion (37,5 g)");
    expect(foodOwnServing({ ...food, servingQuantity: null }).label).toBe(
      "pro 100 g",
    );
  });

  it("shows a nameless entry in German but keeps the saved name English", () => {
    setCurrentLanguage("de");
    const entry = {
      foodId: null,
      recipeId: null,
      mealId: null,
      customName: null,
      refName: null,
    };
    expect(entryShownLabel(entry, lookups)).toBe("Schnelleintrag");
    expect(entryDisplayLabel(entry, lookups)).toBe("Quick entry");
    expect(entryDisplayLabel({ ...entry, foodId: "f" }, lookups)).toBe(
      "Logged food",
    );
  });
});
