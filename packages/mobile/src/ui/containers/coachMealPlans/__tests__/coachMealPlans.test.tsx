/**
 * PER-135 (APP-D4) on iPhone: Library → Meals (C2), the plan editor (C3),
 * Send / Change the note (C5, C1b) and the client Nutrition tab (C3.2b).
 * In-memory adapters for the API; the plans hook (PER-133 cache and queue)
 * is mocked so each test controls the library and sees what gets saved.
 */
import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../../__tests__/coachLeftInEnglish";
import { setCurrentLanguage, translator } from "@persistence/i18n";
import { act, fireEvent, waitFor, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import type { CoachPlanAssignment } from "@/domain/models/coachMealPlans";
import type {
  NutritionPlan,
  NutritionPlansCache,
} from "@/domain/models/nutritionPlans";
import {
  addItemToMeal,
  emptyPlanMeal,
  newDraftPlan,
  planItemFromFood,
  planItemFromRecipe,
} from "@/domain/services/nutritionPlans.service";
import { usePlanDraft } from "@/state/plan-draft";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { COACH, setupCoachForms } from "../../__tests__/coachFormsTestKit";
import { FOOD, MEAL, RECIPE } from "../../plans/__tests__/planFixtures";
import { ClientNutritionContainer } from "../ClientNutritionContainer";
import { CoachMealPlansLibraryContainer } from "../CoachMealPlansLibraryContainer";
import {
  CoachPlanEditorContainer,
  SAVE_FAILED,
  servingLabel,
  stepPortion,
} from "../CoachPlanEditorContainer";
import { settle } from "../../../../../__tests__/test-utils";
import { holdCall } from "../../../../../__tests__/holdCall";
import { CoachRecipeShareContainer } from "@/ui/containers/coachMealPlans/CoachRecipeShareContainer";
import { CoachPlanSendContainer } from "@/ui/containers/coachMealPlans/CoachPlanSendContainer";
import { ConfirmSheetPresenter } from "@/ui/presenters/coachMealPlans/CoachPlanSheets";

const mockRouter = {
  push: jest.fn(),
  back: jest.fn(),
  replace: jest.fn(),
  setParams: jest.fn(),
  canGoBack: jest.fn(() => false),
};
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  router: {
    push: (...a: unknown[]) => mockRouter.push(...a),
    back: (...a: unknown[]) => mockRouter.back(...a),
    replace: (...a: unknown[]) => mockRouter.replace(...a),
    setParams: (...a: unknown[]) => mockRouter.setParams(...a),
    canGoBack: () => mockRouter.canGoBack(),
  },
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));

const mockPlans = {
  cache: {
    mine: [],
    fromCoaches: [],
    asOf: null,
    conflictPlanIds: [],
  } as NutritionPlansCache,
  isLoading: false,
  // As createPlanCommand: the plan keeps its local id until the create syncs.
  create: jest.fn(async (p: NutritionPlan) => p),
  save: jest.fn(async (p: NutritionPlan) => p),
  remove: jest.fn(async () => {}),
  duplicate: jest.fn(
    async (p: NutritionPlan): Promise<NutritionPlan | null> => ({
      ...p,
      id: "local-copy",
      source: "duplicate",
      sourcePlanId: p.id,
    }),
  ),
  clearConflict: jest.fn(),
  refresh: jest.fn(async () => true),
};
jest.mock("@/ui/hooks/useNutritionPlans", () => ({
  useNutritionPlans: () => mockPlans,
}));
let mockRecipes: unknown[] | null = [];
jest.mock("@/ui/hooks/useGetRecipes", () => ({
  useGetRecipes: () => ({ data: mockRecipes }),
}));
let mockMeals: unknown[] = [];
jest.mock("@/ui/hooks/useGetMeals", () => ({
  useGetMeals: () => ({ data: mockMeals }),
}));
jest.mock("@/ui/hooks/useGetTrainerClients", () => ({
  useGetTrainerClients: () => ({
    data: [
      { id: "c1", name: "Sam Patel", status: "active" },
      { id: "c2", name: "Old Client", status: "ended" },
      { id: "c3", name: "Ana Lee", status: "active" },
    ],
  }),
}));

function plan(id: string, name: string): NutritionPlan {
  let p = newDraftPlan({
    id,
    ownerId: COACH,
    name,
    now: "2026-10-20T10:00:00.000Z",
    meals: [
      emptyPlanMeal(`${id}-m1`, "Breakfast", "breakfast", 0),
      emptyPlanMeal(`${id}-m2`, "Meal 4", "dinner", 1),
    ],
  });
  p = addItemToMeal(p, `${id}-m1`, planItemFromFood(`${id}-i1`, FOOD, 1));
  p = addItemToMeal(p, `${id}-m1`, planItemFromRecipe(`${id}-i2`, RECIPE, 1));
  return { ...p, revision: 3 };
}

/** A node's style, flattened (insets land in `style`). */
const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

const TRAIN = plan("plan-train", "Lean bulk · Training day");
const REST = plan("plan-rest", "Lean bulk · Rest day");

function assignment(
  over: Partial<CoachPlanAssignment> = {},
): CoachPlanAssignment {
  return {
    id: "asg-train",
    planId: TRAIN.id,
    note: "Use this on lifting days.",
    status: "added",
    seenRevision: 3,
    sentAt: "2026-10-21T09:00:00.000Z",
    addedAt: "2026-10-21T12:00:00.000Z",
    updatedAt: "2026-10-21T12:00:00.000Z",
    plan: TRAIN,
    updatedSinceSeen: false,
    usedDays: 9,
    loggedThisWeek: 12,
    ...over,
  };
}

const TARGET = {
  dailyKcal: 2500,
  proteinG: 180,
  carbsG: 300,
  fatG: 70,
  setByUserId: COACH,
};

beforeEach(() => {
  mockParams = {};
  Object.values(mockRouter).forEach((f) => f.mockReset());
  mockRouter.canGoBack.mockImplementation(() => false);
  mockPlans.cache = {
    mine: [TRAIN, REST],
    fromCoaches: [],
    asOf: null,
    conflictPlanIds: [],
  };
  mockPlans.isLoading = false;
  mockPlans.create.mockClear();
  mockPlans.save.mockClear();
  mockPlans.remove.mockClear();
  mockPlans.duplicate.mockClear();
  mockPlans.clearConflict.mockClear();
  mockPlans.refresh.mockClear();
  mockRecipes = [RECIPE];
  mockMeals = [MEAL];
  usePlanDraft.getState().clear();
});

function seedClient(h: ReturnType<typeof setupCoachForms>) {
  h.api.coachClientMealPlans.c1 = {
    assignments: [
      assignment(),
      assignment({
        id: "asg-rest",
        planId: REST.id,
        plan: REST,
        status: "sent",
        // The server sets seenRevision to the plan's revision on send.
        seenRevision: 3,
        sentAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
        usedDays: 0,
        loggedThisWeek: 7,
        openedAt: null,
      }),
    ],
    target: TARGET,
    asOf: "2026-11-26T10:00:00.000Z",
  };
  h.api.coachCalorieAdherence.c1 = {
    daysOnTarget: 5,
    daysCounted: 7,
    daysNotLogged: 1,
  };
}

