import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ClientMealPlans } from "../api/types";
import { ClientPage } from "../clients/ClientPage";
import {
  assignmentStatus,
  ownTargetCaption,
  planMealsWeek,
  planTarget,
  plannedLine,
  sentAgo,
  targetLine,
} from "../lib/mealPlans";
import {
  kcalMessage,
  macroMessage,
  targetFormResolver,
  targetFormValues,
  toTargetNumbers,
} from "../lib/planTargetsForm";
import { NutritionTab, PlanPanel } from "../nutrition/NutritionTab";
import type { NutritionWeek } from "../nutrition/nutritionTypes";
import { WhatTheyAte } from "../nutrition/WhatTheyAte";
import {
  CLIENT_ID,
  apiError,
  fakeApi,
  renderCoach,
  setOnline,
} from "./helpers";
import {
  CLIENT_MEAL_PLANS,
  LIBRARY_PLANS,
  assignment,
} from "./mealPlanFixtures";

/**
 * PER-205 (canvas C3.2a): plan cards with their own targets, Edit targets,
 * Days without a plan, "Sent 2 days ago · not opened", and What Sam ate with
 * a Followed column, coloured differences and a footer strip.
 */

beforeEach(() => setOnline(true));
afterEach(() => {
  cleanup();
  setOnline(true);
});

const TARGETS = { dailyKcal: 2500, proteinG: 180, carbsG: 300, fatG: 70 };
const NOW = new Date("2026-12-08T10:00:00");

function day(
  date: string,
  over: Partial<NutritionWeek["days"][number]> = {},
): NutritionWeek["days"][number] {
  return {
    date,
    kcal: 2480,
    proteinG: 186,
    followedAssignmentId: "asg-train",
    targetKcal: 2500,
    targetProteinG: 180,
    targetSource: "plan",
    result: "on",
    proteinHit: true,
    ...over,
  };
}

const WEEK: NutritionWeek = {
  from: "2026-11-30",
  to: "2026-12-06",
  days: [
    day("2026-11-30"),
    day("2026-12-01", { kcal: 2530 }),
    day("2026-12-02", {
      kcal: 1650,
      followedAssignmentId: null,
      targetKcal: 2400,
      targetSource: "own",
      result: "under",
      proteinHit: false,
    }),
    day("2026-12-03", { kcal: 2420 }),
    day("2026-12-04", { kcal: 2560, followedAssignmentId: "asg-gone" }),
    day("2026-12-05", {
      kcal: 2190,
      followedAssignmentId: null,
      targetKcal: 2400,
      targetSource: "own",
    }),
    day("2026-12-06", {
      kcal: null,
      proteinG: null,
      followedAssignmentId: null,
      targetKcal: 2400,
      targetSource: "own",
      result: "notLogged",
      proteinHit: false,
    }),
  ],
  daysOnTarget: 5,
  daysCounted: 7,
  daysNotLogged: 1,
  proteinHitDays: 5,
  proteinCounted: 7,
};

const ASSIGNMENTS = [
  assignment({
    targets: TARGETS,
    mealsThisWeek: { logged: 12, expected: 14 },
  }),
  assignment({
    id: "asg-rest",
    planId: "plan-rest",
    plan: LIBRARY_PLANS[1]!,
    status: "sent",
    sentAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    addedAt: null,
    usedDays: 0,
    targets: null,
    openedAt: null,
    mealsThisWeek: { logged: 7, expected: 10 },
  }),
];

const PLANS: ClientMealPlans = {
  ...CLIENT_MEAL_PLANS,
  assignments: ASSIGNMENTS,
  target: {
    dailyKcal: 2400,
    proteinG: 170,
    carbsG: 270,
    fatG: 75,
    setByUserId: CLIENT_ID,
    waterCups: 10,
  },
  foodShared: true,
  week: WEEK,
};

