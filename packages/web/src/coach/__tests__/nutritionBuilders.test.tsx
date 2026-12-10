import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { CoachRecipe, CoachSavedMeal, FoodResult } from "../api/types";
import { MealPlansLibraryContainer } from "../nutrition/MealPlansLibraryContainer";
import { PlanEditorContainer } from "../nutrition/PlanEditorContainer";
import { amountResolver, parseAmount, rankFoods } from "../lib/foodPicking";
import {
  ingredientFromDetail,
  ingredientFromFood,
  mealItemFromDetail,
  mealItemFromFood,
  mealItemFromRecipe,
  newRecipeResolver,
  perPortion,
  pickedTotals,
  toRecipeInput,
  toSavedMealInput,
} from "../lib/libraryNutritionForm";
import { emptyPlanValues, logSlotForName, toPlanInput } from "../lib/mealPlans";
import { apiError, fakeApi, renderCoach, setOnline } from "./helpers";
import { FOODS, RECIPES, SAVED_MEALS } from "./mealPlanFixtures";

// Whole-screen flows: slow under a full parallel run, as in the other files.
vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => setOnline(true));
afterEach(() => {
  cleanup();
  setOnline(true);
  vi.useRealTimers();
});

const food = (over: Partial<FoodResult>): FoodResult => ({
  id: "f",
  name: "Food",
  brand: null,
  kcal: 100,
  proteinG: 10,
  carbsG: 10,
  fatG: 2,
  servingSize: 100,
  servingUnit: "g",
  ...over,
});

const NEW_RECIPE: CoachRecipe = {
  id: "rec-new",
  name: "Salmon traybake",
  photoUrl: null,
  servings: 2,
  source: "manual",
  sourceUrl: null,
  totalKcal: 412,
  totalProteinG: 44,
  totalCarbsG: 0,
  totalFatG: 26,
};

const NEW_MEAL: CoachSavedMeal = {
  id: "meal-new",
  name: "Fish supper",
  photoUrl: null,
  totalKcal: 818,
  totalProteinG: 62,
  totalCarbsG: 60,
  totalFatG: 25,
};

const openEditor = (route: string, api = fakeApi()) =>
  renderCoach(<PlanEditorContainer />, {
    route,
    path: route.includes("/new")
      ? "/coach/library/meal-plans/new"
      : "/coach/library/meal-plans/:planId/edit",
    api,
  });

const openLibrary = (api = fakeApi()) =>
  renderCoach(<MealPlansLibraryContainer />, {
    route: "/coach/library/meal-plans",
    path: "/coach/library/meal-plans",
    api,
  });

async function search(dlg: HTMLElement, label: RegExp, text: string) {
  fireEvent.change(within(dlg).getByLabelText(label), {
    target: { value: text },
  });
  await vi.advanceTimersByTimeAsync(350);
}