describe("Library → Nutrition (C1, iPhone)", () => {
  it("lists plans, recipes and meals as filter pills; New plan opens the editor", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachMealPlansLibraryContainer />);
    expect(view.getByText("Lean bulk · Training day")).toBeTruthy();
    expect(view.getByText("Plans · 2")).toBeTruthy();
    // PER-197: pills, no "Show" control.
    expect(view.queryByLabelText("Show")).toBeNull();
    expect(
      view.getByTestId("coach-meals-tabs-plans").props.accessibilityState,
    ).toEqual({ selected: true });
    fireEvent.press(view.getByText("Recipes · 1"));
    expect(
      view.getByTestId("coach-meals-tabs-recipes").props.accessibilityState,
    ).toEqual({ selected: true });
    expect(view.getByText(RECIPE.name)).toBeTruthy();
    fireEvent.press(view.getByText("Meals · 1"));
    // The list sent no items and no count: no made-up "0 foods".
    expect(view.getByText("Saved meal")).toBeTruthy();
    expect(view.queryByText(/0 foods/)).toBeNull();
    // A saved meal row has no tap.
    fireEvent.press(view.getByTestId(`coach-meals-row-${MEAL.id}`));
    expect(mockRouter.push).not.toHaveBeenCalled();
    fireEvent.press(view.getByText("Plans · 2"));
    fireEvent.press(view.getByTestId("coach-meals-new"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/(app)/coach-meal-plans/edit",
    );
    await settle();
  });

  it("PER-197: each plan shows With N clients or Not sent yet", async () => {
    const h = setupCoachForms();
    mockPlans.cache = {
      ...mockPlans.cache,
      mine: [TRAIN, REST, plan("plan-cut", "Cut · 1,900")],
      clientCounts: { "plan-train": 3, "plan-cut": 1 },
    };
    const view = h.render(<CoachMealPlansLibraryContainer />);
    const pill = (id: string) =>
      view.getByTestId(`coach-meals-row-${id}-clients`);
    expect(within(pill("plan-train")).getByText("With 3 clients")).toBeTruthy();
    expect(within(pill("plan-cut")).getByText("With 1 client")).toBeTruthy();
    expect(within(pill("plan-rest")).getByText("Not sent yet")).toBeTruthy();
    expect(
      view.getByLabelText(/^Lean bulk · Training day, .*With 3 clients$/),
    ).toBeTruthy();
    // Recipes have no client pill.
    fireEvent.press(view.getByText("Recipes · 1"));
    expect(
      view.queryByTestId(`coach-meals-row-${RECIPE.id}-clients`),
    ).toBeNull();
    await settle();
  });

  it("PER-197: Import a recipe from a link opens the recipe import, on Recipes only", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachMealPlansLibraryContainer />);
    expect(view.queryByTestId("coach-meals-import")).toBeNull();
    fireEvent.press(view.getByText("Recipes · 1"));
    fireEvent.press(view.getByText("Import a recipe from a link"));
    expect(mockRouter.push).toHaveBeenCalledWith("/(app)/fuel/recipe-import");
    fireEvent.press(view.getByText("Meals · 1"));
    expect(view.queryByTestId("coach-meals-import")).toBeNull();
    await settle();
  });

  it("15 Dec: a tap opens the plan page, not the editor; a long press still opens the menu (Delete queued)", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachMealPlansLibraryContainer />);
    fireEvent.press(view.getByTestId("coach-meals-row-plan-train"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/(app)/coach-meal-plans/view?id=plan-train",
    );
    expect(mockRouter.push).not.toHaveBeenCalledWith(
      expect.stringContaining("/edit"),
    );
    expect(view.queryByTestId("plan-action-send")).toBeNull();
    fireEvent(view.getByTestId("coach-meals-row-plan-rest"), "longPress");
    fireEvent.press(view.getByTestId("plan-action-delete"));
    expect(view.getByText("Delete Lean bulk · Rest day?")).toBeTruthy();
    fireEvent.press(view.getByTestId("plan-confirm"));
    expect(mockPlans.remove).toHaveBeenCalledWith("plan-rest");

    // VoiceOver reaches the same menu through the row's action.
    fireEvent(
      view.getByTestId("coach-meals-row-plan-train"),
      "accessibilityAction",
      {
        nativeEvent: { actionName: "longpress" },
      },
    );
    fireEvent.press(view.getByTestId("plan-action-send"));
    expect(view.getByText("Choose a client")).toBeTruthy();
    fireEvent.press(view.getByTestId("send-plan-client"));
    expect(view.queryByTestId("plan-pick-c2")).toBeNull();
    fireEvent.press(view.getByTestId("plan-pick-c1"));
    fireEvent.changeText(view.getByTestId("send-plan-note"), "  Lifting  ");
    fireEvent.press(view.getByTestId("send-plan-submit"));
    await waitFor(() =>
      expect(h.api.coachMealPlanCalls[0]).toMatch(
        /^assign:c1:plan-train:Lifting:plan-send-/,
      ),
    );
    expect(await view.findByText("Sent to Sam")).toBeTruthy();
    // The library re-reads the plans so "With N clients" moves.
    expect(mockPlans.refresh).toHaveBeenCalledTimes(1);
  });

  it("Add to my plans puts a copy in the coach's own plans", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachMealPlansLibraryContainer />);
    fireEvent(view.getByTestId("coach-meals-row-plan-train"), "longPress");
    expect(view.getByText("Add to my plans")).toBeTruthy();
    fireEvent.press(view.getByTestId("plan-action-me"));
    await waitFor(() =>
      expect(mockPlans.duplicate).toHaveBeenCalledWith(TRAIN),
    );
    expect(await view.findByText("Added to your plans")).toBeTruthy();
    expect(mockPlans.remove).not.toHaveBeenCalled();
  });

  it("Add to my plans says nothing when no copy was made", async () => {
    mockPlans.duplicate.mockImplementationOnce(async () => null);
    const h = setupCoachForms();
    const view = h.render(<CoachMealPlansLibraryContainer />);
    fireEvent(view.getByTestId("coach-meals-row-plan-rest"), "longPress");
    fireEvent.press(view.getByTestId("plan-action-me"));
    await waitFor(() => expect(mockPlans.duplicate).toHaveBeenCalledWith(REST));
    expect(view.queryByText("Added to your plans")).toBeNull();
  });

  it("row lines: imported and one-portion recipes, one-food meals, loading", async () => {
    const h = setupCoachForms();
    mockRecipes = [
      {
        ...RECIPE,
        id: "r-link",
        name: "Turkey chilli",
        sourceUrl: "https://example.com/chilli",
        servings: 1,
        totalKcal: 652.4,
      },
      { ...RECIPE, id: "r-odd", name: "Odd", servings: 0, totalKcal: null },
    ];
    mockMeals = [
      // A cached detail left the items; no count from the list.
      { ...MEAL, items: [{}] },
      // PER-197: the list's itemCount wins over the (empty) list items.
      { ...MEAL, id: "m-four", name: "Bagel", items: [], itemCount: 4 },
      { ...MEAL, id: "m-none", name: "Empty", items: [], itemCount: 0 },
    ];
    mockPlans.isLoading = true;
    mockPlans.cache = { ...mockPlans.cache, mine: [] };
    const view = h.render(<CoachMealPlansLibraryContainer />);
    expect(view.getByText("Loading…")).toBeTruthy();
    expect(view.getByText("Plans")).toBeTruthy();
    fireEvent.press(view.getByText("Recipes · 2"));
    expect(view.getByText("Imported from a link · 1 portion")).toBeTruthy();
    expect(view.getByText("652")).toBeTruthy();
    expect(view.getByText("Recipe · 0 portions")).toBeTruthy();
    expect(view.getByText("0")).toBeTruthy();
    fireEvent.press(view.getByText("Meals · 3"));
    expect(view.getByText("Saved meal · 1 food")).toBeTruthy();
    expect(view.getByText("Saved meal · 4 foods")).toBeTruthy();
    expect(view.getByText("Saved meal · 0 foods")).toBeTruthy();
    view.unmount();
    mockMeals = null as unknown as unknown[];
    const v2 = h.render(<CoachMealPlansLibraryContainer />);
    fireEvent.press(v2.getByText("Meals"));
    expect(v2.getByText("Loading…")).toBeTruthy();
    await settle();
  });

  it("every sheet closes without acting; the toast dismisses", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachMealPlansLibraryContainer />);
    const close = (testID: string) =>
      act(() => {
        view
          .UNSAFE_getAllByProps({ testID })
          .find((n) => typeof n.props.onClose === "function")!
          .props.onClose();
      });
    const open = (testID: string) =>
      view
        .UNSAFE_getAllByProps({ testID })
        .find((n) => typeof n.props.onClose === "function")!.props.visible;

    fireEvent(view.getByTestId("coach-meals-row-plan-train"), "longPress");
    expect(open("plan-actions-sheet")).toBe(true);
    close("plan-actions-sheet");
    expect(open("plan-actions-sheet")).toBe(false);

    fireEvent(view.getByTestId("coach-meals-row-plan-rest"), "longPress");
    fireEvent.press(view.getByTestId("plan-action-delete"));
    expect(open("plan-confirm-sheet")).toBe(true);
    close("plan-confirm-sheet");
    expect(open("plan-confirm-sheet")).toBe(false);
    expect(mockPlans.remove).not.toHaveBeenCalled();

    fireEvent(view.getByTestId("coach-meals-row-plan-train"), "longPress");
    fireEvent.press(view.getByTestId("plan-action-send"));
    expect(view.getByTestId("send-plan-submit")).toBeTruthy();
    close("send-plan-sheet");
    expect(view.queryByTestId("send-plan-submit")).toBeNull();

    fireEvent.press(view.getByText("Recipes · 1"));
    fireEvent.press(view.getByTestId(`coach-meals-row-${RECIPE.id}`));
    expect(view.getByTestId("plan-pick-c1")).toBeTruthy();
    close("share-recipe-sheet");
    expect(view.queryByTestId("plan-pick-c1")).toBeNull();
    expect(h.api.coachMealPlanCalls).toEqual([]);

    fireEvent.press(view.getByTestId(`coach-meals-row-${RECIPE.id}`));
    fireEvent.press(view.getByTestId("plan-pick-c1"));
    await view.findByTestId("coach-meals-toast");
    fireEvent.press(view.getByTestId("coach-meals-toast-dismiss"));
    expect(view.queryByTestId("coach-meals-toast")).toBeNull();
  });

  it("shares a recipe with a client; again says they have it", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachMealPlansLibraryContainer />);
    fireEvent.press(view.getByText("Recipes · 1"));
    fireEvent.press(view.getByTestId(`coach-meals-row-${RECIPE.id}`));
    fireEvent.press(view.getByTestId("plan-pick-c1"));
    expect(
      await view.findByText(`${RECIPE.name} shared with Sam`),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId(`coach-meals-row-${RECIPE.id}`));
    fireEvent.press(view.getByTestId("plan-pick-c1"));
    expect(
      await view.findByText(`Sam already has ${RECIPE.name}`),
    ).toBeTruthy();
  });

  it("a sheet opened while another recipe is sharing stays open", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachMealPlansLibraryContainer />);
    fireEvent.press(view.getByText("Recipes · 1"));
    fireEvent.press(view.getByTestId(`coach-meals-row-${RECIPE.id}`));
    const held = holdCall(h.api, "shareCoachRecipe");
    fireEvent.press(view.getByTestId("plan-pick-c1"));
    const sheet = () => view.UNSAFE_queryByType(CoachRecipeShareContainer);
    act(() => void sheet()!.props.onClose());
    expect(sheet()).toBeNull();
    fireEvent.press(view.getByTestId(`coach-meals-row-${RECIPE.id}`));
    await held.release();
    expect(held.calls).toHaveLength(1);
    expect(sheet()).not.toBeNull();
    expect(view.getByText(`${RECIPE.name} shared with Sam`)).toBeTruthy();
  });

  it("offline note, conflict notice, empty and loading states", async () => {
    const h = setupCoachForms({ online: false });
    mockPlans.cache = { ...mockPlans.cache, conflictPlanIds: ["plan-train"] };
    const view = h.render(<CoachMealPlansLibraryContainer />);
    expect(view.getByTestId("coach-meals-conflict")).toBeTruthy();
    fireEvent.press(view.getByTestId("coach-meals-conflict-dismiss"));
    expect(mockPlans.clearConflict).toHaveBeenCalledWith("plan-train");
    view.unmount();
    mockPlans.cache = { ...mockPlans.cache, mine: [], conflictPlanIds: [] };
    mockRecipes = null;
    const v2 = h.render(<CoachMealPlansLibraryContainer />);
    expect(v2.getByTestId("coach-meals-empty")).toBeTruthy();
    fireEvent.press(v2.getByText("Recipes"));
    expect(v2.getByText("Loading…")).toBeTruthy();
    await settle();
  });
});

