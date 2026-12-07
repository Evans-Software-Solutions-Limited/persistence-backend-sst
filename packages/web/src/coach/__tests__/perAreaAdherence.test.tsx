import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type {
  AdherenceByArea,
  CalorieAdherence,
  ClientAdherence,
  Roster,
} from "../api/types";
import {
  AdherenceCell,
  RowFacts,
  ThisWeekBand,
  ThisWeekBandContainer,
} from "../clients/Adherence";
import { ClientPage } from "../clients/ClientPage";
import { ClientsListContainer } from "../clients/ClientsListContainer";
import {
  areaFigures,
  areaLabel,
  calorieFigure,
  calorieSub,
  dayName,
  dayRows,
  nextSession,
  nextSessionLine,
  trainingFigure,
  trainingStatus,
  weightLine,
} from "../lib/adherence";
import { WhatTheyAte } from "../nutrition/WhatTheyAte";
import { NutritionTab } from "../nutrition/NutritionTab";
import { fakeCalendarApi, session, withCalendar } from "./calendarFixtures";
import { ADHERENCE } from "./mealPlanFixtures";
import { CLIENT_ID, ROSTER, fakeApi, renderCoach, setOnline } from "./helpers";

/** PER-127: per-area adherence on the coach web. */

afterEach(() => {
  cleanup();
  setOnline(true);
});

const SAM = ROSTER.data[0]!;
const BOTH: AdherenceByArea = {
  training: {
    done: 3,
    target: 4,
    label: "3 of 4 in the last 7 days",
    state: "behind",
  },
  calories: { daysOnTarget: 5, daysCounted: 7, daysNotLogged: 1 },
};

const PER_DAY: CalorieAdherence = {
  from: "2026-11-23",
  to: "2026-11-29",
  daysOnTarget: 3,
  daysCounted: 6,
  daysNotLogged: 1,
  perDay: [
    { date: "2026-11-23", kcal: 2480, targetKcal: 2500, result: "on" },
    { date: "2026-11-24", kcal: 2530, targetKcal: 2500, result: "on" },
    { date: "2026-11-25", kcal: 1650, targetKcal: 2400, result: "under" },
    { date: "2026-11-26", kcal: 3000, targetKcal: 2400, result: "over" },
    { date: "2026-11-27", kcal: null, targetKcal: 2400, result: "notLogged" },
    { date: "2026-11-28", kcal: 2400, targetKcal: 2400, result: "on" },
    { date: "2026-11-29", kcal: 900, targetKcal: null, result: "noTarget" },
  ],
};

const REPORT: ClientAdherence = {
  asOf: "2026-11-30T10:00:00.000Z",
  training: {
    from: "2026-11-24",
    to: "2026-11-30",
    target: 4,
    done: 4,
    label: "4 of 4 in the last 7 days",
    state: "met",
  },
  calories: PER_DAY,
};