describe("food picking helpers", () => {
  it("ranks the whole name, then its start, then a word, then anywhere; keeps every result once", () => {
    const list = [
      food({ id: "a", name: "Scrambled eggs on toast" }),
      food({ id: "b", name: "Eggplant" }),
      food({ id: "c", name: "Egg" }),
      food({ id: "d", name: "Veggie burger" }),
      food({ id: "e", name: "Fried egg" }),
      food({ id: "c", name: "Egg" }),
      food({ id: "f", name: "Bread" }),
    ];
    expect(rankFoods(list, " EGG ").map((f) => f.id)).toEqual([
      "c",
      "b",
      "e",
      "a",
      "d",
      "f",
    ]);
    // No query: the API's order.
    expect(rankFoods(list.slice(0, 2), "").map((f) => f.id)).toEqual([
      "b",
      "a",
    ]);
  });

  it("reads amounts with a comma or a point and refuses the rest", async () => {
    expect(parseAmount("1,5")).toBe(1.5);
    expect(parseAmount(" ")).toBeNull();
    expect(parseAmount("two")).toBeNull();
    const check = (amount: string) =>
      amountResolver({ amount }, undefined, {
        fields: {},
        shouldUseNativeValidation: false,
      });
    expect((await check("1.5")).errors).toEqual({});
    expect((await check("0")).errors.amount?.message).toBe(
      "Enter an amount more than 0 and up to 100.",
    );
    expect((await check("101")).errors.amount).toBeTruthy();
  });

  it("files a plan meal under the slot its name says, else keeps its own", () => {
    expect(logSlotForName("Breakfast — oats", "dinner")).toBe("breakfast");
    expect(logSlotForName("Post-workout shake", "breakfast")).toBe("snack");
    expect(logSlotForName("Lunch box", "snack")).toBe("lunch");
    expect(logSlotForName("Supper", "lunch")).toBe("dinner");
    expect(logSlotForName("Meal 3", "dinner")).toBe("dinner");
    const v = emptyPlanValues();
    v.name = "Cut";
    v.meals = [
      { ...v.meals[0]!, name: "Meal 1", logSlot: "lunch" },
      {
        ...v.meals[0]!,
        key: "m2",
        name: "Breakfast — oats",
        logSlot: "dinner",
      },
    ];
    expect(toPlanInput(v).meals.map((m) => m.logSlot)).toEqual([
      "lunch",
      "breakfast",
    ]);
  });

  it("an edited recipe or meal sends its exact stored amounts back until the coach changes them", () => {
    const third = 1 / 3;
    const ing = ingredientFromDetail({
      id: "i1",
      foodId: null,
      customName: "Rice",
      quantity: third,
      unit: "cup",
      sortOrder: 0,
      food: null,
    });
    // Shown rounded, sent exact, so an unchanged list stays unchanged.
    expect(ing.amount).toBe("0.33");
    const values = {
      name: "Imported",
      portions: "2",
      instructions: "",
      ingredients: [ing],
    };
    expect(toRecipeInput(values).ingredients[0]!.quantity).toBe(third);
    // Typing a new amount sends what was typed, even "0.33".
    expect(
      toRecipeInput({ ...values, ingredients: [{ ...ing, amount: "0.5" }] })
        .ingredients[0]!.quantity,
    ).toBe(0.5);
    expect(
      toRecipeInput({ ...values, ingredients: [{ ...ing, amount: "0.330" }] })
        .ingredients[0]!.quantity,
    ).toBe(0.33);

    const item = mealItemFromDetail({
      id: "m1",
      foodId: "food-salmon",
      recipeId: null,
      servings: third,
      sortOrder: 0,
      food: FOODS[0]!,
      recipe: null,
    })!;
    expect(item.amount).toBe("0.33");
    expect(
      toSavedMealInput({ name: "Lunch", items: [item] }).items[0]!.servings,
    ).toBe(third);
  });

  it("recipe and meal sums follow the typed amounts; the API bodies", async () => {
    const salmon = FOODS[0]!;
    const ing = { ...ingredientFromFood(salmon), amount: "250" };
    const values = {
      name: " Traybake ",
      portions: "2",
      instructions: "  Bake.  ",
      ingredients: [ing, { ...ingredientFromFood(salmon), amount: "x" }],
    };
    expect(pickedTotals(values.ingredients).kcal).toBe(515);
    expect(perPortion(values).kcal).toBe(257.5);
    expect(perPortion({ ...values, portions: "" }).kcal).toBe(515);
    expect(toRecipeInput({ ...values, ingredients: [ing] })).toEqual({
      name: "Traybake",
      servings: 2,
      instructions: "Bake.",
      ingredients: [
        { foodId: "food-salmon", quantity: 250, unit: "g", sortOrder: 0 },
      ],
    });
    expect(
      toRecipeInput({ ...values, instructions: " ", ingredients: [] }),
    ).toEqual({ name: "Traybake", servings: 2, ingredients: [] });
    const meal = {
      name: "Fish supper ",
      items: [
        { ...mealItemFromFood(salmon), amount: "2" },
        mealItemFromRecipe(RECIPES[0]!),
      ],
    };
    // 2 × 206 + one portion of a 2,448 kcal recipe for 4.
    expect(pickedTotals(meal.items).kcal).toBe(1024);
    expect(toSavedMealInput(meal)).toEqual({
      name: "Fish supper",
      items: [
        { foodId: "food-salmon", servings: 2, sortOrder: 0 },
        { recipeId: "rec-bowl", servings: 1, sortOrder: 1 },
      ],
    });
    const r = await newRecipeResolver(
      { name: " ", portions: "0", instructions: "", ingredients: [] },
      undefined,
      { fields: {}, shouldUseNativeValidation: false },
    );
    expect(r.errors.name?.message).toBe("Give the recipe a name.");
    expect(r.errors.portions?.message).toBe(
      "Portions must be more than 0 and up to 100.",
    );
    expect(r.errors.ingredients?.message).toBe("Add 1 to 50 foods.");
  });
});