describe("Plan ⋯ menu (15 Dec, iPhone)", () => {
  it("every plan row has a visible ⋯ button with the same actions as the long press", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachMealPlansLibraryContainer />);
    const more = view.getByLabelText("More actions for Lean bulk · Rest day");
    expect(more.props.accessibilityRole).toBe("button");
    expect(view.getByTestId("coach-meals-row-plan-train-more")).toBeTruthy();
    fireEvent.press(more);
    const sheet = view.getByTestId("plan-actions-sheet");
    expect(within(sheet).getByText("Lean bulk · Rest day")).toBeTruthy();
    expect(
      view.getAllByTestId(/^plan-action-/).map((n) => n.props.testID as string),
    ).toEqual([
      "plan-action-send",
      "plan-action-edit",
      "plan-action-me",
      "plan-action-delete",
    ]);
    expect(view.getByText("Assign to a client")).toBeTruthy();
    // The ⋯ never opens the plan itself.
    expect(mockRouter.push).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId("plan-action-edit"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/(app)/coach-meal-plans/edit?id=plan-rest",
    );
    await settle();
  });

  it("recipes and saved meals have no ⋯ button", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachMealPlansLibraryContainer />);
    fireEvent.press(view.getByText("Recipes · 1"));
    expect(view.queryByTestId(`coach-meals-row-${RECIPE.id}-more`)).toBeNull();
    fireEvent.press(view.getByText("Meals · 1"));
    expect(view.queryByTestId(`coach-meals-row-${MEAL.id}-more`)).toBeNull();
    await settle();
  });

  it("Assign is off offline and for a plan still waiting to sync", async () => {
    const h = setupCoachForms({ online: false });
    const view = h.render(<CoachMealPlansLibraryContainer />);
    await view.findByTestId("coach-meals-offline");
    fireEvent.press(view.getByTestId("coach-meals-row-plan-train-more"));
    expect(view.getByText("Needs a connection")).toBeTruthy();
    fireEvent.press(view.getByTestId("plan-action-send"));
    expect(view.queryByText("Choose a client")).toBeNull();

    const h2 = setupCoachForms();
    mockPlans.cache = {
      ...mockPlans.cache,
      mine: [plan("local-new", "Draft plan")],
    };
    const v2 = h2.render(<CoachMealPlansLibraryContainer />);
    fireEvent.press(v2.getByTestId("coach-meals-row-local-new-more"));
    expect(v2.getByText("Waiting to sync")).toBeTruthy();
    expect(
      v2.getByTestId("plan-action-send").props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });
});

describe("#577 review fixes (iPhone)", () => {
  it("choosing another client starts a new send key; the same client keeps it", async () => {
    const h = setupCoachForms();
    h.api.coachMealPlanFailures.assign.push(
      { kind: "api", code: "server", status: 500, message: "x" },
      { kind: "api", code: "server", status: 500, message: "x" },
    );
    const view = h.render(<CoachMealPlansLibraryContainer />);
    fireEvent(view.getByTestId("coach-meals-row-plan-train"), "longPress");
    fireEvent.press(view.getByTestId("plan-action-send"));
    const choose = (id: string) => {
      fireEvent.press(view.getByTestId("send-plan-client"));
      fireEvent.press(view.getByTestId(`plan-pick-${id}`));
    };
    choose("c1");
    fireEvent.press(view.getByTestId("send-plan-submit"));
    expect(await view.findByTestId("send-plan-error")).toBeTruthy();
    choose("c1");
    fireEvent.press(view.getByTestId("send-plan-submit"));
    await waitFor(() => expect(h.api.coachMealPlanCalls).toHaveLength(2));
    choose("c3");
    fireEvent.press(view.getByTestId("send-plan-submit"));
    expect(await view.findByText("Sent to Ana")).toBeTruthy();
    const keys = h.api.coachMealPlanCalls.map((c) => c.split(":").at(-1));
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(h.api.coachMealPlanCalls[2]).toMatch(/^assign:c3:/);
  });

  it("a plan with no meals left says so instead of a silent Save", async () => {
    const h = setupCoachForms();
    const empty = { ...TRAIN, id: "plan-empty", meals: [] };
    mockPlans.cache = { ...mockPlans.cache, mine: [empty] };
    mockParams = { id: "plan-empty" };
    const view = h.render(<CoachPlanEditorContainer />);
    fireEvent.changeText(view.getByTestId("coach-plan-name"), "Empty");
    fireEvent.press(view.getByTestId("coach-plan-save"));
    expect(await view.findByTestId("coach-plan-meals-error")).toBeTruthy();
    expect(view.getByText("A plan has 1 to 20 meals.")).toBeTruthy();
    expect(mockPlans.save).not.toHaveBeenCalled();
  });
});