describe("C3.2a helpers", () => {
  it("words when a plan was sent and whether it was opened", () => {
    const sent = (over: object) =>
      assignmentStatus(
        { status: "sent", usedDays: 0, sentAt: "2026-12-06T09:00:00", ...over },
        "Sam",
        NOW,
      );
    expect(sent({ openedAt: null })).toEqual({
      text: "Sent 2 days ago · not opened",
      tone: "warn",
    });
    expect(sent({ openedAt: "2026-12-07T09:00:00" }).text).toBe(
      "Sent 2 days ago · opened",
    );
    // A server without open tracking: no opened wording at all.
    expect(sent({}).text).toBe("Sent 2 days ago");
    // Without a clock (other screens) it still reads Assigned.
    expect(assignmentStatus({ status: "sent", usedDays: 0 }, "Sam").text).toBe(
      "Assigned",
    );
    expect(sentAgo("2026-12-08T08:00:00", NOW)).toBe("today");
    expect(sentAgo("2026-12-07T23:00:00", NOW)).toBe("yesterday");
    expect(sentAgo("2026-12-09T08:00:00", NOW)).toBe("today");
  });

  it("formats targets, planned totals and whose target it is", () => {
    expect(targetLine(TARGETS)).toBe("2,500 kcal · 180P 300C 70F");
    expect(plannedLine(LIBRARY_PLANS[0]!)).toBe("2 meals · 2,476 planned");
    expect(planTarget(TARGETS, null)).toEqual({
      ...TARGETS,
      setByUserId: null,
    });
    expect(planTarget(null, PLANS.target)).toBe(PLANS.target);
    expect(planTarget(undefined, null)).toBeNull();
    // A protein-only plan (0 kcal) is scored against the client's own kcal,
    // as What Sam ate does on the server; 0 g protein falls back the same way.
    const own = {
      ...TARGETS,
      dailyKcal: 2200,
      proteinG: 150,
      setByUserId: null,
    };
    expect(planTarget({ ...TARGETS, dailyKcal: 0 }, own)).toEqual({
      ...TARGETS,
      dailyKcal: 2200,
      setByUserId: null,
    });
    expect(planTarget({ ...TARGETS, proteinG: 0 }, own)).toEqual({
      ...TARGETS,
      proteinG: 150,
      setByUserId: null,
    });
    // With no target of the client's own, a 0 stays 0 (nothing to score).
    expect(planTarget({ ...TARGETS, dailyKcal: 0 }, null)).toEqual({
      ...TARGETS,
      dailyKcal: 0,
      setByUserId: null,
    });
    expect(ownTargetCaption(CLIENT_ID, "coach-1", CLIENT_ID, "Sam")).toBe(
      "Sam’s own target (from their calculator)",
    );
    expect(ownTargetCaption(null, "coach-1", CLIENT_ID, "Sam")).toBe(
      "Sam’s own target (from their calculator)",
    );
    expect(ownTargetCaption("coach-1", "coach-1", CLIENT_ID, "Sam")).toBe(
      "Sam’s own target · set by you",
    );
    expect(ownTargetCaption("coach-2", "coach-1", CLIENT_ID, "Sam")).toBe(
      "Sam’s own target · set by another coach",
    );
  });

  it("adds up plan meals across plans, or nothing from an older server", () => {
    expect(planMealsWeek(ASSIGNMENTS)).toEqual({ logged: 19, expected: 24 });
    expect(planMealsWeek([assignment()])).toBeNull();
  });
});

describe("the targets form", () => {
  const check = (values: ReturnType<typeof targetFormValues>) =>
    targetFormResolver(values, undefined, {
      fields: {},
      shouldUseNativeValidation: false,
    });

  it("checks numbers within the server's limits", async () => {
    expect((await check(targetFormValues(TARGETS))).errors).toEqual({});
    const bad = await check({
      dailyKcal: "",
      proteinG: "2001",
      carbsG: "-1",
      fatG: "lots",
    });
    expect(bad.errors.dailyKcal?.message).toBe(kcalMessage());
    expect(bad.errors.proteinG?.message).toBe(macroMessage());
    expect(bad.errors.carbsG?.message).toBe(macroMessage());
    expect(bad.errors.fatG?.message).toBe(macroMessage());
  });

  it("maps between text and numbers", () => {
    expect(targetFormValues(null)).toEqual({
      dailyKcal: "",
      proteinG: "",
      carbsG: "",
      fatG: "",
    });
    expect(targetFormValues({ ...TARGETS, proteinG: 180.4 }).proteinG).toBe(
      "180",
    );
    expect(
      toTargetNumbers({
        dailyKcal: " 2,500 ",
        proteinG: "180",
        carbsG: "300",
        fatG: "70",
      }),
    ).toEqual(TARGETS);
  });
});