describe("Add to a meal: search and an amount before adding (C4 + N31)", () => {
  it("ranks results, sets an amount with live macros, refuses a bad one, then adds it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = fakeApi({
      searchFoods: vi
        .fn()
        .mockResolvedValue([
          food({ id: "f-scr", name: "Scrambled eggs" }),
          ...FOODS,
          food({ id: "f-egg", name: "Egg", kcal: 143 }),
        ]),
    });
    openEditor("/coach/library/meal-plans/plan-train/edit", api);
    fireEvent.click(
      await screen.findByRole("button", { name: "Add to Breakfast" }),
    );
    const dlg = screen.getByRole("dialog", { name: "Add to Breakfast" });
    await search(dlg, /Search foods/, "egg");
    await within(dlg).findByText("Egg");
    const names = within(dlg)
      .getAllByRole("checkbox")
      .map((c) => c.querySelector(".n")!.textContent);
    expect(names.slice(0, 2)).toEqual(["Egg", "Scrambled eggs"]);

    fireEvent.click(
      within(dlg).getByRole("button", {
        name: "Choose an amount of Salmon fillet",
      }),
    );
    expect(within(dlg).getByText("1 serving = 100 g")).toBeTruthy();
    expect(within(dlg).getByText("206 kcal · 22P 0C 13F")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("radio", { name: "1.5 servings" }));
    expect(within(dlg).getByText("150 g")).toBeTruthy();
    expect(within(dlg).getByText("309 kcal · 33P 0C 20F")).toBeTruthy();
    expect(
      within(dlg)
        .getByRole("radio", { name: "1.5 servings" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    const amount = within(dlg).getByLabelText("Servings");
    fireEvent.change(amount, { target: { value: "0" } });
    expect(
      await within(dlg).findByText(
        "Enter an amount more than 0 and up to 100.",
      ),
    ).toBeTruthy();
    fireEvent.click(
      within(dlg).getByRole("button", { name: "Add to Breakfast" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Add to Breakfast" }),
    ).toBeTruthy();
    // Back keeps the list; a typed amount with a comma is fine.
    fireEvent.click(within(dlg).getByRole("button", { name: "Back" }));
    fireEvent.click(
      within(
        screen.getByRole("dialog", { name: "Add to Breakfast" }),
      ).getByRole("button", { name: "Choose an amount of Salmon fillet" }),
    );
    fireEvent.change(screen.getByLabelText("Servings"), {
      target: { value: "1,5" },
    });
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Add to Breakfast",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Salmon fillet")).toBeTruthy();
    expect(screen.getByText("100 g × 1.5")).toBeTruthy();
  });

  it("keeps a ticked food when the search changes, and says when search fails", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const searchFoods = vi
      .fn()
      .mockImplementation(async (q: string) =>
        q === "salmon"
          ? [FOODS[0]]
          : q === "cod"
            ? [FOODS[1]]
            : Promise.reject(apiError(500, null)),
      );
    openEditor(
      "/coach/library/meal-plans/plan-train/edit",
      fakeApi({ searchFoods }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Add to Breakfast" }),
    );
    const dlg = screen.getByRole("dialog");
    await search(dlg, /Search foods/, "salmon");
    fireEvent.click(
      await within(dlg).findByRole("checkbox", { name: /Salmon fillet/ }),
    );
    await search(dlg, /Search foods/, "cod");
    fireEvent.click(
      await within(dlg).findByRole("checkbox", { name: /Cod loin/ }),
    );
    await search(dlg, /Search foods/, "zzz");
    expect(
      await within(dlg).findByText("We couldn’t search foods. Try again."),
    ).toBeTruthy();
    fireEvent.click(
      within(dlg).getByRole("button", { name: "Add 2 items to Breakfast" }),
    );
    expect(screen.getByText("Salmon fillet")).toBeTruthy();
    expect(screen.getByText("Cod loin")).toBeTruthy();
  });

  it("adds a saved meal and a recipe at an amount", async () => {
    openEditor("/coach/library/meal-plans/new");
    fireEvent.click(
      await screen.findByRole("button", { name: "Add to Meal 1" }),
    );
    const dlg = screen.getByRole("dialog");
    fireEvent.click(within(dlg).getByRole("radio", { name: "Saved meals" }));
    fireEvent.click(
      await within(dlg).findByRole("button", {
        name: "Choose an amount of Greek yoghurt and granola",
      }),
    );
    expect(within(dlg).getByText("1 serving")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("radio", { name: "2 servings" }));
    expect(within(dlg).getByText("428 kcal · 36P 48C 10F")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Add to Meal 1" }));
    expect(await screen.findByText("Greek yoghurt and granola")).toBeTruthy();
    expect(screen.getByText("1 serving × 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add to Meal 1" }));
    const again = screen.getByRole("dialog");
    fireEvent.click(within(again).getByRole("radio", { name: "Your recipes" }));
    fireEvent.click(
      await within(again).findByRole("button", {
        name: "Choose an amount of Turkey chilli with rice",
      }),
    );
    expect(within(again).getByText("1 portion")).toBeTruthy();
    fireEvent.click(within(again).getByRole("radio", { name: "0.5 servings" }));
    fireEvent.click(
      within(again).getByRole("button", { name: "Add to Meal 1" }),
    );
    expect(await screen.findByText("1 portion × 0.5")).toBeTruthy();
  });
});

