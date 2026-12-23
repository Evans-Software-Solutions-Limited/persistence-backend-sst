import { setCurrentLanguage } from "@persistence/i18n";
import { shoppingAisleLabel } from "@/domain/models/shoppingList";
import { PLAN_ITEMS_PER_MEAL_MAX } from "@/domain/models/nutritionPlans";
import {
  emptyPlanMeal,
  newDraftPlan,
  planItemAmount,
  planItemCustom,
  planItemFromFood,
  planMealFullText,
  planMealsFromDay,
  shownItemName,
} from "@/domain/services/nutritionPlans.service";
import { displayDefaultName } from "@/domain/services/userMeals.service";

const food = {
  id: "f1",
  name: "Egg",
  brand: null,
  barcode: null,
  kcal: 70,
  proteinG: 6,
  carbsG: 0,
  fatG: 5,
  servingSize: 2.5,
  servingUnit: "g",
  servingQuantity: null,
  source: "user" as const,
  createdBy: null,
};

const plan = (name: string, items: number) => {
  const meal = emptyPlanMeal("m1", name, "breakfast", 0);
  meal.items = Array.from({ length: items }, (_, i) =>
    planItemCustom(`i${i}`, "x", {
      kcal: 1,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
    }),
  );
  return newDraftPlan({
    id: "p1",
    ownerId: "u",
    name: "Training",
    meals: [meal],
    now: "2026-11-20T00:00:00.000Z",
  });
};

describe("meal plan text in German", () => {
  beforeEach(() => setCurrentLanguage("de"));
  afterEach(() => setCurrentLanguage("en"));

  it("says a plan meal is full, or has room for one or two more", () => {
    const max = PLAN_ITEMS_PER_MEAL_MAX;
    expect(planMealFullText(plan("Breakfast", max), "m1", 1)).toBe(
      "Frühstück ist voll. Wähle eine andere Mahlzeit.",
    );
    expect(planMealFullText(plan("Meal 5", max - 1), "m1", 2)).toBe(
      "In Meal 5 passt noch 1 Eintrag.",
    );
    expect(planMealFullText(plan("Meal 5", max - 2), "m1", 3)).toBe(
      "In Meal 5 passen noch 2 Einträge.",
    );
  });

  it("writes an item's portion with a comma and a plural", () => {
    const egg = planItemFromFood("a", food, 1);
    expect(planItemAmount(egg)).toBe("2,5 g");
    expect(planItemAmount({ ...egg, servings: 1.5 })).toBe("2,5 g × 1,5");
    const one = planItemCustom("b", "Wrap", {
      kcal: 1,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
    });
    expect(planItemAmount(one)).toBe("1 Portion");
    expect(planItemAmount({ ...one, servings: 2 })).toBe("2 Portionen");
  });

  it("translates only the app's own names, on an exact match", () => {
    expect(displayDefaultName("Lunch")).toBe("Mittagessen");
    expect(displayDefaultName("Lunch at work")).toBe("Lunch at work");
    expect(shownItemName("Quick log")).toBe("Schnelleintrag");
    expect(shownItemName("Logged food")).toBe("Erfasstes Essen");
    expect(shownItemName("Apple")).toBe("Apple");
    expect(shoppingAisleLabel("Meat & fish")).toBe("Fleisch & Fisch");
    expect(shoppingAisleLabel("Frozen")).toBe("Frozen");
  });

  it("stores default meal and item names in English", () => {
    const [meal] = planMealsFromDay(
      {
        date: "2026-11-20",
        targets: null,
        consumed: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, waterCups: 0 },
        remainingKcal: 0,
        entriesBySlot: {
          breakfast: [
            {
              id: "e1",
              userId: "u",
              foodId: null,
              recipeId: null,
              mealId: null,
              mealSlot: "breakfast",
              servings: 1,
              kcal: 100,
              proteinG: 0,
              carbsG: 0,
              fatG: 0,
              loggedAt: "2026-11-20T08:00:00.000Z",
              loggedByUserId: null,
              aiEstimated: false,
              aiConfidence: null,
              customName: null,
              userMealId: null,
            },
          ],
          lunch: [],
          snack: [],
          dinner: [],
        },
      },
      [],
      () => "id",
    );
    expect(meal.name).toBe("Breakfast");
    expect(meal.items[0].name).toBe("Logged food");
  });
});
