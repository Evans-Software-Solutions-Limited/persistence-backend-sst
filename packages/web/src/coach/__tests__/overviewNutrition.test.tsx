import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient } from "@tanstack/react-query";
import { coachKeys } from "../hooks/coachQueries";
import type {
  CalorieAdherence,
  CalorieDay,
  ClientAdherence,
  ClientMealPlans,
} from "../api/types";
import { ClientPage } from "../clients/ClientPage";
import { NutritionSection } from "../clients/sections/NutritionSection";
import {
  NUTRITION_CHART,
  livePlans,
  nutritionBars,
  planMealsLogged,
  plansLine,
} from "../clients/sections/nutrition";
import {
  CLIENT_ID,
  apiError,
  fakeApi,
  renderCoach,
  setOnline,
  settings,
} from "./helpers";
import { LIBRARY_PLANS, assignment } from "./mealPlanFixtures";

/**
 * PER-219: the K2a Overview "Nutrition" card on the coach web. Days on
 * target (calories only, never blended), the 7-day chart, Plans and Plan
 * meals logged; the Nutrition and Track calories switches.
 */

vi.setConfig({ testTimeout: 20_000 });

afterEach(() => {
  cleanup();
  setOnline(true);
});

const PATH = "/coach/clients/:clientId/:tab?";

const day = (
  date: string,
  kcal: number | null,
  result: CalorieDay["result"],
  targetKcal: number | null = 2500,
): CalorieDay => ({ date, kcal, targetKcal, result });

/** Mon 19 – Sun 25 Oct 2026: six on target, Wednesday 750 under. */
const PER_DAY: CalorieDay[] = [
  day("2026-10-19", 2480, "on"),
  day("2026-10-20", 2530, "on"),
  day("2026-10-21", 1750, "under"),
  day("2026-10-22", 2450, "on"),
  day("2026-10-23", 2560, "on", 2400),
  day("2026-10-24", 2300, "on", 2400),
  day("2026-10-25", 2420, "on", 2400),
];

const CALORIES: CalorieAdherence = {
  from: "2026-10-19",
  to: "2026-10-25",
  daysOnTarget: 6,
  daysCounted: 7,
  daysNotLogged: 0,
  perDay: PER_DAY,
};

const REPORT: ClientAdherence = {
  asOf: "2026-10-27T10:00:00.000Z",
  calories: CALORIES,
};

const TRAINING_DAY = { ...LIBRARY_PLANS[0]!, name: "Training day" };
const TRAINING_DAY_KCAL = TRAINING_DAY.totals.kcal;

const PLANS: ClientMealPlans = {
  assignments: [
    assignment({
      plan: TRAINING_DAY,
      mealsThisWeek: { logged: 19, expected: 24 },
    }),
    // "Not now" plans aren't the client's plans.
    assignment({
      id: "asg-rest",
      planId: "plan-rest",
      plan: LIBRARY_PLANS[1]!,
      status: "dismissed",
      mealsThisWeek: { logged: 0, expected: 0 },
    }),
  ],
  target: {
    dailyKcal: 2400,
    proteinG: 170,
    carbsG: 270,
    fatG: 75,
    setByUserId: null,
  },
  asOf: "2026-10-27T10:00:00.000Z",
};

const kcal = (n: number) => Math.round(n).toLocaleString("en-GB");

function openOverview(api = fakeApi()) {
  const utils = renderCoach(<ClientPage />, {
    route: `/coach/clients/${CLIENT_ID}/overview`,
    path: PATH,
    api,
  });
  const card = () =>
    waitFor(() => {
      const el = utils.container.querySelector<HTMLElement>(
        '[data-slot="nutrition"]',
      );
      if (!el) throw new Error("no nutrition card yet");
      return el;
    });
  return { ...utils, card };
}