describe("adherence display helpers", () => {
  it("one figure per tracked area, in a fixed order, never blended", () => {
    expect(areaFigures(BOTH)).toEqual([
      { area: "Training", value: "3/4" },
      { area: "Calories", value: "5/7" },
    ]);
    expect(areaFigures({ calories: BOTH.calories })).toEqual([
      { area: "Calories", value: "5/7" },
    ]);
    expect(areaFigures({})).toEqual([]);
    expect(areaFigures(null)).toBeNull();
    expect(areaFigures(undefined)).toBeNull();
  });

  it("no target and no counted days", () => {
    expect(trainingFigure({ done: 2, target: null })).toBe("2");
    expect(calorieFigure({ daysOnTarget: 0, daysCounted: 0 })).toBe("–");
  });

  it("labels for screen readers", () => {
    expect(areaLabel(areaFigures(BOTH)!)).toBe(
      "Adherence: Training 3/4, Calories 5/7",
    );
    expect(areaLabel([])).toBe("Adherence: not tracked");
  });

  it("training status in words", () => {
    expect(trainingStatus("met")).toEqual({ text: "On track", tone: "ok" });
    expect(trainingStatus("behind")).toEqual({ text: "Behind", tone: "warn" });
    expect(trainingStatus("noTarget")).toEqual({
      text: "No target",
      tone: "idle",
    });
  });

  it("the calories line under the band figure", () => {
    expect(calorieSub(PER_DAY)).toBe("Days within target · 1 not logged");
    expect(calorieSub({ ...PER_DAY, daysNotLogged: 0 })).toBe(
      "Days within target",
    );
    expect(
      calorieSub({
        ...PER_DAY,
        daysCounted: 0,
        perDay: [
          {
            date: "2026-11-29",
            kcal: null,
            targetKcal: null,
            result: "noTarget",
          },
        ],
      }),
    ).toBe("No target set yet");
    expect(
      calorieSub({
        ...PER_DAY,
        daysCounted: 0,
        perDay: [
          {
            date: "2026-11-29",
            kcal: null,
            targetKcal: 2000,
            result: "beforeCoaching",
          },
        ],
      }),
    ).toBe("No full days yet");
    expect(calorieSub({ ...PER_DAY, daysCounted: 0, perDay: undefined })).toBe(
      "No full days yet",
    );
  });

  it("day rows: each day against its own target, or why it isn't scored", () => {
    expect(dayName("2026-11-23")).toBe("Mon");
    expect(dayRows(PER_DAY.perDay!).map((r) => [r.day, r.kcal, r.vs])).toEqual([
      ["Mon", "2,480", "-20"],
      ["Tue", "2,530", "+30"],
      ["Wed", "1,650", "-750"],
      ["Thu", "3,000", "+600"],
      ["Fri", "–", "Not logged"],
      ["Sat", "2,400", "0"],
      ["Sun", "900", "No target"],
    ]);
    expect(
      dayRows([
        {
          date: "2026-11-01",
          kcal: 1,
          targetKcal: 2,
          result: "beforeCoaching",
        },
        { date: "2026-11-02", kcal: null, targetKcal: 2, result: "on" },
      ]).map((r) => r.vs),
    ).toEqual(["Before coaching", "–"]);
  });

  it("weight: latest weigh-in and the change over the week", () => {
    const p = (weightKg: number | null) => ({
      date: "2026-11-29",
      weightKg,
      bodyFat: null,
    });
    expect(weightLine([])).toBeNull();
    expect(weightLine([p(null)])).toBeNull();
    expect(weightLine([p(82.4)])).toBe("82.4 kg");
    expect(weightLine([p(82), p(null), p(82.4)])).toBe("82.4 kg · +0.4");
    expect(weightLine([p(83), p(82.5)])).toBe("82.5 kg · -0.5");
    expect(weightLine([p(80), p(80)])).toBe("80 kg · ±0.0");
  });

  it("next session: the client's next booking that's still on", () => {
    const now = Date.parse("2099-01-01T00:00:00.000Z");
    const later = session({
      id: "later",
      startsAt: "2099-01-09T07:00:00.000Z",
    });
    const sooner = session({
      id: "sooner",
      startsAt: "2099-01-03T07:00:00.000Z",
    });
    const past = session({ id: "past", startsAt: "2098-12-30T07:00:00.000Z" });
    const cancelled = session({
      id: "cancelled",
      startsAt: "2099-01-02T07:00:00.000Z",
      cancelledAt: "2098-12-01T00:00:00.000Z",
    });
    const declined = session({
      id: "declined",
      startsAt: "2099-01-02T08:00:00.000Z",
      attendees: [{ ...session().attendees[0]!, status: "declined" }],
    });
    const someoneElse = session({
      id: "other",
      startsAt: "2099-01-02T09:00:00.000Z",
      attendees: [{ ...session().attendees[0]!, clientId: "c-other" }],
    });
    expect(
      nextSession(
        [later, past, cancelled, declined, someoneElse, sooner],
        CLIENT_ID,
        now,
      )?.id,
    ).toBe("sooner");
    expect(nextSession([past], CLIENT_ID, now)).toBeNull();
    const local = new Date(2099, 0, 1, 7, 5).toISOString();
    expect(nextSessionLine(session({ startsAt: local }))).toBe(
      "Thu 07:05 · Upper B",
    );
    expect(
      nextSessionLine(
        session({ startsAt: local, workout: null, kind: "video" }),
      ),
    ).toBe("Thu 07:05 · Video call");
  });
});