describe("What Sam ate · 7 days (C3.2a)", () => {
  it("shows the plan followed each day, coloured differences and the strip", () => {
    render(
      <WhatTheyAte
        clientFirst="Sam"
        week={WEEK}
        assignments={ASSIGNMENTS}
        planMeals={{ logged: 19, expected: 24 }}
      />,
    );
    const rows = screen.getAllByRole("row");
    expect(rows[0]!.textContent).toBe("DayFollowedkcalvs target");
    expect(rows.slice(1).map((r) => r.textContent)).toEqual([
      "MonLean bulk · Training day2,480-20",
      "TueLean bulk · Training day2,530+30",
      "WedNo plan1,650-750",
      "ThuLean bulk · Training day2,420-80",
      // A plan no longer in the list still reads as followed.
      "FriA plan2,560+60",
      "SatNo plan2,190-210",
      "SunNo plan–Not logged",
    ]);
    // The colour comes from the server's verdict.
    expect(rows[3]!.getAttribute("data-result")).toBe("under");
    expect(rows[1]!.getAttribute("data-result")).toBe("on");
    expect(rows[3]!.querySelector(".ate-plan")!.getAttribute("data-plan")).toBe(
      "no",
    );
    const strip = screen.getByLabelText("This week");
    expect(strip.textContent).toBe("5/7On target5/7Protein hit19/24Plan meals");
    expect(
      screen.getByText(
        "Each day is measured against the plan Sam followed that day, or their own target.",
      ),
    ).toBeTruthy();
  });

  it("no plan meals expected yet reads as a dash", () => {
    render(
      <WhatTheyAte
        clientFirst="Sam"
        week={{ ...WEEK, proteinCounted: 0, proteinHitDays: 0 }}
        planMeals={{ logged: 0, expected: 0 }}
      />,
    );
    expect(screen.getByLabelText("This week").textContent).toBe(
      "5/7On target–Protein hit–Plan meals",
    );
  });
});