const withData = (over: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({
    clientAdherence: vi.fn().mockResolvedValue(REPORT),
    clientMealPlans: vi.fn().mockResolvedValue(PLANS),
    ...over,
  });

describe("Overview Nutrition card (K2a)", () => {
  it("draws days on target, the 7 bars, Plans and Plan meals logged", async () => {
    const { card } = openOverview(withData());
    const c = await card();
    expect(
      within(c).getByRole("heading", { level: 2, name: "Nutrition" }),
    ).toBeTruthy();
    expect(
      within(c).getByRole("link", { name: "Nutrition" }).getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/nutrition`);

    const figure = await within(c).findByLabelText("6 of 7 days on target");
    expect(figure.textContent).toBe("6/7 days on target");
    // Calories only: no blended adherence anywhere in the card.
    expect(within(c).queryByText(/adherence/i)).toBeNull();

    const chart = within(c).getByTestId("nutrition-chart");
    expect(chart.getAttribute("aria-label")).toContain(
      "Wed, 1,750 of 2,500 kcal, under",
    );
    const days = chart.querySelectorAll("g[data-day]");
    expect(days).toHaveLength(7);
    expect([...days].map((g) => g.getAttribute("data-tone")).join(",")).toBe(
      "on,on,off,on,on,on,on",
    );
    expect(
      chart.querySelector('g[data-tone="off"] rect')!.getAttribute("fill"),
    ).toBe("#fbbf24");
    expect(
      chart.querySelector('g[data-tone="on"] rect')!.getAttribute("fill"),
    ).toBe("#22d3ee");
    expect(
      [...chart.querySelectorAll("text")].map((t) => t.textContent),
    ).toEqual(["M", "T", "W", "T", "F", "S", "S"]);

    expect(
      within(c).getByText(
        `Training day ${kcal(TRAINING_DAY_KCAL)} · own 2,400`,
      ),
    ).toBeTruthy();
    const logged = within(c).getByLabelText("19 of 24 plan meals logged");
    expect(logged.textContent).toBe("19 / 24");
    expect(logged.getAttribute("data-tone")).toBe("low");
  });

  it("Nutrition switched off: says so, links Settings, reads no plans", async () => {
    const off = settings({
      features: {
        nutrition: false,
        checkIns: true,
        photos: true,
        habits: true,
        messages: true,
        resources: true,
        trainingPlan: true,
        workoutLogging: true,
        mealPlans: false,
        aiSummary: true,
      },
    });
    const api = withData({ settings: vi.fn().mockResolvedValue(off) });
    const { card } = openOverview(api);
    const c = await card();
    expect(
      await within(c).findByText("Nutrition is switched off for Sam."),
    ).toBeTruthy();
    expect(
      within(c).getByRole("link", { name: "Settings" }).getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/settings`);
    expect(within(c).queryByText(/days on target/)).toBeNull();
    expect(within(c).queryByText("Plans")).toBeNull();
    cleanup();

    // A switch already read means no plans request at all.
    const known = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    known.setQueryData(coachKeys.settings(CLIENT_ID), off);
    const again = withData({ settings: vi.fn().mockResolvedValue(off) });
    const second = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: again,
      queryClient: known,
    });
    expect(
      await second.findByText("Nutrition is switched off for Sam."),
    ).toBeTruthy();
    expect(again.clientMealPlans).not.toHaveBeenCalled();
  });

  it("Track calories off: one line in place of the figure, plans still show", async () => {
    const api = withData({
      settings: vi.fn().mockResolvedValue(settings({ trackCalories: false })),
    });
    const { card } = openOverview(api);
    const c = await card();
    expect(
      await within(c).findByText(/Calories aren't tracked for Sam\./),
    ).toBeTruthy();
    expect(
      within(c).getByRole("link", { name: "Settings" }).getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/settings`);
    expect(within(c).queryByTestId("nutrition-chart")).toBeNull();
    expect(
      await within(c).findByLabelText("19 of 24 plan meals logged"),
    ).toBeTruthy();
  });

  it("a report with no calories reads as not tracked", async () => {
    const { card } = openOverview(
      withData({
        clientAdherence: vi
          .fn()
          .mockResolvedValue({ asOf: REPORT.asOf } as ClientAdherence),
      }),
    );
    const c = await card();
    expect(
      await within(c).findByText(/Calories aren't tracked for Sam\./),
    ).toBeTruthy();
  });

  it("failed reads say so, with Retry", async () => {
    const adherence = vi.fn().mockRejectedValue(apiError(500, null));
    const plans = vi
      .fn()
      .mockRejectedValue(apiError(403, { error: "forbidden" }));
    const { card } = openOverview(
      withData({ clientAdherence: adherence, clientMealPlans: plans }),
    );
    const c = await card();
    expect(
      await within(c).findByText(/We couldn't load Sam's calories\./),
    ).toBeTruthy();
    expect(
      await within(c).findByText(/We couldn't load Sam's meal plans\./),
    ).toBeTruthy();
    const retries = within(c).getAllByRole("button", { name: "Retry" });
    expect(retries).toHaveLength(2);
    const before = plans.mock.calls.length;
    fireEvent.click(retries[1]!);
    await waitFor(() =>
      expect(plans.mock.calls.length).toBeGreaterThan(before),
    );
  });
});

describe("NutritionSection states", () => {
  const link = { label: "Nutrition", to: "/n" };
  const show = (props: Partial<Parameters<typeof NutritionSection>[0]> = {}) =>
    render(
      <MemoryRouter>
        <NutritionSection
          nutritionOff={false}
          calories={{ kind: "ready", data: CALORIES }}
          plans={{ kind: "ready", data: PLANS }}
          clientFirst="Sam"
          link={link}
          settingsHref="/s"
          {...props}
        />
      </MemoryRouter>,
    );

  it("loading shows one line and no plans yet", () => {
    const r = show({
      calories: { kind: "loading" },
      plans: { kind: "loading" },
    });
    expect(r.getByText("Loading…")).toBeTruthy();
    expect(r.queryByText("Plans")).toBeNull();
  });

  it("offline reads say they'll show when back online", () => {
    const r = show({
      calories: { kind: "error", offline: true, retry: () => {} },
      plans: { kind: "error", offline: true, retry: () => {} },
    });
    expect(
      r.getByText(
        /You're offline\. Sam's calories will show when you're back online\./,
      ),
    ).toBeTruthy();
    expect(
      r.getByText(
        /You're offline\. Sam's meal plans will show when you're back online\./,
      ),
    ).toBeTruthy();
  });

  it("no counted days: no target yet, or no full days yet", () => {
    const noTarget = show({
      calories: {
        kind: "ready",
        data: {
          ...CALORIES,
          daysOnTarget: 0,
          daysCounted: 0,
          perDay: [day("2026-10-26", null, "noTarget", null)],
        },
      },
    });
    expect(noTarget.getByText("Sam has no calorie target yet.")).toBeTruthy();
    cleanup();
    const early = show({
      calories: {
        kind: "ready",
        data: { ...CALORIES, daysOnTarget: 0, daysCounted: 0, perDay: [] },
      },
    });
    expect(early.getByText("No full days from Sam yet.")).toBeTruthy();
  });

  it("an older report without per-day figures shows the figure only", () => {
    const { perDay: _drop, ...noDays } = CALORIES;
    const r = show({ calories: { kind: "ready", data: noDays } });
    expect(r.getByLabelText("6 of 7 days on target")).toBeTruthy();
    expect(r.queryByTestId("nutrition-chart")).toBeNull();
  });

  it("no plans and no target: neither line", () => {
    const r = show({
      plans: {
        kind: "ready",
        data: { ...PLANS, assignments: [], target: null },
      },
    });
    expect(r.queryByText("Plans")).toBeNull();
    expect(r.queryByText("Plan meals logged")).toBeNull();
  });
});

describe("nutrition helpers", () => {
  it("nutritionBars: heights against the week's top, targets as ticks", () => {
    const bars = nutritionBars([
      day("2026-10-21", 2500, "on"),
      day("2026-10-22", 1250, "under"),
      day("2026-10-23", null, "notLogged"),
      day("2026-10-24", 1000, "noTarget", null),
    ]);
    const c = NUTRITION_CHART;
    expect(bars.map((b) => b.letter)).toEqual(["W", "T", "F", "S"]);
    expect(bars.map((b) => b.tone)).toEqual(["on", "off", "none", "none"]);
    expect(bars[0]!.height).toBe(c.plot);
    expect(bars[1]!.height).toBe(c.plot / 2);
    expect(bars[2]!.height).toBe(0);
    // No target that day: no bar colour and no tick.
    expect(bars[3]!.height).toBe(0);
    expect(bars[3]!.targetY).toBeNull();
    expect(bars[0]!.targetY).toBe(c.base - c.plot);
    expect(bars[0]!.cx).toBe(37.5);
    expect(bars[2]!.label).toBe("Fri, nothing logged, not logged");
    expect(bars[3]!.label).toBe("Sat, 1,000 kcal, no target");
    expect(nutritionBars([])).toEqual([]);
  });

  it("livePlans and plansLine: sent or added plans, then the own target", () => {
    const sent = assignment({ id: "a2", status: "sent" });
    const gone = assignment({ id: "a3", status: "dismissed" });
    expect(livePlans([sent, gone]).map((a) => a.id)).toEqual(["a2"]);
    expect(plansLine([sent, gone], null)).toBe(
      `${sent.plan.name} ${kcal(sent.plan.totals.kcal)}`,
    );
    expect(plansLine([], { dailyKcal: 2400 })).toBe("own 2,400");
    expect(plansLine([gone], null)).toBeNull();
  });

  it("planMealsLogged: summed over live plans, toned, or none this week", () => {
    const a = (logged: number, expected: number, id = "a") =>
      assignment({ id, mealsThisWeek: { logged, expected } });
    expect(planMealsLogged([])).toBeNull();
    // An older server sends no count: no line rather than a wrong one.
    expect(planMealsLogged([assignment()])).toBeNull();
    expect(planMealsLogged([a(0, 0)])).toMatchObject({
      text: "None this week",
      tone: null,
    });
    expect(planMealsLogged([a(12, 16), a(7, 8, "b")])).toMatchObject({
      logged: 19,
      expected: 24,
      text: "19 / 24",
      tone: "low",
    });
    expect(planMealsLogged([a(8, 8)])).toMatchObject({
      text: "8 / 8",
      label: "8 of 8 plan meals logged",
      tone: "good",
    });
  });
});