describe("C8 Adherence column", () => {
  it("one line per tracked area, Not tracked, or a dash with no data", () => {
    const { rerender } = render(<AdherenceCell byArea={BOTH} />);
    const cell = screen.getByLabelText("Adherence: Training 3/4, Calories 5/7");
    expect(cell.textContent).toBe("Training 3/4Calories 5/7");
    rerender(<AdherenceCell byArea={{}} />);
    expect(screen.getByText("Not tracked")).toBeTruthy();
    rerender(<AdherenceCell byArea={undefined} />);
    expect(screen.getByText("–")).toBeTruthy();
  });

  const roster: Roster = {
    ...ROSTER,
    data: [
      { ...SAM, adherenceByArea: BOTH },
      {
        ...SAM,
        id: "c-dan",
        name: "Dan Hughes",
        initials: "DH",
        adherenceByArea: {},
      },
    ],
  };

  it("the Clients table shows each client's areas", async () => {
    renderCoach(<ClientsListContainer />, {
      route: "/coach/clients",
      path: "/coach/clients",
      api: fakeApi({ roster: vi.fn().mockResolvedValue(roster) }),
    });
    expect(
      await screen.findByRole("columnheader", { name: "Adherence" }),
    ).toBeTruthy();
    expect(
      screen.getByLabelText("Adherence: Training 3/4, Calories 5/7"),
    ).toBeTruthy();
    expect(screen.getByText("Not tracked")).toBeTruthy();
  });

  it("the expanded row: Next session and Weight, each label apart from its value", async () => {
    const calendar = fakeCalendarApi({
      range: vi.fn().mockResolvedValue({
        from: "x",
        to: "y",
        sessions: [
          session({ startsAt: new Date(2099, 0, 1, 7, 0).toISOString() }),
        ],
        formsDue: [],
        asOf: "z",
      }),
    });
    const api = fakeApi({
      roster: vi.fn().mockResolvedValue(roster),
      clientBodyTrend: vi.fn().mockResolvedValue([
        { date: "2026-11-24", weightKg: 82, bodyFat: null },
        { date: "2026-11-29", weightKg: 82.4, bodyFat: null },
      ]),
    });
    renderCoach(withCalendar(<ClientsListContainer />, calendar), {
      route: "/coach/clients",
      path: "/coach/clients",
      api,
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Show more for Sam Patel" }),
    );
    const area = document.getElementById(`client-row-${CLIENT_ID}`)!;
    // PER-202: the C8a card no longer repeats This week as text lines.
    expect(within(area).queryByText("3 of 4 in the last 7 days")).toBeNull();
    const next = await within(area).findByText("Thu 07:00 · Upper B");
    expect(await within(area).findByText("82.4 kg · +0.4")).toBeTruthy();
    // Label and value are two cells of one spaced row, not one run of text.
    const row = next.closest(".kv")!;
    expect(row.querySelector("span")!.textContent).toBe("Next session");
    expect(row.children).toHaveLength(2);
    expect(api.clientBodyTrend).toHaveBeenCalledWith(CLIENT_ID);
  });

  it("the expanded row says when its lines couldn't load", async () => {
    const calendar = fakeCalendarApi({
      range: vi.fn().mockRejectedValue(new Error("down")),
    });
    renderCoach(withCalendar(<ClientsListContainer />, calendar), {
      route: "/coach/clients",
      path: "/coach/clients",
      api: fakeApi({
        roster: vi.fn().mockResolvedValue(roster),
        clientBodyTrend: vi.fn().mockRejectedValue(new Error("down")),
      }),
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Show more for Dan Hughes" }),
    );
    const area = document.getElementById("client-row-c-dan")!;
    await waitFor(() =>
      expect(within(area).getAllByText("Couldn’t load")).toHaveLength(2),
    );
  });

  it("row lines: loading, nothing booked, no weigh-ins, no data", () => {
    const { rerender } = render(
      <RowFacts nextSession={undefined} weight={undefined} />,
    );
    expect(screen.getAllByText("…")).toHaveLength(2);
    rerender(<RowFacts nextSession={null} weight={null} />);
    expect(screen.getByText("None booked")).toBeTruthy();
    expect(screen.getByText("No weigh-ins this week")).toBeTruthy();
  });
});

describe("C3 This week band", () => {
  const band = (over: Partial<Parameters<typeof ThisWeekBand>[0]> = {}) =>
    render(
      <MemoryRouter>
        <ThisWeekBand
          report={REPORT}
          loading={false}
          error={null}
          offlineAsOf={null}
          settingsHref="/coach/clients/c1/settings"
          {...over}
        />
      </MemoryRouter>,
    );

  it("tracked areas, each with its figure and words", () => {
    band();
    const list = screen.getByRole("list", { name: "This week by area" });
    const cells = within(list).getAllByRole("listitem");
    expect(cells.map((c) => c.textContent)).toEqual([
      "Training4/4On track4 of 4 in the last 7 days",
      "Calories3/6Days within target · 1 not logged",
    ]);
  });

  it("behind and no target", () => {
    band({
      report: {
        asOf: "x",
        training: { ...REPORT.training!, done: 1, state: "behind" },
      },
    });
    expect(screen.getByText("Behind")).toBeTruthy();
    expect(screen.queryByText("Calories")).toBeNull();
    cleanup();
    band({
      report: {
        asOf: "x",
        training: {
          ...REPORT.training!,
          target: null,
          done: 2,
          label: "2 in the last 7 days",
          state: "noTarget",
        },
      },
    });
    expect(screen.getByText("No target")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
  });

  it("nothing tracked points to Settings", () => {
    band({ report: { asOf: "x" } });
    expect(screen.getByText(/Not tracked/)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Settings" }).getAttribute("href"),
    ).toBe("/coach/clients/c1/settings");
  });

  it("loading, error and offline", () => {
    band({ report: null, loading: true });
    expect(screen.getByText("Loading…")).toBeTruthy();
    cleanup();
    band({ report: null, error: "We couldn’t load this week." });
    expect(screen.getByText("We couldn’t load this week.")).toBeTruthy();
    cleanup();
    band({ report: null });
    expect(screen.getByText("Nothing to show yet.")).toBeTruthy();
    cleanup();
    band({ offlineAsOf: "09:14" });
    expect(screen.getByText("Offline · as of 09:14")).toBeTruthy();
    expect(screen.getByText("On track")).toBeTruthy();
  });

  it("leads the client's Overview, read from the adherence route", async () => {
    const api = fakeApi({
      clientAdherence: vi.fn().mockResolvedValue(REPORT),
    });
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: "/coach/clients/:clientId/:tab?",
      api,
    });
    expect(await screen.findByText("On track")).toBeTruthy();
    expect(api.clientAdherence).toHaveBeenCalledWith(CLIENT_ID);
  });

  it("offline: keeps the last figures with their time, or says why it's empty", async () => {
    const api = fakeApi({
      clientAdherence: vi.fn().mockResolvedValue(REPORT),
    });
    const { queryClient } = renderCoach(
      <ThisWeekBandContainer client={SAM} />,
      { route: "/", path: "/", api },
    );
    await screen.findByText("On track");
    setOnline(false);
    expect(await screen.findByText(/^Offline · as of \d\d:\d\d$/)).toBeTruthy();
    cleanup();
    queryClient.clear();
    renderCoach(<ThisWeekBandContainer client={SAM} />, {
      route: "/",
      path: "/",
      api: fakeApi({
        clientAdherence: vi.fn().mockRejectedValue(new Error("offline")),
      }),
    });
    expect(
      await screen.findByText(
        "You’re offline. This week loads when you’re back online.",
      ),
    ).toBeTruthy();
  });

  it("online error", async () => {
    renderCoach(<ThisWeekBandContainer client={SAM} />, {
      route: "/",
      path: "/",
      api: fakeApi({
        clientAdherence: vi.fn().mockRejectedValue(new Error("500")),
      }),
    });
    expect(await screen.findByText("We couldn’t load this week.")).toBeTruthy();
  });
});

describe("C3.2 What Sam ate · 7 days", () => {
  it("one row per day, then the days on target", () => {
    render(<WhatTheyAte clientFirst="Sam" calories={PER_DAY} />);
    expect(
      screen.getByRole("heading", { name: "What Sam ate · 7 days" }),
    ).toBeTruthy();
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      "Mon2,480-20",
      "Tue2,530+30",
      "Wed1,650-750",
      "Thu3,000+600",
      "Fri–Not logged",
      "Sat2,4000",
      "Sun900No target",
    ]);
    // PER-205: the footer strip; an older server has no protein or plan figure.
    const strip = screen.getByLabelText("This week");
    expect(strip.textContent).toBe("3/6On target");
    expect(
      screen.getByText("Each day is measured against Sam’s target that day."),
    ).toBeTruthy();
  });

  it("no counted days yet", () => {
    render(
      <WhatTheyAte
        clientFirst="Sam"
        calories={{ ...PER_DAY, daysCounted: 0, daysOnTarget: 0 }}
      />,
    );
    expect(screen.getByLabelText("This week").textContent).toBe("–On target");
  });

  const tab = (over: Partial<Parameters<typeof NutritionTab>[0]> = {}) =>
    render(
      <NutritionTab
        clientFirst="Sam"
        clientId={CLIENT_ID}
        coachId="coach-1"
        assignments={[]}
        target={null}
        calories="5 of 7 days on target · 1 not logged"
        loggedThisWeek={0}
        selectedId={null}
        menuFor={null}
        confirmRemove={null}
        removing={false}
        offlineAsOf={null}
        error={null}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onShareRecipe={vi.fn()}
        onMenu={vi.fn()}
        onEditPlan={vi.fn()}
        onChangeNote={vi.fn()}
        onAskRemove={vi.fn()}
        onCancelRemove={vi.fn()}
        onConfirmRemove={vi.fn()}
        {...over}
      />,
    );

  it("takes the place of the one-line calories section in the tab", () => {
    tab({ calorieDays: PER_DAY });
    expect(
      screen.getByRole("heading", { name: "What Sam ate · 7 days" }),
    ).toBeTruthy();
    expect(screen.queryByText("Calories · last 7 days")).toBeNull();
  });

  it("an older server without days keeps the one-line section", () => {
    tab({ calorieDays: ADHERENCE.calories });
    expect(screen.getByText("Calories · last 7 days")).toBeTruthy();
    expect(screen.queryByText(/What Sam ate/)).toBeNull();
  });

  it("PER-225 round 2: Food not shared says Not shared, not nothing", async () => {
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/nutrition`,
      path: "/coach/clients/:clientId/:tab?",
      api: fakeApi({
        clientAdherence: vi.fn().mockResolvedValue({
          asOf: "x",
          sharing: {
            workouts: true,
            food: false,
            body: true,
            habits: true,
            photos: true,
            sleep: false,
          },
        }),
      }),
    });
    expect(await screen.findByText("Calories · last 7 days")).toBeTruthy();
    expect(
      screen.getByText(
        "Not shared. Only Sam can change this, from their Coach tab.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/What Sam ate/)).toBeNull();
  });

  it("the Nutrition tab reads the days from the adherence route", async () => {
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/nutrition`,
      path: "/coach/clients/:clientId/:tab?",
      api: fakeApi({
        clientAdherence: vi.fn().mockResolvedValue({
          asOf: "x",
          calories: PER_DAY,
        }),
      }),
    });
    expect(
      await screen.findByRole("heading", { name: "What Sam ate · 7 days" }),
    ).toBeTruthy();
  });
});