describe("Make a recipe or a saved meal from Add to a meal", () => {
  it("creates a recipe from food search, then it's ticked to add", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const createRecipe = vi
      .fn()
      .mockRejectedValueOnce(
        apiError(422, {
          type: "validation",
          validation: [{ path: "/name", message: "Expected string" }],
        }),
      )
      .mockRejectedValueOnce(
        apiError(409, {
          error: "nutrition_source_changed",
          items: ["food:food-salmon"],
        }),
      )
      .mockResolvedValueOnce(NEW_RECIPE);
    const api = fakeApi({
      // After the create, the refetch has it.
      recipes: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValue([NEW_RECIPE]),
      createRecipe,
    });
    openEditor("/coach/library/meal-plans/new", api);
    fireEvent.click(
      await screen.findByRole("button", { name: "Add to Meal 1" }),
    );
    let dlg = screen.getByRole("dialog");
    fireEvent.click(within(dlg).getByRole("radio", { name: "Your recipes" }));
    expect(await within(dlg).findByText("No recipes yet.")).toBeTruthy();
    fireEvent.click(
      within(dlg).getByRole("button", { name: /Create a recipe/ }),
    );

    dlg = screen.getByRole("dialog", { name: "New recipe" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Create recipe" }));
    expect(
      await within(dlg).findByText("Give the recipe a name."),
    ).toBeTruthy();
    expect(within(dlg).getByText("Add 1 to 50 foods.")).toBeTruthy();
    expect(createRecipe).not.toHaveBeenCalled();

    fireEvent.change(within(dlg).getByLabelText("Recipe name"), {
      target: { value: "Salmon traybake" },
    });
    fireEvent.change(within(dlg).getByLabelText("Portions it makes"), {
      target: { value: "2" },
    });
    await search(dlg, /Search foods to add/, "fish");
    fireEvent.click(
      await within(dlg).findByRole("button", { name: "Add Salmon fillet" }),
    );
    const grams = within(dlg).getByLabelText("Amount of Salmon fillet");
    expect((grams as HTMLInputElement).value).toBe("100");
    fireEvent.change(grams, { target: { value: "200" } });
    expect(within(dlg).getByText("206 kcal · 22P 0C 13F")).toBeTruthy();
    expect(within(dlg).getByText("412 kcal · 44P 0C 26F")).toBeTruthy();

    // 422 on the name lands on the name field.
    fireEvent.click(within(dlg).getByRole("button", { name: "Create recipe" }));
    expect(
      await within(dlg).findByText("Give the recipe a name."),
    ).toBeTruthy();
    expect(createRecipe.mock.calls[0]![0]).toEqual({
      name: "Salmon traybake",
      servings: 2,
      ingredients: [
        { foodId: "food-salmon", quantity: 200, unit: "g", sortOrder: 0 },
      ],
    });
    // 409: a food was withdrawn; said on the list.
    fireEvent.click(within(dlg).getByRole("button", { name: "Create recipe" }));
    expect(
      await within(dlg).findByText(
        "One of these foods is no longer available. Remove it and try again.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Create recipe" }));

    const back = await screen.findByRole("dialog", { name: "Add to Meal 1" });
    expect(
      within(back)
        .getByRole("radio", { name: "Your recipes" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      within(back)
        .getByRole("checkbox", { name: /Salmon traybake/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.click(
      within(back).getByRole("button", { name: "Add 1 item to Meal 1" }),
    );
    expect(await screen.findByText("Salmon traybake")).toBeTruthy();
  });

  it("creates a saved meal from a food and a recipe, then adds it to the plan", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const createSavedMeal = vi
      .fn()
      .mockRejectedValueOnce(
        apiError(400, { error: "unresolvable_items", items: ["food:x"] }),
      )
      .mockResolvedValueOnce(NEW_MEAL);
    const api = fakeApi({
      savedMeals: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValue([NEW_MEAL]),
      createSavedMeal,
    });
    openEditor("/coach/library/meal-plans/new", api);
    fireEvent.click(
      await screen.findByRole("button", { name: "Add to Meal 1" }),
    );
    let dlg = screen.getByRole("dialog");
    fireEvent.click(within(dlg).getByRole("radio", { name: "Saved meals" }));
    expect(await within(dlg).findByText("No saved meals yet.")).toBeTruthy();
    fireEvent.click(
      within(dlg).getByRole("button", { name: /Create a saved meal/ }),
    );
    dlg = screen.getByRole("dialog", { name: "New saved meal" });
    fireEvent.change(within(dlg).getByLabelText("Meal name"), {
      target: { value: "Fish supper" },
    });
    await search(dlg, /Search foods to add/, "fish");
    fireEvent.click(
      await within(dlg).findByRole("button", { name: "Add Salmon fillet" }),
    );
    fireEvent.change(within(dlg).getByLabelText("Servings of Salmon fillet"), {
      target: { value: "-1" },
    });
    fireEvent.click(within(dlg).getByRole("radio", { name: "Your recipes" }));
    fireEvent.click(
      await within(dlg).findByRole("button", {
        name: "Add Chicken, rice and greens bowl",
      }),
    );
    fireEvent.click(within(dlg).getByRole("button", { name: "Create meal" }));
    expect(
      await within(dlg).findByText("Enter more than 0 and up to 100."),
    ).toBeTruthy();
    expect(createSavedMeal).not.toHaveBeenCalled();
    fireEvent.change(within(dlg).getByLabelText("Servings of Salmon fillet"), {
      target: { value: "2" },
    });
    expect(within(dlg).getByText("1,024 kcal · 84P 60C 38F")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Create meal" }));
    expect(
      await within(dlg).findByText(
        "One of these foods is no longer available. Remove it and try again.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Create meal" }));
    const back = await screen.findByRole("dialog", { name: "Add to Meal 1" });
    expect(createSavedMeal.mock.calls[1]![0]).toEqual({
      name: "Fish supper",
      items: [
        { foodId: "food-salmon", servings: 2, sortOrder: 0 },
        { recipeId: "rec-bowl", servings: 1, sortOrder: 1 },
      ],
    });
    fireEvent.click(
      within(back).getByRole("button", { name: "Add 1 item to Meal 1" }),
    );
    expect(await screen.findByText("Fish supper")).toBeTruthy();
    expect(screen.getAllByText("818").length).toBeGreaterThan(0);
  });

  it("Cancel goes back to Add to a meal; offline can't create", async () => {
    openEditor("/coach/library/meal-plans/new");
    fireEvent.click(
      await screen.findByRole("button", { name: "Add to Meal 1" }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("radio", {
        name: "Your recipes",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Create a recipe/ }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "New recipe" })).getByRole(
        "button",
        { name: "Cancel" },
      ),
    );
    expect(screen.getByRole("dialog", { name: "Add to Meal 1" })).toBeTruthy();
    setOnline(false);
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: /Create a recipe/,
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true),
    );
  });
});

describe("Plan meal names reach the client's phone", () => {
  it("a meal named for breakfast saves with the breakfast slot wherever it sits", async () => {
    const api = fakeApi({
      createPlan: vi.fn().mockResolvedValue({ id: "plan-new" }),
    });
    openEditor("/coach/library/meal-plans/new", api);
    fireEvent.change(await screen.findByLabelText("Plan name"), {
      target: { value: "Cut" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add a meal" }));
    fireEvent.click(screen.getByRole("button", { name: "Add a meal" }));
    fireEvent.change(screen.getByLabelText("Meal name"), {
      target: { value: "Breakfast — oats" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Collapse Breakfast — oats" }),
    );
    expect(screen.getByText("Breakfast — oats")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save plan" }));
    await waitFor(() => expect(api.createPlan).toHaveBeenCalled());
    const meals = api.createPlan.mock.calls[0]![0].meals;
    expect(
      meals.map((m: { name: string; logSlot: string }) => [m.name, m.logSlot]),
    ).toEqual([
      ["Meal 1", "breakfast"],
      ["Meal 2", "lunch"],
      ["Breakfast — oats", "breakfast"],
    ]);
  });
});

describe("Library → Recipes and Meals: make and edit", () => {
  it("makes a recipe from the empty Recipes tab", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = fakeApi({
      // After the create, the refetch has it.
      recipes: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValue([NEW_RECIPE]),
      createRecipe: vi.fn().mockResolvedValue(NEW_RECIPE),
    });
    openLibrary(api);
    fireEvent.click(await screen.findByRole("radio", { name: /Recipes/ }));
    expect(await screen.findByText("No recipes yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create a recipe" }));
    const dlg = screen.getByRole("dialog", { name: "New recipe" });
    fireEvent.change(within(dlg).getByLabelText("Recipe name"), {
      target: { value: "Salmon traybake" },
    });
    await search(dlg, /Search foods to add/, "fish");
    fireEvent.click(
      await within(dlg).findByRole("button", {
        name: "Add Cod loin · Fishmonger",
      }),
    );
    fireEvent.change(within(dlg).getByLabelText("Method (optional)"), {
      target: { value: "Roast 20 min." },
    });
    fireEvent.click(within(dlg).getByRole("button", { name: "Create recipe" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "New recipe" })).toBeNull(),
    );
    expect(api.createRecipe.mock.calls[0]![0]).toEqual({
      name: "Salmon traybake",
      servings: 1,
      instructions: "Roast 20 min.",
      ingredients: [
        { foodId: "food-cod", quantity: 100, unit: "g", sortOrder: 0 },
      ],
    });
    expect(
      await screen.findByText("Salmon traybake added to your recipes"),
    ).toBeTruthy();
    expect(
      screen.getByRole("complementary", { name: "Salmon traybake" }),
    ).toBeTruthy();
  });

  it("edits a recipe in full: name, portions, method and ingredients", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const updateRecipe = vi
      .fn()
      .mockRejectedValueOnce(apiError(404, { error: "recipe_not_found" }))
      .mockRejectedValueOnce(
        apiError(422, {
          type: "validation",
          validation: [{ path: "/servings", message: "Expected number" }],
        }),
      )
      .mockRejectedValueOnce(
        apiError(409, {
          error: "nutrition_source_changed",
          items: ["food:food-salmon"],
        }),
      )
      .mockResolvedValueOnce({
        ...RECIPES[0]!,
        name: "Rice bowl",
        servings: 5,
      });
    const api = fakeApi({
      updateRecipe,
      recipe: vi.fn().mockResolvedValue({
        ...RECIPES[0]!,
        instructions: "Cook rice.",
        ingredients: [
          {
            id: "i1",
            foodId: "food-salmon",
            customName: null,
            quantity: 150,
            unit: "g",
            sortOrder: 0,
            food: FOODS[0],
          },
          {
            id: "i2",
            foodId: null,
            customName: "Pinch of salt",
            quantity: 1,
            unit: "",
            sortOrder: 1,
            food: null,
          },
        ],
      }),
    });
    openLibrary(api);
    fireEvent.click(await screen.findByRole("radio", { name: /Recipes/ }));
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Edit Chicken, rice and greens bowl",
      }),
    );
    const dlg = screen.getByRole("dialog", { name: "Edit recipe" });
    // The stored ingredients, editable, with the live total.
    const salmon = (await within(dlg).findByLabelText(
      "Amount of Salmon fillet",
    )) as HTMLInputElement;
    expect(salmon.value).toBe("150");
    expect(
      (
        within(dlg).getByLabelText(
          "Amount of Pinch of salt",
        ) as HTMLInputElement
      ).value,
    ).toBe("1");
    expect(within(dlg).getByText("309 kcal · 33P 0C 20F")).toBeTruthy();
    expect(within(dlg).queryByText(/stay as they are/)).toBeNull();
    expect(
      (within(dlg).getByLabelText("Method (optional)") as HTMLTextAreaElement)
        .value,
    ).toBe("Cook rice.");

    fireEvent.change(within(dlg).getByLabelText("Recipe name"), {
      target: { value: "Rice bowl" },
    });
    fireEvent.change(within(dlg).getByLabelText("Portions it makes"), {
      target: { value: "5" },
    });
    fireEvent.change(salmon, { target: { value: "200" } });
    await search(dlg, /Search foods to add/, "fish");
    fireEvent.click(
      await within(dlg).findByRole("button", {
        name: "Add Cod loin · Fishmonger",
      }),
    );
    fireEvent.click(within(dlg).getByRole("button", { name: "Save recipe" }));
    expect(
      await within(dlg).findByText(
        "This recipe isn’t in your library any more.",
      ),
    ).toBeTruthy();
    const body = {
      name: "Rice bowl",
      servings: 5,
      instructions: "Cook rice.",
      ingredients: [
        { foodId: "food-salmon", quantity: 200, unit: "g", sortOrder: 0 },
        { customName: "Pinch of salt", quantity: 1, unit: "", sortOrder: 1 },
        { foodId: "food-cod", quantity: 100, unit: "g", sortOrder: 2 },
      ],
    };
    expect(updateRecipe).toHaveBeenLastCalledWith("rec-bowl", body);
    // 422 on servings lands on portions.
    fireEvent.click(within(dlg).getByRole("button", { name: "Save recipe" }));
    expect(
      await within(dlg).findByText(
        "Portions must be more than 0 and up to 100.",
      ),
    ).toBeTruthy();
    // 409: a food was withdrawn; said on the list.
    fireEvent.click(within(dlg).getByRole("button", { name: "Save recipe" }));
    expect(
      await within(dlg).findByText(
        "One of these foods is no longer available. Remove it and try again.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Save recipe" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Edit recipe" })).toBeNull(),
    );
    expect(updateRecipe).toHaveBeenLastCalledWith("rec-bowl", body);
    expect(await screen.findByText("Recipe saved")).toBeTruthy();
  });

  it("editing a recipe keeps the same rules as creating it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const updateRecipe = vi.fn().mockResolvedValue(RECIPES[0]);
    const api = fakeApi({
      updateRecipe,
      recipe: vi.fn().mockResolvedValue({
        ...RECIPES[0]!,
        instructions: "Cook rice.",
        ingredients: [
          {
            id: "i1",
            foodId: "food-salmon",
            customName: null,
            quantity: 150,
            unit: "g",
            sortOrder: 0,
            food: FOODS[0],
          },
        ],
      }),
    });
    openLibrary(api);
    fireEvent.click(await screen.findByRole("radio", { name: /Recipes/ }));
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Edit Chicken, rice and greens bowl",
      }),
    );
    const dlg = screen.getByRole("dialog", { name: "Edit recipe" });
    fireEvent.click(
      await within(dlg).findByRole("button", { name: "Remove Salmon fillet" }),
    );
    fireEvent.change(within(dlg).getByLabelText("Method (optional)"), {
      target: { value: "" },
    });
    fireEvent.click(within(dlg).getByRole("button", { name: "Save recipe" }));
    expect(await within(dlg).findByText("Add 1 to 50 foods.")).toBeTruthy();
    expect(updateRecipe).not.toHaveBeenCalled();
    await search(dlg, /Search foods to add/, "fish");
    fireEvent.click(
      await within(dlg).findByRole("button", {
        name: "Add Cod loin · Fishmonger",
      }),
    );
    fireEvent.click(within(dlg).getByRole("button", { name: "Save recipe" }));
    await waitFor(() => expect(updateRecipe).toHaveBeenCalled());
    // A cleared method is sent as "" so the API clears it.
    expect(updateRecipe.mock.calls[0]![1]).toEqual({
      name: "Chicken, rice and greens bowl",
      servings: 4,
      instructions: "",
      ingredients: [
        { foodId: "food-cod", quantity: 100, unit: "g", sortOrder: 0 },
      ],
    });
  });

  it("edits a saved meal's foods, and makes one from the header", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = fakeApi({
      savedMeal: vi.fn().mockResolvedValue({
        ...SAVED_MEALS[0]!,
        items: [
          {
            id: "i1",
            foodId: "food-salmon",
            recipeId: null,
            servings: 1,
            sortOrder: 0,
            food: FOODS[0],
          },
          {
            id: "i2",
            foodId: null,
            recipeId: "rec-bowl",
            servings: 1,
            sortOrder: 1,
            recipe: {
              id: "rec-bowl",
              name: "Chicken, rice and greens bowl",
              servings: 4,
              totalKcal: 2448,
              totalProteinG: 160,
              totalCarbsG: 240,
              totalFatG: 48,
            },
          },
          {
            id: "i3",
            foodId: "gone",
            recipeId: null,
            servings: 1,
            sortOrder: 2,
            food: null,
          },
          {
            // Its food was deleted (SET NULL): nothing left to keep.
            id: "i4",
            foodId: null,
            recipeId: null,
            servings: 1,
            sortOrder: 3,
          },
        ],
      }),
      updateSavedMeal: vi
        .fn()
        .mockRejectedValueOnce(apiError(0, null, true))
        .mockRejectedValueOnce(
          apiError(400, { error: "unresolvable_items", items: ["food:gone"] }),
        )
        .mockResolvedValueOnce({ ...SAVED_MEALS[0]!, name: "Yoghurt pot" }),
      createSavedMeal: vi.fn().mockResolvedValue(NEW_MEAL),
    });
    openLibrary(api);
    fireEvent.click(await screen.findByRole("radio", { name: /Meals/ }));
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Edit Greek yoghurt and granola",
      }),
    );
    let dlg = screen.getByRole("dialog", { name: "Edit saved meal" });
    expect(
      await within(dlg).findByLabelText("Servings of Salmon fillet"),
    ).toBeTruthy();
    expect(
      within(dlg).getByLabelText("Servings of Chicken, rice and greens bowl"),
    ).toBeTruthy();
    expect(
      within(dlg).getByLabelText("Servings of Food no longer available"),
    ).toBeTruthy();
    expect(within(dlg).queryByText(/stay as they are/)).toBeNull();
    fireEvent.change(within(dlg).getByLabelText("Meal name"), {
      target: { value: " " },
    });
    fireEvent.click(within(dlg).getByRole("button", { name: "Save meal" }));
    expect(await within(dlg).findByText("Give the meal a name.")).toBeTruthy();
    fireEvent.change(within(dlg).getByLabelText("Meal name"), {
      target: { value: "Yoghurt pot" },
    });
    fireEvent.click(within(dlg).getByRole("button", { name: "Save meal" }));
    expect(
      await within(dlg).findByText(
        "You’re offline. Your meal is still here; save when you’re back online.",
      ),
    ).toBeTruthy();
    // The API can't use the vanished food; the list says so.
    fireEvent.click(within(dlg).getByRole("button", { name: "Save meal" }));
    expect(
      await within(dlg).findByText(
        "One of these foods is no longer available. Remove it and try again.",
      ),
    ).toBeTruthy();
    fireEvent.click(
      within(dlg).getByRole("button", {
        name: "Remove Food no longer available",
      }),
    );
    fireEvent.change(within(dlg).getByLabelText("Servings of Salmon fillet"), {
      target: { value: "2" },
    });
    expect(within(dlg).getByText("1,024 kcal · 84P 60C 38F")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Save meal" }));
    expect(await screen.findByText("Meal saved")).toBeTruthy();
    expect(api.updateSavedMeal).toHaveBeenLastCalledWith("meal-yog", {
      name: "Yoghurt pot",
      items: [
        { foodId: "food-salmon", servings: 2, sortOrder: 0 },
        { recipeId: "rec-bowl", servings: 1, sortOrder: 1 },
      ],
    });

    fireEvent.click(screen.getByRole("button", { name: "New saved meal" }));
    dlg = screen.getByRole("dialog", { name: "New saved meal" });
    fireEvent.change(within(dlg).getByLabelText("Meal name"), {
      target: { value: "Fish supper" },
    });
    await search(dlg, /Search foods to add/, "fish");
    fireEvent.click(
      await within(dlg).findByRole("button", { name: "Add Salmon fillet" }),
    );
    fireEvent.click(
      within(dlg).getByRole("button", { name: "Remove Salmon fillet" }),
    );
    fireEvent.click(within(dlg).getByRole("button", { name: "Create meal" }));
    expect(await within(dlg).findByText("Add 1 to 50 foods.")).toBeTruthy();
    await search(dlg, /Search foods to add/, "salmon");
    fireEvent.click(
      await within(dlg).findByRole("button", { name: "Add Salmon fillet" }),
    );
    fireEvent.click(within(dlg).getByRole("button", { name: "Create meal" }));
    expect(
      await screen.findByText("Fish supper added to your meals"),
    ).toBeTruthy();
  });
});

