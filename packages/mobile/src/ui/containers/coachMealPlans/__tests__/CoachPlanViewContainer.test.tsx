/**
 * Brad, 15 Dec 2026: a library plan opens read-only, with Edit, Assign to a
 * client and the ⋯ menu, inside the safe area. In-memory adapters for the
 * API; the plans hook (PER-133 cache and queue) is mocked.
 */
import { act, fireEvent, waitFor, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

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
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { COACH, setupCoachForms } from "../../__tests__/coachFormsTestKit";
import { FOOD, RECIPE } from "../../plans/__tests__/planFixtures";
import { CoachPlanViewContainer } from "../CoachPlanViewContainer";
import { settle } from "../../../../../__tests__/test-utils";

const mockRouter = { push: jest.fn(), back: jest.fn() };
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  router: {
    push: (...a: unknown[]) => mockRouter.push(...a),
    back: (...a: unknown[]) => mockRouter.back(...a),
  },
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
  remove: jest.fn(async () => {}),
  duplicate: jest.fn(
    async (p: NutritionPlan): Promise<NutritionPlan | null> => ({
      ...p,
      id: "local-copy",
    }),
  ),
  clearConflict: jest.fn(),
  refresh: jest.fn(async () => true),
};
jest.mock("@/ui/hooks/useNutritionPlans", () => ({
  useNutritionPlans: () => mockPlans,
}));
jest.mock("@/ui/hooks/useGetTrainerClients", () => ({
  useGetTrainerClients: () => ({
    data: [{ id: "c1", name: "Sam Patel", status: "active" }],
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
      emptyPlanMeal(`${id}-m2`, "Dinner", "dinner", 1),
    ],
  });
  p = addItemToMeal(p, `${id}-m1`, planItemFromFood(`${id}-i1`, FOOD, 1.5));
  p = addItemToMeal(p, `${id}-m1`, planItemFromRecipe(`${id}-i2`, RECIPE, 1));
  return { ...p, revision: 3 };
}

const TRAIN = plan("plan-train", "Lean bulk · Training day");

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

beforeEach(() => {
  mockParams = { id: TRAIN.id };
  Object.values(mockRouter).forEach((f) => f.mockReset());
  mockPlans.cache = {
    mine: [TRAIN],
    fromCoaches: [],
    asOf: null,
    conflictPlanIds: [],
    clientCounts: { [TRAIN.id]: 2 },
  };
  mockPlans.isLoading = false;
  mockPlans.remove.mockClear();
  mockPlans.duplicate.mockClear();
  mockPlans.clearConflict.mockClear();
  mockPlans.refresh.mockClear();
});

describe("Coach meal plan page (read-only, iPhone)", () => {
  it("shows the plan, its meals in order and each food's amount, with no editing", () => {
    const h = setupCoachForms();
    const view = h.render(<CoachPlanViewContainer />);
    expect(view.getByText("Lean bulk · Training day")).toBeTruthy();
    expect(view.getByText(/^2 meals · .* · With 2 clients$/)).toBeTruthy();
    expect(view.getByTestId("coach-plan-view-summary")).toBeTruthy();
    expect(view.getByText("Meals · 2")).toBeTruthy();
    const meals = view.getAllByTestId(/^coach-plan-view-meal-/);
    expect(meals.map((m) => m.props.testID)).toEqual([
      "coach-plan-view-meal-plan-train-m1",
      "coach-plan-view-meal-plan-train-m2",
    ]);
    const food = view.getByTestId("coach-plan-view-item-plan-train-i1");
    expect(within(food).getByText("Protein bar")).toBeTruthy();
    expect(within(food).getByText("1 bar × 1.5")).toBeTruthy();
    expect(
      within(view.getByTestId("coach-plan-view-item-plan-train-i2")).getByText(
        "1 portion",
      ),
    ).toBeTruthy();
    expect(within(meals[1]!).getByText("Nothing yet")).toBeTruthy();
    // Read-only: no name field, no portion steppers, no Save.
    expect(view.queryByTestId("coach-plan-name")).toBeNull();
    expect(view.queryByTestId(/-less$/)).toBeNull();
    expect(view.queryByTestId("coach-plan-save")).toBeNull();
  });

  it("Edit opens the editor for this plan; Back leaves", () => {
    const h = setupCoachForms();
    const view = h.render(<CoachPlanViewContainer />);
    fireEvent.press(view.getByLabelText("Edit Lean bulk · Training day"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/(app)/coach-meal-plans/edit?id=plan-train",
    );
    fireEvent.press(view.getByTestId("coach-plan-view-back"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("Assign to a client opens Send and sends the plan", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachPlanViewContainer />);
    expect(view.queryByTestId("coach-plan-view-assign-note")).toBeNull();
    fireEvent.press(view.getByTestId("coach-plan-view-assign"));
    expect(view.getByText("Choose a client")).toBeTruthy();
    fireEvent.press(view.getByTestId("send-plan-client"));
    fireEvent.press(view.getByTestId("plan-pick-c1"));
    fireEvent.press(view.getByTestId("send-plan-submit"));
    await waitFor(() =>
      expect(h.api.coachMealPlanCalls[0]).toMatch(
        /^assign:c1:plan-train:.*:plan-send-/,
      ),
    );
    expect(await view.findByText("Sent to Sam")).toBeTruthy();
    expect(mockPlans.refresh).toHaveBeenCalledTimes(1);
    fireEvent.press(view.getByTestId("coach-plan-view-toast-dismiss"));
    expect(view.queryByTestId("coach-plan-view-toast")).toBeNull();
  });

  it("the ⋯ menu offers the library actions: Edit, Add to my plans", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachPlanViewContainer />);
    fireEvent.press(
      view.getByLabelText("More actions for Lean bulk · Training day"),
    );
    expect(
      view.getAllByTestId(/^plan-action-/).map((n) => n.props.testID),
    ).toEqual([
      "plan-action-send",
      "plan-action-edit",
      "plan-action-me",
      "plan-action-delete",
    ]);
    fireEvent.press(view.getByTestId("plan-action-edit"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/(app)/coach-meal-plans/edit?id=plan-train",
    );
    fireEvent.press(view.getByTestId("coach-plan-view-more"));
    fireEvent.press(view.getByTestId("plan-action-me"));
    await waitFor(() =>
      expect(mockPlans.duplicate).toHaveBeenCalledWith(TRAIN),
    );
    expect(await view.findByText("Added to your plans")).toBeTruthy();
    fireEvent.press(view.getByTestId("coach-plan-view-more"));
    fireEvent.press(view.getByTestId("plan-action-send"));
    expect(view.getByText("Choose a client")).toBeTruthy();
  });

  it("Delete from the ⋯ menu confirms, queues and leaves the page once", () => {
    const h = setupCoachForms();
    const view = h.render(<CoachPlanViewContainer />);
    fireEvent.press(view.getByTestId("coach-plan-view-more"));
    fireEvent.press(view.getByTestId("plan-action-delete"));
    expect(view.getByText("Delete Lean bulk · Training day?")).toBeTruthy();
    fireEvent.press(view.getByTestId("plan-confirm"));
    expect(mockPlans.remove).toHaveBeenCalledWith("plan-train");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    // The plan then leaves the cache: no second Back.
    mockPlans.cache = { ...mockPlans.cache, mine: [] };
    view.rerender(
      <AdapterProvider adapters={h.adapters}>
        <CoachPlanViewContainer />
      </AdapterProvider>,
    );
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("closed sheets do nothing; Send closes without sending", async () => {
    const h = setupCoachForms();
    const view = h.render(<CoachPlanViewContainer />);
    const sheet = (testID: string) =>
      view
        .UNSAFE_getAllByProps({ testID })
        .find((n) => typeof n.props.onClose === "function")!;
    const withProp = (prop: string) =>
      view.UNSAFE_root.findAll(
        (n) => n.props.visible === false && typeof n.props[prop] === "function",
      )[0]!;
    act(() => {
      withProp("onAction").props.onAction("delete");
    });
    act(() => {
      withProp("onConfirm").props.onConfirm();
    });
    expect(mockPlans.remove).not.toHaveBeenCalled();
    expect(mockRouter.back).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId("coach-plan-view-assign"));
    act(() => {
      sheet("send-plan-sheet").props.onClose();
    });
    expect(view.queryByTestId("send-plan-submit")).toBeNull();
    expect(h.api.coachMealPlanCalls).toEqual([]);
    await settle();
  });

  it("offline: the plan still shows, Assign is off and says why", async () => {
    const h = setupCoachForms({ online: false });
    const view = h.render(<CoachPlanViewContainer />);
    expect(await view.findByText("Assigning needs a connection")).toBeTruthy();
    expect(
      view.getByTestId("coach-plan-view-assign").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(view.getByText("Protein bar")).toBeTruthy();
  });

  it("a plan still waiting to sync can't be assigned yet; a conflict shows and dismisses", () => {
    const h = setupCoachForms();
    const local = plan("local-p1", "Draft");
    mockPlans.cache = {
      ...mockPlans.cache,
      mine: [local],
      conflictPlanIds: ["local-p1"],
    };
    mockParams = { id: "local-p1" };
    const view = h.render(<CoachPlanViewContainer />);
    expect(
      view.getByText("Assign opens once this plan has synced"),
    ).toBeTruthy();
    expect(view.getByText(/· Not sent yet$/)).toBeTruthy();
    fireEvent.press(view.getByTestId("coach-plan-view-assign"));
    expect(view.queryByText("Choose a client")).toBeNull();
    fireEvent.press(view.getByTestId("coach-plan-view-conflict-dismiss"));
    expect(mockPlans.clearConflict).toHaveBeenCalledWith("local-p1");
  });

  it("follows a synced local id to the server plan", () => {
    const h = setupCoachForms();
    mockPlans.cache = {
      ...mockPlans.cache,
      aliases: { "local-old": TRAIN.id },
    };
    mockParams = { id: "local-old" };
    const view = h.render(<CoachPlanViewContainer />);
    expect(view.getByText("Lean bulk · Training day")).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("an unknown plan goes back; while loading it waits", () => {
    const h = setupCoachForms();
    mockPlans.isLoading = true;
    mockParams = { id: "nope" };
    const view = h.render(<CoachPlanViewContainer />);
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(view.queryByTestId("coach-plan-view")).toBeNull();
    mockPlans.isLoading = false;
    view.rerender(
      <AdapterProvider adapters={h.adapters}>
        <CoachPlanViewContainer />
      </AdapterProvider>,
    );
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("no id goes back", () => {
    const h = setupCoachForms();
    mockParams = {};
    h.render(<CoachPlanViewContainer />);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("sits below the status bar, Assign above the home indicator", () => {
    const h = setupCoachForms();
    const view = h.render(<CoachPlanViewContainer />);
    expect(flat(view.getByTestId("coach-plan-view"))).toMatchObject({
      paddingTop: 44,
    });
    const footer = view.getByTestId("coach-plan-view-footer");
    expect(flat(footer)).toMatchObject({ paddingBottom: 34 + 10 });
    expect(within(footer).getByTestId("coach-plan-view-assign")).toBeTruthy();
  });
});