describe("Edit a plan (C3, iPhone)", () => {
  it("helpers: quarter portions within limits, serving labels", () => {
    expect(stepPortion(1, 1)).toBe(1.25);
    expect(stepPortion(0.25, -1)).toBe(0.25);
    expect(stepPortion(100, 1)).toBe(100);
    const item = TRAIN.meals[0]!.items[0]!;
    expect(servingLabel(item)).toBe("1 bar");
    expect(servingLabel({ ...item, servings: 1.5 })).toBe("1 bar × 1.5");
    expect(servingLabel(TRAIN.meals[0]!.items[1]!)).toBe("1 portion");
    expect(servingLabel({ ...item, food: null, recipe: null })).toBe(
      "1 serving",
    );
  });

  it("edits portions against the client's target and saves through the queue", async () => {
    const h = setupCoachForms();
    seedClient(h);
    mockParams = { id: TRAIN.id, client: "c1", clientName: "Sam Patel" };
    const view = h.render(<CoachPlanEditorContainer />);
    expect(view.getByText("Edit meal plan")).toBeTruthy();
    expect(
      await view.findByText(
        "Sam Patel · Assigned · edits reach Sam automatically",
      ),
    ).toBeTruthy();
    const save = view.getByTestId("coach-plan-save");
    expect(view.getByText("Save changes for Sam")).toBeTruthy();
    fireEvent.press(view.getByTestId(`coach-plan-portion-${TRAIN.id}-i1-more`));
    expect(view.getByText("1 bar × 1.25")).toBeTruthy();
    fireEvent.press(view.getByTestId(`coach-plan-portion-${TRAIN.id}-i1-less`));
    fireEvent.press(view.getByTestId(`coach-plan-portion-${TRAIN.id}-i1-less`));
    expect(view.getByText("×0.75")).toBeTruthy();
    fireEvent.press(save);
    await waitFor(() => expect(mockPlans.save).toHaveBeenCalled());
    const saved = mockPlans.save.mock.calls[0]![0];
    expect(saved.id).toBe(TRAIN.id);
    expect(saved.revision).toBe(3);
    expect(saved.meals[0].items[0].servings).toBe(0.75);
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("left while saving: doesn't leave the page opened next", async () => {
    const h = setupCoachForms();
    seedClient(h);
    mockParams = { id: TRAIN.id, client: "c1", clientName: "Sam Patel" };
    const view = h.render(<CoachPlanEditorContainer />);
    await view.findByText("Edit meal plan");
    fireEvent.press(view.getByTestId(`coach-plan-portion-${TRAIN.id}-i1-more`));
    mockRouter.back.mockClear();
    let land!: (p: NutritionPlan) => void;
    mockPlans.save.mockReturnValueOnce(new Promise((d) => (land = d)));
    fireEvent.press(view.getByTestId("coach-plan-save"));
    await waitFor(() => expect(mockPlans.save).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => land(TRAIN));
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("renames, removes, adds meals and food; refuses bad names", async () => {
    const h = setupCoachForms();
    mockParams = { id: TRAIN.id };
    const view = h.render(<CoachPlanEditorContainer />);
    const name = view.getByTestId("coach-plan-name");
    fireEvent.changeText(name, "   ");
    expect(
      await view.findByText("Give the plan a name of up to 80 characters."),
    ).toBeTruthy();
    fireEvent.changeText(name, "Cut");
    fireEvent.changeText(
      view.getByTestId(`coach-plan-meal-name-${TRAIN.id}-m1`),
      "x".repeat(41),
    );
    expect(
      await view.findByText("Give each meal a name of up to 40 characters."),
    ).toBeTruthy();
    fireEvent.changeText(
      view.getByTestId(`coach-plan-meal-name-${TRAIN.id}-m1`),
      "Brekkie",
    );
    fireEvent.press(view.getByTestId(`coach-plan-remove-${TRAIN.id}-i2`));
    expect(view.queryByText(RECIPE.name)).toBeNull();
    fireEvent.press(view.getByTestId(`coach-plan-add-${TRAIN.id}-m1`));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/(app)/fuel/plan-add?meal=${TRAIN.id}-m1`,
    );
    fireEvent.press(view.getByTestId(`coach-plan-remove-meal-${TRAIN.id}-m1`));
    expect(view.queryByText("Brekkie")).toBeNull();
    fireEvent.press(view.getByTestId("coach-plan-add-meal"));
    expect(view.getByText("Nothing in this meal yet.")).toBeTruthy();
    fireEvent.press(view.getByTestId(`coach-plan-meal-toggle-${TRAIN.id}-m2`));
    fireEvent.press(view.getByTestId("coach-plan-save"));
    await waitFor(() => expect(mockPlans.save).toHaveBeenCalled());
    const saved = mockPlans.save.mock.calls[0]![0];
    expect(saved.name).toBe("Cut");
    expect(saved.meals.map((m: { name: string }) => m.name)).toEqual([
      "Meal 4",
      "Meal 2",
    ]);
  });

  it("keeps the plan fields and the pinned Save above the keyboard", async () => {
    const h = setupCoachForms();
    mockParams = { client: "c1", clientName: "Sam Patel" };
    const view = h.render(<CoachPlanEditorContainer />);
    const avoider = view.getByTestId("coach-plan-keyboard");
    expect(avoider.props.behavior).toBe("padding");
    expect(within(avoider).getByTestId("coach-plan-save")).toBeTruthy();
    // The scroll stops a focused field above Save (72pt footer + the home
    // indicator inset + gap).
    const scroll = avoider.findAll(
      (n) => typeof n.type === "string" && n.props.bottomOffset !== undefined,
    )[0];
    expect(scroll.props.bottomOffset).toBe(72 + 34 + 24);
    expect(within(scroll).getByTestId("coach-plan-name")).toBeTruthy();
    await settle();
  });

  it("15 Dec: sits below the status bar, Save above the home indicator", async () => {
    const h = setupCoachForms();
    mockParams = { id: TRAIN.id };
    const view = h.render(<CoachPlanEditorContainer />);
    expect(flat(view.getByTestId("coach-plan-editor"))).toMatchObject({
      paddingTop: 44,
    });
    expect(flat(view.getByTestId("coach-plan-footer"))).toMatchObject({
      paddingBottom: 34 + 10,
    });
    expect(
      within(view.getByTestId("coach-plan-footer")).getByTestId(
        "coach-plan-save",
      ),
    ).toBeTruthy();
    await settle();
  });

  it("a new plan for a client is created, then their Nutrition tab opens Send", async () => {
    const h = setupCoachForms();
    mockParams = { client: "c1", clientName: "Sam Patel" };
    const view = h.render(<CoachPlanEditorContainer />);
    expect(view.getByText("New meal plan")).toBeTruthy();
    fireEvent.changeText(view.getByTestId("coach-plan-name"), "Cut · 1,900");
    fireEvent.press(view.getByTestId("coach-plan-save"));
    await waitFor(() => expect(mockPlans.create).toHaveBeenCalled());
    const created = mockPlans.create.mock.calls[0]![0];
    expect(created.name).toBe("Cut · 1,900");
    expect(created.id).toMatch(/^local-/);
    // Made for clients: kept out of the coach's own Fuel plans.
    expect(created.source).toBe("coach");
    // Opened without a page behind it (a deep link): replace with the client.
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: "/(app)/clients/[id]",
      params: { id: "c1", tab: "nutrition", send: created.id },
    });
  });

  it("#577: from the client page, Save goes back to that page and sets send on it (no second copy)", async () => {
    // A small stack: the client page, then this editor on top.
    const stack: { route: string; params: Record<string, string> }[] = [
      { route: "/(app)/clients/[id]", params: { id: "c1", tab: "nutrition" } },
      {
        route: "/(app)/coach-meal-plans/edit",
        params: { client: "c1", clientName: "Sam Patel" },
      },
    ];
    mockRouter.canGoBack.mockImplementation(() => stack.length > 1);
    mockRouter.back.mockImplementation(() => void stack.pop());
    mockRouter.setParams.mockImplementation((p: Record<string, string>) => {
      Object.assign(stack.at(-1)!.params, p);
    });
    mockRouter.replace.mockImplementation((href: { pathname: string }) => {
      stack[stack.length - 1] = { route: href.pathname, params: {} };
    });
    const h = setupCoachForms();
    mockParams = { client: "c1", clientName: "Sam Patel" };
    const view = h.render(<CoachPlanEditorContainer />);
    fireEvent.changeText(view.getByTestId("coach-plan-name"), "Cut");
    fireEvent.press(view.getByTestId("coach-plan-save"));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    const created = mockPlans.create.mock.calls[0]![0];
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(stack).toEqual([
      {
        route: "/(app)/clients/[id]",
        params: { id: "c1", tab: "nutrition", send: created.id },
      },
    ]);
  });

  it("a failed save says so; conflict and offline notices; Back clears", async () => {
    const h = setupCoachForms({ online: false });
    mockPlans.save.mockResolvedValueOnce(null as never);
    mockPlans.cache = { ...mockPlans.cache, conflictPlanIds: [TRAIN.id] };
    mockParams = { id: TRAIN.id };
    const view = h.render(<CoachPlanEditorContainer />);
    expect(view.getByTestId("coach-plan-conflict")).toBeTruthy();
    fireEvent.press(view.getByTestId("coach-plan-conflict-dismiss"));
    expect(mockPlans.clearConflict).toHaveBeenCalledWith(TRAIN.id);
    await waitFor(() =>
      expect(view.getByTestId("coach-plan-offline")).toBeTruthy(),
    );
    fireEvent.changeText(view.getByTestId("coach-plan-name"), "Renamed");
    fireEvent.press(view.getByTestId("coach-plan-save"));
    expect(await view.findByText(SAVE_FAILED)).toBeTruthy();
    // A saved plan is edited from its plan page: Back says so.
    fireEvent.press(view.getByLabelText("Back to Plan"));
    expect(mockRouter.back).toHaveBeenCalled();
    expect(usePlanDraft.getState().draft).toBeNull();
  });

  it("an unknown plan goes back", async () => {
    const h = setupCoachForms();
    mockParams = { id: "nope" };
    h.render(<CoachPlanEditorContainer />);
    expect(mockRouter.back).toHaveBeenCalled();
    await settle();
  });
});

describe("Client → Nutrition (C3.2b, iPhone)", () => {
  const open = (h: ReturnType<typeof setupCoachForms>) =>
    h.render(<ClientNutritionContainer clientId="c1" clientName="Sam Patel" />);

  it("shows the target, each plan's status, usage and calorie adherence", async () => {
    const h = setupCoachForms();
    seedClient(h);
    const view = open(h);
    expect(await view.findByText("In Sam’s plans · used 9 days")).toBeTruthy();
    expect(view.getByText("2,500 kcal · 180P 300C 70F")).toBeTruthy();
    expect(
      view.getByText("Set by you · plans are measured against it"),
    ).toBeTruthy();
    // PER-191 (C3.2b): a sent plan says when, and that it isn't opened.
    expect(view.getByText("Sent 2 days ago · not opened")).toBeTruthy();
    expect(view.queryByText("Assigned")).toBeNull();
    // The target sits in its own card after the plans.
    expect(view.getByTestId("client-nutrition-target-card")).toBeTruthy();
    expect(view.getByText("Plan meals logged this week: 19")).toBeTruthy();
    expect(view.getByText("5 of 7 days on target · 1 not logged")).toBeTruthy();
    // PER-127: no days from the server keeps the one-line section.
    expect(view.queryByTestId("client-nutrition-days")).toBeNull();
    fireEvent.press(view.getByTestId("client-plan-asg-train"));
    expect(view.getByText("Against Sam’s target")).toBeTruthy();
    expect(view.getByText("Meals · 2")).toBeTruthy();
    fireEvent.press(view.getByTestId("plan-opened-edit"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/(app)/coach-meal-plans/edit?id=${TRAIN.id}&client=c1&clientName=Sam%20Patel`,
    );
  });

  it("PER-127: the per-day list takes the place of the calories line", async () => {
    const h = setupCoachForms();
    seedClient(h);
    h.api.coachCalorieAdherence.c1 = {
      daysOnTarget: 1,
      daysCounted: 2,
      daysNotLogged: 1,
      perDay: [
        { date: "2026-11-23", kcal: 2530, targetKcal: 2500, result: "on" },
        {
          date: "2026-11-24",
          kcal: null,
          targetKcal: 2500,
          result: "notLogged",
        },
      ],
    };
    const view = open(h);
    expect(await view.findByText("7 days · 1 on target")).toBeTruthy();
    expect(view.getByText("+30")).toBeTruthy();
    expect(view.queryByTestId("client-nutrition-calories")).toBeNull();
    // An older server sends no plan days: no Plan column.
    expect(
      view.queryByTestId("client-nutrition-day-2026-11-23-plan"),
    ).toBeNull();
  });

  it("PER-191: the per-day list has a Plan column from the days each plan was eaten from", async () => {
    const h = setupCoachForms();
    seedClient(h);
    const [train, rest] = h.api.coachClientMealPlans.c1!.assignments;
    train!.daysThisWeek = ["2026-11-23"];
    rest!.daysThisWeek = [];
    h.api.coachCalorieAdherence.c1 = {
      daysOnTarget: 1,
      daysCounted: 2,
      daysNotLogged: 0,
      perDay: [
        { date: "2026-11-23", kcal: 2480, targetKcal: 2500, result: "on" },
        { date: "2026-11-24", kcal: 1650, targetKcal: 2500, result: "under" },
      ],
    };
    const view = open(h);
    expect(
      await view.findByTestId("client-nutrition-day-2026-11-23-plan"),
    ).toBeTruthy();
    expect(
      view.getByTestId("client-nutrition-day-2026-11-23-plan").props.children,
    ).toBe("Lean bulk · Training day");
    expect(
      view.getByTestId("client-nutrition-day-2026-11-24-plan").props.children,
    ).toBe("No plan");
  });

  it("PER-193: Food not shared: the calories say so, the plans still show", async () => {
    const h = setupCoachForms();
    seedClient(h);
    h.api.coachCalorieAdherence.c1 = {
      daysOnTarget: 1,
      daysCounted: 2,
      daysNotLogged: 1,
      perDay: [
        { date: "2026-11-23", kcal: 2530, targetKcal: 2500, result: "on" },
      ],
    };
    const view = h.render(
      <ClientNutritionContainer
        clientId="c1"
        clientName="Sam Patel"
        foodNotShared
      />,
    );
    expect(await view.findByText("In Sam’s plans · used 9 days")).toBeTruthy();
    expect(
      view.getByText(
        "Not shared. Only Sam can change this, from Train › Plan.",
      ),
    ).toBeTruthy();
    expect(view.queryByTestId("client-nutrition-days")).toBeNull();
    expect(view.queryByText("5 of 7 days on target · 1 not logged")).toBeNull();
  });

  it("no plans and no target", async () => {
    const h = setupCoachForms();
    const view = open(h);
    expect(await view.findByTestId("client-nutrition-empty")).toBeTruthy();
    expect(view.getByTestId("client-nutrition-no-target")).toBeTruthy();
    expect(view.queryByTestId("client-nutrition-calories")).toBeNull();
  });

  it("removes a plan after confirming", async () => {
    const h = setupCoachForms();
    seedClient(h);
    const view = open(h);
    fireEvent.press(await view.findByTestId("client-plan-more-asg-train"));
    expect(view.getByText("Changes reach Sam automatically")).toBeTruthy();
    expect(view.getByText("What Sam reads with the plan")).toBeTruthy();
    fireEvent.press(view.getByTestId("plan-action-remove"));
    expect(
      view.getByText(
        "Sam stops seeing it in their plans. Food they have already logged stays in their diary. It stays in your library.",
      ),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId("plan-confirm"));
    await waitFor(() =>
      expect(h.api.coachMealPlanCalls).toContain("remove:c1:asg-train"),
    );
    await waitFor(() =>
      expect(view.queryByTestId("client-plan-asg-train")).toBeNull(),
    );
  });

  it("another plan's Remove opened while one is removing stays open", async () => {
    const h = setupCoachForms();
    seedClient(h);
    const view = open(h);
    fireEvent.press(await view.findByTestId("client-plan-more-asg-train"));
    fireEvent.press(view.getByTestId("plan-action-remove"));
    const held = holdCall(h.api, "removeCoachPlanAssignment");
    fireEvent.press(view.getByTestId("plan-confirm"));
    await settle();
    expect(held.calls).toHaveLength(1);
    const sheet = () => view.UNSAFE_getByType(ConfirmSheetPresenter).props;
    act(() => void sheet().onClose());
    expect(sheet().visible).toBe(false);
    fireEvent.press(view.getByTestId("client-plan-more-asg-rest"));
    fireEvent.press(view.getByTestId("plan-action-remove"));
    await held.release();
    expect(sheet().visible).toBe(true);
  });

  it("a failed remove says so; Edit plan from the menu", async () => {
    const h = setupCoachForms();
    seedClient(h);
    h.api.coachMealPlanFailures.remove.push({
      kind: "api",
      code: "server",
      status: 500,
      message: "x",
    });
    const view = open(h);
    fireEvent.press(await view.findByTestId("client-plan-more-asg-train"));
    fireEvent.press(view.getByTestId("plan-action-remove"));
    fireEvent.press(view.getByTestId("plan-confirm"));
    expect(
      await view.findByText("We couldn’t remove that plan. Try again."),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId("client-plan-more-asg-train"));
    fireEvent.press(view.getByTestId("plan-action-edit"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      expect.stringContaining(`edit?id=${TRAIN.id}&client=c1`),
    );
  });

  it("changes the note: the form checks length, the server's 422 lands on it", async () => {
    const h = setupCoachForms();
    seedClient(h);
    h.api.coachMealPlanFailures.note.push({
      kind: "api",
      code: "unknown",
      status: 422,
      message: "bad",
    });
    const view = open(h);
    fireEvent.press(await view.findByTestId("client-plan-more-asg-train"));
    fireEvent.press(view.getByTestId("plan-action-note"));
    const note = view.getByTestId("send-plan-note");
    expect(note.props.value).toBe("Use this on lifting days.");
    fireEvent.changeText(note, "x".repeat(501));
    expect(
      await view.findByText("Keep the note under 500 characters."),
    ).toBeTruthy();
    fireEvent.changeText(
      view.getByTestId("send-plan-note"),
      "Swap salmon for chicken",
    );
    await waitFor(
      () =>
        expect(
          view.queryByText("Keep the note under 500 characters."),
        ).toBeNull(),
      { timeout: 5000 },
    );
    fireEvent.press(view.getByTestId("send-plan-submit"));
    expect(
      await view.findByText("Keep the note under 500 characters."),
    ).toBeTruthy();
    fireEvent.changeText(view.getByTestId("send-plan-note"), "");
    await waitFor(
      () =>
        expect(
          view.queryByText("Keep the note under 500 characters."),
        ).toBeNull(),
      { timeout: 5000 },
    );
    fireEvent.press(view.getByTestId("send-plan-submit"));
    expect(await view.findByText("Note updated for Sam")).toBeTruthy();
    expect(h.api.coachMealPlanCalls).toContain("note:c1:asg-train:");
  });

  it("+ Add picks a plan and sends it; a send that fails can be retried with the same key", async () => {
    const h = setupCoachForms();
    seedClient(h);
    const cut = plan("plan-cut", "Cut · 1,900");
    mockPlans.cache = { ...mockPlans.cache, mine: [TRAIN, REST, cut] };
    h.api.coachMealPlanFailures.assign.push({
      kind: "api",
      code: "not_found",
      status: 404,
      message: "gone",
    });
    const view = open(h);
    fireEvent.press(await view.findByTestId("client-nutrition-plans-add"));
    expect(view.getAllByText("Already with Sam")).toHaveLength(2);
    fireEvent.press(view.getByTestId("plan-pick-plan-cut"));
    expect(
      view.getByText(/It goes into Sam’s plans with your note/),
    ).toBeTruthy();
    expect(view.getByText(/\/ 2,500$/)).toBeTruthy();
    fireEvent.press(view.getByTestId("send-plan-submit"));
    expect(
      await view.findByText("This plan or client isn’t available any more."),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId("send-plan-submit"));
    expect(await view.findByText("Sent to Sam")).toBeTruthy();
    const keys = h.api.coachMealPlanCalls
      .filter((c) => c.startsWith("assign:"))
      .map((c) => c.split(":").at(-1));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("Send opened again while a plan is sending stays open", async () => {
    const h = setupCoachForms();
    seedClient(h);
    const cut = plan("plan-cut", "Cut · 1,900");
    mockPlans.cache = { ...mockPlans.cache, mine: [TRAIN, REST, cut] };
    const view = open(h);
    fireEvent.press(await view.findByTestId("client-nutrition-plans-add"));
    fireEvent.press(view.getByTestId("plan-pick-plan-cut"));
    const held = holdCall(h.api, "assignCoachMealPlan");
    fireEvent.press(view.getByTestId("send-plan-submit"));
    await settle();
    expect(held.calls).toHaveLength(1);
    const sheet = () => view.UNSAFE_queryByType(CoachPlanSendContainer);
    act(() => void sheet()!.props.onClose());
    expect(sheet()).toBeNull();
    fireEvent.press(view.getByTestId("client-nutrition-plans-add"));
    fireEvent.press(view.getByTestId("plan-pick-plan-cut"));
    await held.release();
    expect(sheet()).not.toBeNull();
    expect(view.getByText("Sent to Sam")).toBeTruthy();
  });

  it("+ Add can build a new plan; ?send= opens Send", async () => {
    const h = setupCoachForms();
    seedClient(h);
    const view = open(h);
    fireEvent.press(await view.findByTestId("client-nutrition-plans-add"));
    fireEvent.press(view.getByTestId("plan-picker-footer"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/(app)/coach-meal-plans/edit?client=c1&clientName=Sam%20Patel",
    );
    view.unmount();
    mockParams = { send: REST.id };
    const v2 = open(h);
    expect(await v2.findByText("Send to Sam")).toBeTruthy();
    // Still pending: the param stays until Send is finished with.
    expect(mockRouter.setParams).not.toHaveBeenCalled();
    fireEvent.press(v2.getByTestId("send-plan-submit"));
    expect(await v2.findByText("Sent to Sam")).toBeTruthy();
    expect(mockRouter.setParams).toHaveBeenCalledWith({ send: "" });
  });

  it("#577: Send for a plan built on the phone waits for its sync, survives a remount, then follows the server id", async () => {
    const h = setupCoachForms();
    seedClient(h);
    const local = { ...plan("local-abc", "Cut · 1,900") };
    mockPlans.cache = { ...mockPlans.cache, mine: [TRAIN, REST, local] };
    mockParams = { send: "local-abc" };
    const first = open(h);
    expect(
      await first.findByTestId("client-nutrition-send-waiting"),
    ).toBeTruthy();
    expect(first.queryByText("Send to Sam")).toBeNull();
    // Still pending: the param stays in the route.
    expect(mockRouter.setParams).not.toHaveBeenCalled();
    // Pull to refresh / the header loader remounts the tab: the note stays.
    first.unmount();
    const view = open(h);
    expect(
      await view.findByTestId("client-nutrition-send-waiting"),
    ).toBeTruthy();
    // A local plan can't be picked from + Add either.
    fireEvent.press(view.getByTestId("client-nutrition-plans-add"));
    expect(view.getByText("Waiting to sync")).toBeTruthy();
    fireEvent.press(view.getByTestId("plan-pick-local-abc"));
    expect(view.queryByText("Send to Sam")).toBeNull();
    // The create syncs: the alias points the local id at the server plan.
    const synced = { ...local, id: "plan-cut" };
    mockPlans.cache = {
      ...mockPlans.cache,
      mine: [TRAIN, REST, synced],
      aliases: { "local-abc": "plan-cut" },
    };
    view.rerender(
      <AdapterProvider adapters={h.adapters}>
        <ClientNutritionContainer clientId="c1" clientName="Sam Patel" />
      </AdapterProvider>,
    );
    expect(await view.findByText("Send to Sam")).toBeTruthy();
    expect(view.queryByTestId("client-nutrition-send-waiting")).toBeNull();
    fireEvent.press(view.getByTestId("send-plan-submit"));
    expect(await view.findByText("Sent to Sam")).toBeTruthy();
    expect(
      h.api.coachMealPlanCalls.some((c) => c.startsWith("assign:c1:plan-cut:")),
    ).toBe(true);
    // Done: the param is cleared, so a remount doesn't reopen Send.
    expect(mockRouter.setParams).toHaveBeenCalledWith({ send: "" });
    mockParams = {};
    view.unmount();
    const after = open(h);
    expect(await after.findByTestId("client-nutrition-plans")).toBeTruthy();
    expect(after.queryByText("Send to Sam")).toBeNull();
  });

  it("#577: dismissing the waiting note cancels the pending Send for good", async () => {
    const h = setupCoachForms();
    seedClient(h);
    mockPlans.cache = {
      ...mockPlans.cache,
      mine: [TRAIN, REST, plan("local-xyz", "Cut")],
    };
    mockParams = { send: "local-xyz" };
    const view = open(h);
    fireEvent.press(
      await view.findByTestId("client-nutrition-send-waiting-dismiss"),
    );
    expect(view.queryByTestId("client-nutrition-send-waiting")).toBeNull();
    expect(mockRouter.setParams).toHaveBeenCalledWith({ send: "" });
    mockParams = {};
    view.unmount();
    const after = open(h);
    expect(await after.findByTestId("client-nutrition-plans")).toBeTruthy();
    expect(after.queryByTestId("client-nutrition-send-waiting")).toBeNull();
  });

  it("#577: changing a note or sharing a recipe keeps a pending Send pending", async () => {
    const h = setupCoachForms();
    seedClient(h);
    mockPlans.cache = {
      ...mockPlans.cache,
      mine: [TRAIN, REST, plan("local-pend", "Cut")],
    };
    mockParams = { send: "local-pend" };
    const view = open(h);
    expect(
      await view.findByTestId("client-nutrition-send-waiting"),
    ).toBeTruthy();
    // Change a note.
    fireEvent.press(view.getByTestId("client-plan-more-asg-train"));
    fireEvent.press(view.getByTestId("plan-action-note"));
    fireEvent.changeText(view.getByTestId("send-plan-note"), "New note");
    fireEvent.press(view.getByTestId("send-plan-submit"));
    expect(await view.findByText("Note updated for Sam")).toBeTruthy();
    expect(view.getByTestId("client-nutrition-send-waiting")).toBeTruthy();
    // Share a recipe.
    fireEvent.press(view.getByTestId("client-nutrition-share"));
    fireEvent.press(view.getByTestId(`plan-pick-${RECIPE.id}`));
    expect(
      await view.findByText(`${RECIPE.name} shared with Sam`),
    ).toBeTruthy();
    expect(view.getByTestId("client-nutrition-send-waiting")).toBeTruthy();
    expect(mockRouter.setParams).not.toHaveBeenCalled();
  });

  it("#577: a Send picked from + Add doesn't clobber a pending ?send=", async () => {
    const h = setupCoachForms();
    seedClient(h);
    const cut = plan("plan-cut", "Cut · 1,900");
    mockPlans.cache = {
      ...mockPlans.cache,
      mine: [TRAIN, REST, cut, plan("local-pend", "Pending")],
    };
    mockParams = { send: "local-pend" };
    const view = open(h);
    expect(
      await view.findByTestId("client-nutrition-send-waiting"),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId("client-nutrition-plans-add"));
    fireEvent.press(view.getByTestId("plan-pick-plan-cut"));
    expect(view.getByTestId("send-plan-submit")).toBeTruthy();
    expect(view.queryByTestId("client-nutrition-send-waiting")).toBeNull();
    // Close the picked Send: the pending one is still there, param kept.
    const sheet = view
      .UNSAFE_getAllByProps({ testID: "send-plan-sheet" })
      .find((n) => typeof n.props.onClose === "function")!;
    act(() => {
      sheet.props.onClose();
    });
    expect(
      await view.findByTestId("client-nutrition-send-waiting"),
    ).toBeTruthy();
    expect(mockRouter.setParams).not.toHaveBeenCalled();
    // Pick and send one: the pending Send still stays.
    fireEvent.press(view.getByTestId("client-nutrition-plans-add"));
    fireEvent.press(view.getByTestId("plan-pick-plan-cut"));
    fireEvent.press(view.getByTestId("send-plan-submit"));
    expect(await view.findByText("Sent to Sam")).toBeTruthy();
    expect(view.getByTestId("client-nutrition-send-waiting")).toBeTruthy();
    expect(mockRouter.setParams).not.toHaveBeenCalled();
  });

  it("#577: closing Send clears the param; a remount doesn't reopen it", async () => {
    const h = setupCoachForms();
    seedClient(h);
    mockParams = { send: REST.id };
    const view = open(h);
    expect(await view.findByText("Send to Sam")).toBeTruthy();
    expect(mockRouter.setParams).not.toHaveBeenCalled();
    const sheet = view
      .UNSAFE_getAllByProps({ testID: "send-plan-sheet" })
      .find((n) => typeof n.props.onClose === "function")!;
    act(() => {
      sheet.props.onClose();
    });
    await waitFor(() =>
      expect(mockRouter.setParams).toHaveBeenCalledWith({ send: "" }),
    );
    mockParams = {};
    view.unmount();
    const after = open(h);
    expect(await after.findByTestId("client-nutrition-plans")).toBeTruthy();
    expect(after.queryByText("Send to Sam")).toBeNull();
  });

  it("shares a recipe with the client", async () => {
    const h = setupCoachForms();
    seedClient(h);
    h.api.coachMealPlanFailures.share.push({
      kind: "api",
      code: "not_found",
      status: 404,
      message: "gone",
    });
    const view = open(h);
    fireEvent.press(await view.findByTestId("client-nutrition-share"));
    fireEvent.press(view.getByTestId(`plan-pick-${RECIPE.id}`));
    expect(
      await view.findByText("This recipe or client isn’t available any more."),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId(`plan-pick-${RECIPE.id}`));
    expect(
      await view.findByText(`${RECIPE.name} shared with Sam`),
    ).toBeTruthy();
  });

  it("offline: the last read with its time, and changes turned off", async () => {
    const h = setupCoachForms();
    seedClient(h);
    const view = open(h);
    expect(await view.findByText("In Sam’s plans · used 9 days")).toBeTruthy();
    await act(async () => {
      h.netInfo.setConnected(false);
    });
    expect(
      await view.findByText(/^Offline · showing Sam as of \d\d:\d\d$/),
    ).toBeTruthy();
    expect(view.queryByTestId("client-nutrition-plans-add")).toBeNull();
    fireEvent.press(view.getByTestId("client-plan-more-asg-train"));
    expect(
      view.getByTestId("plan-action-remove").props.accessibilityState.disabled,
    ).toBe(true);
  });

  it("a load error, online and offline", async () => {
    const h = setupCoachForms();
    h.api.coachMealPlanFailures.read.push({
      kind: "api",
      code: "server",
      status: 500,
      message: "x",
    });
    const view = open(h);
    expect(
      await view.findByText(
        "We couldn’t load Sam’s meal plans. Tap to try again.",
      ),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId("client-nutrition-error-dismiss"));
    expect(await view.findByTestId("client-nutrition-empty")).toBeTruthy();
    view.unmount();
    const off = setupCoachForms({ online: false });
    off.api.coachMealPlanFailures.read.push({
      kind: "api",
      code: "network",
      message: "x",
    });
    const v2 = open(off);
    expect(
      await v2.findByText(
        "You’re offline. Sam’s meal plans load when you’re back online.",
      ),
    ).toBeTruthy();
  });
});

describe("The coach's meal plans in German (PER-246)", () => {
  afterEach(backToEnglish);
  /** Names the coach typed, and the coach forms' own "+ Add". */
  const typed = /Lean bulk|Meal 4|Chicken, rice|^\+ Add$/;
  const left = (v: Parameters<typeof leftAfterGerman>[0]) =>
    leftAfterGerman(v).filter((text) => !typed.test(text));

  it("a client's Nutrition tab, its menus and a failed remove", async () => {
    const h = setupCoachForms();
    seedClient(h);
    const v = h.render(
      <ClientNutritionContainer clientId="c1" clientName="Sam Patel" />,
    );
    await v.findByText("Lean bulk · Training day");
    await settle();
    expect(left(v)).toEqual([]);
    expect(v.getByText("Ernährungspläne · 2")).toBeTruthy();
    expect(
      v.getByText("In den Plänen für Sam · an 9 Tagen genutzt"),
    ).toBeTruthy();
    expect(v.getByText("2.500 kcal · 180E 300K 70F")).toBeTruthy();
    backToEnglish();
    fireEvent.press(v.getByTestId("client-plan-more-asg-train"));
    expect(left(v)).toEqual([]);
    expect(v.getByText("Für Sam entfernen")).toBeTruthy();
    fireEvent.press(v.getByText("Für Sam entfernen"));
    expect(v.getByText("Lean bulk · Training day entfernen?")).toBeTruthy();
    backToEnglish();
    h.api.coachMealPlanFailures.remove.push({
      kind: "api",
      code: "server",
      status: 500,
      message: "x",
    });
    await act(async () => {
      fireEvent.press(v.getByTestId("plan-confirm"));
    });
    expect(v.getByText(/^We couldn’t remove that plan/)).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(v.getByText(/^Wir konnten diesen Plan nicht/)).toBeTruthy();
  });

  it("the plan editor and its failed save", async () => {
    mockParams = { id: TRAIN.id };
    const h = setupCoachForms();
    mockPlans.save.mockResolvedValueOnce(null as never);
    const v = h.render(<CoachPlanEditorContainer />);
    await settle();
    fireEvent.changeText(v.getByTestId("coach-plan-name"), "Renamed");
    await act(async () => {
      fireEvent.press(v.getByTestId("coach-plan-save"));
    });
    expect(v.getByText(SAVE_FAILED)).toBeTruthy();
    // The totals strip is the nutrition screens' own (their text PR).
    const strip = /^(\S+ kcal planned|Protein|Carbs|Fat|Target|Planned)$/;
    expect(left(v).filter((text) => !strip.test(text))).toEqual([]);
    expect(v.getByText(/^Der Plan konnte nicht gespeichert/)).toBeTruthy();
    expect(v.getByLabelText("Breakfast zuklappen")).toBeTruthy();
  });

  it("sending a plan and sharing a recipe, and why each failed", async () => {
    const h = setupCoachForms();
    const client = { id: "c1", name: "Sam Patel" };
    const done: string[] = [];
    const send = h.render(
      <CoachPlanSendContainer
        mode="send"
        onClose={jest.fn()}
        plan={TRAIN}
        client={client}
        target={TARGET}
        onDone={(text) => done.push(text(translator("de")))}
      />,
    );
    const assign = jest.spyOn(h.api, "assignCoachMealPlan");
    for (const [error, german] of [
      [{ kind: "api", code: "x", status: 404 }, /^Diesen Plan oder Kunden/],
      [{ kind: "api", code: "x", status: 500 }, /^Das konnte nicht gesendet/],
      [{ kind: "api", code: "network" }, /^Du bist offline\. Versuche es/],
    ] as const) {
      assign.mockResolvedValueOnce({ ok: false, error } as never);
      await act(async () => {
        fireEvent.press(send.getByTestId("send-plan-submit"));
      });
      expect(left(send)).toEqual([]);
      expect(send.getByText(german)).toBeTruthy();
      backToEnglish();
    }
    await act(async () => {
      fireEvent.press(send.getByTestId("send-plan-submit"));
    });
    await waitFor(() => expect(done).toEqual(["An Sam gesendet"]));
    send.unmount();

    const share = h.render(
      <CoachRecipeShareContainer
        onClose={jest.fn()}
        recipe={null}
        recipes={[RECIPE] as never}
        client={client}
        onDone={jest.fn()}
      />,
    );
    jest
      .spyOn(h.api, "shareCoachRecipe")
      .mockResolvedValueOnce({ ok: false, error: { status: 404 } } as never);
    await act(async () => {
      fireEvent.press(share.getByTestId(`plan-pick-${RECIPE.id}`));
    });
    expect(left(share)).toEqual([]);
    expect(share.getByText(/^Dieses Rezept oder diesen Kunden/)).toBeTruthy();
    share.unmount();
    backToEnglish();

    // From a recipe: pick the client. A recipe they have already isn't sent.
    const onDone = jest.fn();
    const pick = h.render(
      <CoachRecipeShareContainer
        onClose={jest.fn()}
        recipe={RECIPE as never}
        client={null}
        clients={[{ ...client, status: "active" }] as never}
        onDone={onDone}
      />,
    );
    expect(left(pick)).toEqual([]);
    expect(pick.getByText(`${RECIPE.name} freigeben`)).toBeTruthy();
    for (const said of [
      `${RECIPE.name} für Sam freigegeben`,
      `${RECIPE.name} ist für Sam schon freigegeben`,
    ]) {
      await act(async () => {
        fireEvent.press(pick.getByTestId("plan-pick-c1"));
      });
      expect(onDone).toHaveBeenLastCalledWith(said);
    }
  });

  it("sharing with nothing to pick, and offline", async () => {
    const h = setupCoachForms();
    const sheet = (props: object) =>
      h.render(
        <CoachRecipeShareContainer
          onClose={jest.fn()}
          onDone={jest.fn()}
          recipe={null}
          client={null}
          {...props}
        />,
      );
    const noClients = sheet({});
    expect(left(noClients)).toEqual([]);
    expect(noClients.getByText("Rezept freigeben")).toBeTruthy();
    expect(noClients.getByText("Noch keine aktiven Kunden.")).toBeTruthy();
    noClients.unmount();
    backToEnglish();
    const noRecipes = sheet({
      client: { id: "c1", name: "Sam Patel" },
      recipes: [],
    });
    expect(left(noRecipes)).toEqual([]);
    expect(noRecipes.getByText("Noch keine Rezepte.")).toBeTruthy();
    await act(async () => h.netInfo.setConnected(false));
    expect(
      noRecipes.getByText(
        "Du bist offline. Zum Freigeben brauchst du eine Verbindung.",
      ),
    ).toBeTruthy();
  });
});