describe("the builders' search states", () => {
  it("say when food search fails or finds nothing, and when there are no recipes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const searchFoods = vi
      .fn()
      .mockImplementation(async (q: string) =>
        q === "none" ? [] : Promise.reject(apiError(500, null)),
      );
    openLibrary(
      fakeApi({
        searchFoods,
        recipes: vi.fn().mockRejectedValue(apiError(500, null)),
      }),
    );
    fireEvent.click(await screen.findByRole("radio", { name: /Meals/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: "New saved meal" }),
    );
    const dlg = screen.getByRole("dialog", { name: "New saved meal" });
    expect(
      within(dlg).getByText("Type at least 2 letters to search foods."),
    ).toBeTruthy();
    await search(dlg, /Search foods to add/, "none");
    expect(await within(dlg).findByText("No foods match.")).toBeTruthy();
    await search(dlg, /Search foods to add/, "broken");
    expect(
      await within(dlg).findByText("We couldn’t search foods. Try again."),
    ).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("radio", { name: "Your recipes" }));
    // The recipes couldn't load: nothing to pick, and the search text says so.
    expect(await within(dlg).findByText("No recipes match.")).toBeTruthy();
    fireEvent.change(within(dlg).getByLabelText("Search your recipes"), {
      target: { value: "" },
    });
    expect(within(dlg).getByText("No recipes yet.")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a recipe's ingredient can be removed before saving", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    openLibrary();
    fireEvent.click(await screen.findByRole("radio", { name: /Recipes/ }));
    fireEvent.click(await screen.findByRole("button", { name: "New recipe" }));
    const dlg = screen.getByRole("dialog", { name: "New recipe" });
    await search(dlg, /Search foods to add/, "fish");
    fireEvent.click(
      await within(dlg).findByRole("button", { name: "Add Salmon fillet" }),
    );
    expect(within(dlg).getByLabelText("Amount of Salmon fillet")).toBeTruthy();
    fireEvent.click(
      within(dlg).getByRole("button", { name: "Remove Salmon fillet" }),
    );
    expect(within(dlg).queryByLabelText("Amount of Salmon fillet")).toBeNull();
    expect(within(dlg).getByText("Search for a food to add it.")).toBeTruthy();
  });
});