describe("Nutrition tab presenter (C3.2a)", () => {
  const props = (over: Partial<Parameters<typeof NutritionTab>[0]> = {}) => ({
    clientFirst: "Sam",
    clientId: CLIENT_ID,
    coachId: "coach-1",
    assignments: ASSIGNMENTS,
    target: PLANS.target,
    calories: null,
    loggedThisWeek: 19,
    selectedId: null,
    menuFor: null,
    confirmRemove: null,
    removing: false,
    offlineAsOf: null,
    error: null,
    onSelect: vi.fn(),
    onAdd: vi.fn(),
    onShareRecipe: vi.fn(),
    onMenu: vi.fn(),
    onEditPlan: vi.fn(),
    onChangeNote: vi.fn(),
    onAskRemove: vi.fn(),
    onCancelRemove: vi.fn(),
    onConfirmRemove: vi.fn(),
    week: WEEK,
    now: new Date(),
    onEditTargets: vi.fn(),
    onEditOwnTarget: vi.fn(),
    ...over,
  });

  it("cards carry each plan's targets, planned totals and status", () => {
    const p = props();
    render(<NutritionTab {...p} />);
    const cards = screen
      .getByRole("region", { name: "Meal plans" })
      .querySelectorAll("button.nut-card");
    expect([...cards].map((c) => c.textContent)).toEqual([
      "Lean bulk · Training day2,500 kcal · 180P 300C 70F2 meals · 2,476 plannedIn Sam’s plans · used 9 days",
      "Lean bulk · Rest dayNo targets of its own · Sam’s own0 meals · 2,310 plannedSent 2 days ago · not opened",
    ]);
    expect(cards[0]!.getAttribute("aria-current")).toBe("true");
    fireEvent.click(cards[1]!);
    expect(p.onSelect).toHaveBeenCalledWith("asg-rest");

    const own = screen.getByRole("region", { name: "Days without a plan" });
    expect(own.textContent).toContain("2,400 kcal · 170P 270C 75F");
    expect(own.textContent).toContain(
      "Sam’s own target (from their calculator)",
    );
    fireEvent.click(within(own).getByRole("button", { name: "Edit" }));
    expect(p.onEditOwnTarget).toHaveBeenCalled();

    // The opened plan: its own targets, Edit targets, and its options.
    const panel = screen.getByRole("complementary", { name: "Meal plan" });
    expect(within(panel).getByText("Targets for this plan")).toBeTruthy();
    fireEvent.click(
      within(panel).getByRole("button", { name: "Edit targets" }),
    );
    expect(p.onEditTargets).toHaveBeenCalledWith("asg-train");
    fireEvent.click(
      within(panel).getByRole("button", {
        name: "Lean bulk · Training day options",
      }),
    );
    expect(p.onMenu).toHaveBeenCalledWith("asg-train");
    expect(within(panel).getByText("Breakfast")).toBeTruthy();
    expect(within(panel).getByRole("img").getAttribute("aria-label")).toMatch(
      /2,476/,
    );

    // The week with the strip, not the one-line section.
    expect(screen.getByLabelText("This week").textContent).toContain(
      "19/24Plan meals",
    );
  });

  it("a plan without targets offers Set targets; no own target says so", () => {
    const p = props({ selectedId: "asg-rest", target: null });
    render(<NutritionTab {...p} />);
    const panel = screen.getByRole("complementary", { name: "Meal plan" });
    expect(
      within(panel).getByText("Planned", { selector: ".st" }),
    ).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "Set targets" }));
    expect(p.onEditTargets).toHaveBeenCalledWith("asg-rest");
    expect(screen.getByText(/Sam has no calorie target yet/)).toBeTruthy();
  });

  it("an older server: no Edit targets, no Edit on the own target", () => {
    render(
      <NutritionTab
        {...props({
          assignments: [assignment()],
          onEditTargets: undefined,
          onEditOwnTarget: undefined,
          week: null,
        })}
      />,
    );
    expect(screen.queryByRole("button", { name: "Edit targets" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Set targets" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("PlanPanel offline keeps every edit off", () => {
    render(
      <PlanPanel
        plan={LIBRARY_PLANS[0]!}
        targets={TARGETS}
        target={null}
        clientFirst="Sam"
        offline
        onEdit={vi.fn()}
        onEditTargets={vi.fn()}
      />,
    );
    for (const name of ["Edit plan", "Edit targets"]) {
      expect(
        (screen.getByRole("button", { name }) as HTMLButtonElement).disabled,
      ).toBe(true);
    }
  });
});

describe("Nutrition tab container (C3.2a)", () => {
  const open = (api = fakeApi()) =>
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/nutrition`,
      path: "/coach/clients/:clientId/:tab?",
      api,
    });

  const withPlans = (over: Partial<ClientMealPlans> = {}) =>
    fakeApi({
      clientMealPlans: vi.fn().mockResolvedValue({ ...PLANS, ...over }),
    });

  it("reads the week from the meal-plans route, with the Followed column", async () => {
    open(withPlans());
    expect(
      await screen.findByText("Sent 2 days ago · not opened"),
    ).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Followed" })).toBeTruthy();
    expect(screen.getByLabelText("This week").textContent).toBe(
      "5/7On target5/7Protein hit19/24Plan meals",
    );
  });

  it("Food not shared: Not shared, and no week even if one came back", async () => {
    open(withPlans({ foodShared: false }));
    expect(
      await screen.findByText(
        "Not shared. Only Sam can change this, from Train › Plan.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/What Sam ate/)).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Followed" })).toBeNull();
  });

  it("Edit targets saves the plan's targets, and can go back to the client's own", async () => {
    const api = withPlans();
    open(api);
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit targets" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Targets for Lean bulk · Training day",
    });
    const kcal = within(dialog).getByLabelText("Calories (kcal)");
    expect((kcal as HTMLInputElement).value).toBe("2500");
    fireEvent.change(kcal, { target: { value: "2600" } });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save targets" }),
    );
    await waitFor(() =>
      expect(api.setPlanTargets).toHaveBeenCalledWith(CLIENT_ID, "asg-train", {
        ...TARGETS,
        dailyKcal: 2600,
      }),
    );
    expect(await screen.findByText("Plan targets saved")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Edit targets" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Use Sam’s own target" }),
    );
    await waitFor(() =>
      expect(api.setPlanTargets).toHaveBeenLastCalledWith(
        CLIENT_ID,
        "asg-train",
        null,
      ),
    );
    expect(
      await screen.findByText("Lean bulk · Training day uses Sam’s own target"),
    ).toBeTruthy();
  });

  it("checks the form, shows the server's field error and its other refusals", async () => {
    const api = withPlans();
    api.setPlanTargets
      .mockRejectedValueOnce(
        apiError(422, {
          validation: [{ path: "/targets/proteinG", message: "too big" }],
        }),
      )
      .mockRejectedValueOnce(apiError(404, { error: "not_found" }))
      .mockRejectedValueOnce(apiError(0, null, true))
      .mockRejectedValueOnce(apiError(500, null));
    open(api);
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit targets" }),
    );
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Fat (g)"), {
      target: { value: "" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save targets" }),
    );
    expect(await within(dialog).findByText(macroMessage())).toBeTruthy();
    expect(api.setPlanTargets).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText("Fat (g)"), {
      target: { value: "70" },
    });
    const save = () =>
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Save targets" }),
      );
    save();
    await waitFor(() =>
      expect(
        within(dialog)
          .getByLabelText("Protein (g)")
          .getAttribute("aria-invalid"),
      ).toBe("true"),
    );
    save();
    expect(
      await within(dialog).findByText("This plan isn’t with Sam any more."),
    ).toBeTruthy();
    save();
    expect(
      await within(dialog).findByText(
        "You’re offline. Try again when you’re back online.",
      ),
    ).toBeTruthy();
    save();
    expect(
      await within(dialog).findByText(
        "We couldn’t save those targets. Try again.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Days without a plan Edit saves the client's own target and keeps their water", async () => {
    const api = withPlans();
    open(api);
    const own = await screen.findByRole("region", {
      name: "Days without a plan",
    });
    fireEvent.click(within(own).getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Days without a plan" });
    expect(
      within(dialog).queryByRole("button", { name: /own target/ }),
    ).toBeNull();
    fireEvent.change(within(dialog).getByLabelText("Carbs (g)"), {
      target: { value: "280" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save targets" }),
    );
    await waitFor(() =>
      expect(api.setClientTarget).toHaveBeenCalledWith(CLIENT_ID, {
        dailyKcal: 2400,
        proteinG: 170,
        carbsG: 280,
        fatG: 75,
        waterCups: 10,
      }),
    );
    expect(await screen.findByText("Sam’s own target updated")).toBeTruthy();
  });

  it("a new own target re-reads the client's calorie adherence and the roster; plan targets don't", async () => {
    const api = withPlans();
    const { queryClient } = open(api);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const own = await screen.findByRole("region", {
      name: "Days without a plan",
    });
    await waitFor(() => expect(api.clientAdherence).toHaveBeenCalled());
    const reads = vi.mocked(api.clientAdherence).mock.calls.length;
    fireEvent.click(within(own).getByRole("button", { name: "Edit" }));
    fireEvent.click(
      within(
        screen.getByRole("dialog", { name: "Days without a plan" }),
      ).getByRole("button", { name: "Save targets" }),
    );
    expect(await screen.findByText("Sam’s own target updated")).toBeTruthy();
    // The cached adherence is refetched, scored against the new target.
    expect(vi.mocked(api.clientAdherence).mock.calls.length).toBeGreaterThan(
      reads,
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["coach", "roster"],
    });

    invalidate.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Edit targets" }));
    fireEvent.click(
      within(
        screen.getByRole("dialog", {
          name: "Targets for Lean bulk · Training day",
        }),
      ).getByRole("button", { name: "Save targets" }),
    );
    expect(await screen.findByText("Plan targets saved")).toBeTruthy();
    expect(invalidate).not.toHaveBeenCalledWith({
      queryKey: ["coach", "roster"],
    });
  });

  it("Set targets on a plan without any starts empty and has no way back to the client's own", async () => {
    const api = withPlans();
    open(api);
    fireEvent.click(await screen.findByText("Lean bulk · Rest day"));
    fireEvent.click(screen.getByRole("button", { name: "Set targets" }));
    const dialog = screen.getByRole("dialog", {
      name: "Targets for Lean bulk · Rest day",
    });
    expect(
      (within(dialog).getByLabelText("Calories (kcal)") as HTMLInputElement)
        .value,
    ).toBe("");
    expect(
      within(dialog).queryByRole("button", { name: /own target/ }),
    ).toBeNull();
    for (const [label, value] of [
      ["Calories (kcal)", "2300"],
      ["Protein (g)", "170"],
      ["Carbs (g)", "230"],
      ["Fat (g)", "75"],
    ] as const) {
      fireEvent.change(within(dialog).getByLabelText(label), {
        target: { value },
      });
    }
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save targets" }),
    );
    await waitFor(() =>
      expect(api.setPlanTargets).toHaveBeenCalledWith(CLIENT_ID, "asg-rest", {
        dailyKcal: 2300,
        proteinG: 170,
        carbsG: 230,
        fatG: 75,
      }),
    );
  });

  it("a client with no target yet: Edit starts empty and keeps the default water", async () => {
    const api = withPlans({ target: null });
    open(api);
    const own = await screen.findByRole("region", {
      name: "Days without a plan",
    });
    fireEvent.click(within(own).getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Days without a plan" });
    for (const [label, value] of [
      ["Calories (kcal)", "2400"],
      ["Protein (g)", "170"],
      ["Carbs (g)", "270"],
      ["Fat (g)", "75"],
    ] as const) {
      fireEvent.change(within(dialog).getByLabelText(label), {
        target: { value },
      });
    }
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save targets" }),
    );
    await waitFor(() =>
      expect(api.setClientTarget).toHaveBeenCalledWith(CLIENT_ID, {
        dailyKcal: 2400,
        proteinG: 170,
        carbsG: 270,
        fatG: 75,
        waterCups: 8,
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Cancel",
      }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Add, Change the note and Share a recipe still open from the tab, and close", async () => {
    open(withPlans());
    fireEvent.click(await screen.findByRole("button", { name: /Add/ }));
    expect(
      screen.getByRole("dialog", { name: "Add a meal plan for Sam" }),
    ).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Lean bulk · Training day options" }),
    );
    fireEvent.click(screen.getByText("Change the note"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Share a recipe with Sam" }),
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("removing a plan offline says it needs a connection", async () => {
    open(
      fakeApi({
        clientMealPlans: vi.fn().mockResolvedValue(PLANS),
        removeAssignment: vi.fn().mockRejectedValue(apiError(0, null, true)),
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Lean bulk · Training day options",
      }),
    );
    fireEvent.click(screen.getByText("Remove from Sam"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(
      await screen.findByText(
        "You’re offline. Removing a plan needs a connection.",
      ),
    ).toBeTruthy();
  });

  it("offline, the dialog says saving needs a connection", async () => {
    open(withPlans());
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit targets" }),
    );
    setOnline(false);
    const dialog = screen.getByRole("dialog");
    expect(
      await within(dialog).findByText(
        "You’re offline. Saving targets needs a connection.",
      ),
    ).toBeTruthy();
    expect(
      (
        within(dialog).getByRole("button", {
          name: "Save targets",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
});
