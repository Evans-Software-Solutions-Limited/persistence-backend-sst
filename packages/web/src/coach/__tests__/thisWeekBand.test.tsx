import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { ClientAdherence, ClientWeek } from "../api/types";
import { ThisWeekBand, ThisWeekBandContainer } from "../clients/Adherence";
import { bandCells } from "../lib/adherence";
import { ROSTER, fakeApi, renderCoach } from "./helpers";

/**
 * PER-222 (canvas C10f): the This week band's five cells on the coach web —
 * Training, Weekly check-in, Forms, Calories, Messages — each with a figure,
 * a pill in words and an icon, and a line. Every value is the server's
 * (`week` on the 7-day adherence route); training and calories stay per
 * area, never blended.
 */

afterEach(() => cleanup());

// Local times, so the day and clock labels don't depend on the machine's zone.
const at = (d: number, h: number, m = 0) =>
  new Date(2026, 10, d, h, m).toISOString();
/** Monday 30 Nov 2026, 10:00. */
const NOW = new Date(2026, 10, 30, 10, 0).getTime();

const WEEK: ClientWeek = {
  nextWorkout: "Upper B",
  checkIn: {
    state: "done",
    formTitle: "Weekly check-in",
    sentAt: at(29, 9),
    dueAt: at(30, 9),
    submittedAt: at(29, 10, 14),
    late: false,
    reviewed: false,
  },
  forms: {
    outstanding: 1,
    newest: { title: "Progress review", sentAt: at(28, 9) },
  },
  messages: { waiting: 0, oldestAt: null },
  caloriesOnTrack: true,
};

const REPORT: ClientAdherence = {
  asOf: at(30, 10),
  training: {
    from: "2026-11-24",
    to: "2026-11-30",
    target: 4,
    done: 3,
    label: "3 of 4 in the last 7 days",
    state: "behind",
  },
  calories: {
    from: "2026-11-23",
    to: "2026-11-29",
    daysOnTarget: 5,
    daysCounted: 6,
    daysNotLogged: 0,
  },
  week: WEEK,
};

const band = (report: ClientAdherence | null = REPORT) =>
  render(
    <MemoryRouter>
      <ThisWeekBand
        report={report}
        loading={false}
        error={null}
        offlineAsOf={null}
        settingsHref="/coach/clients/c1/settings"
        now={NOW}
      />
    </MemoryRouter>,
  );

const cellTexts = () =>
  within(screen.getByRole("list", { name: "This week by area" }))
    .getAllByRole("listitem")
    .map((c) => c.textContent);

describe("C10f This week band", () => {
  it("shows the five canvas cells in order, with the canvas copy", () => {
    band();
    expect(cellTexts()).toEqual([
      "Training3/4BehindNext: Upper B",
      "Weekly check-inDoneOn timeSun 10:14 · to review",
      "Forms1OutstandingProgress review · sent Sat",
      "Calories5/6On trackDays within target",
      "Messages0Up to dateNothing waiting",
    ]);
  });

  it("leads with no visible heading, but stays named for screen readers", () => {
    const { container } = band();
    const heading = screen.getByRole("heading", { name: "This week" });
    expect(heading.className).toBe("sr-only");
    expect(
      container
        .querySelector('[data-slot="this-week"]')!
        .getAttribute("aria-labelledby"),
    ).toBe(heading.id);
  });

  it("draws each pill with words and an icon: a tick when fine, a clock when not", () => {
    const { container } = band();
    const pill = (cell: string) =>
      container.querySelector(`[data-cell="${cell}"] .pl`)!;
    expect(pill("check-in").className).toBe("pl ok");
    expect(pill("check-in").querySelector("path")!.getAttribute("d")).toBe(
      "M20 6 9 17l-5-5",
    );
    expect(pill("forms").className).toBe("pl warn");
    expect(pill("forms").querySelector("circle")).toBeTruthy();
    // The figure's "/4" is the smaller, muted part.
    expect(
      container.querySelector('[data-cell="training"] .wk-of')!.textContent,
    ).toBe("/4");
    // One column per cell.
    expect(
      (screen.getByRole("list") as HTMLElement).style.gridTemplateColumns,
    ).toBe("repeat(5, minmax(0, 1fr))");
  });

  it("never shows a blended adherence score", () => {
    band();
    expect(screen.queryByText(/Adherence/)).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it("an older server (no week) keeps Training and Calories only, as before", () => {
    band({ ...REPORT, week: undefined });
    expect(cellTexts()).toEqual([
      "Training3/4Behind3 of 4 in the last 7 days",
      "Calories5/6Days within target",
    ]);
  });

  it("untracked areas stay out; the week's cells still show", () => {
    band({ asOf: "x", week: { ...WEEK, messages: null } });
    expect(cellTexts()).toEqual([
      "Weekly check-inDoneOn timeSun 10:14 · to review",
      "Forms1OutstandingProgress review · sent Sat",
    ]);
  });
});

describe("bandCells: each state's words", () => {
  const cell = (week: Partial<ClientWeek>, key: string, r = REPORT) =>
    bandCells({ ...r, week: { ...WEEK, ...week } }, NOW).find(
      (c) => c.key === key,
    )!;

  it("weekly check-in: late, reviewed, waiting, missed, none", () => {
    expect(
      cell(
        { checkIn: { ...WEEK.checkIn!, late: true, reviewed: true } },
        "check-in",
      ),
    ).toMatchObject({
      value: "Done",
      status: { text: "Late", tone: "warn" },
      sub: "Sun 10:14 · reviewed",
    });
    expect(
      cell(
        {
          checkIn: {
            ...WEEK.checkIn!,
            state: "waiting",
            submittedAt: null,
            dueAt: at(30, 18),
          },
        },
        "check-in",
      ),
    ).toMatchObject({
      value: "Sent",
      status: { text: "Not yet", tone: "idle" },
      sub: "Due Mon 18:00",
    });
    expect(
      cell(
        {
          checkIn: {
            ...WEEK.checkIn!,
            state: "waiting",
            submittedAt: null,
            dueAt: null,
          },
        },
        "check-in",
      ).sub,
    ).toBe("Sent Sun");
    expect(
      cell(
        {
          checkIn: {
            ...WEEK.checkIn!,
            state: "missed",
            submittedAt: null,
            dueAt: at(30, 9),
          },
        },
        "check-in",
      ),
    ).toMatchObject({
      value: "Missed",
      status: { text: "Overdue", tone: "warn" },
      sub: "Was due Mon 09:00",
    });
    expect(
      cell(
        {
          checkIn: {
            ...WEEK.checkIn!,
            state: "missed",
            submittedAt: null,
            dueAt: null,
          },
        },
        "check-in",
      ).sub,
    ).toBe("Sent Sun");
    expect(cell({ checkIn: null }, "check-in")).toEqual({
      key: "check-in",
      area: "Weekly check-in",
      value: "–",
      sub: "None sent this week",
    });
  });

  it("forms: several outstanding (an older one with its date), and none", () => {
    expect(
      cell(
        {
          forms: {
            outstanding: 3,
            newest: { title: "Intake", sentAt: at(20, 9) },
          },
        },
        "forms",
      ),
    ).toMatchObject({ value: "3", sub: "Intake +2 · sent Fri 20 Nov" });
    expect(cell({ forms: { outstanding: 0, newest: null } }, "forms")).toEqual({
      key: "forms",
      area: "Forms",
      value: "0",
      status: { text: "All done", tone: "ok" },
      sub: "Nothing outstanding",
    });
  });

  it("messages: waiting since the oldest", () => {
    expect(
      cell({ messages: { waiting: 2, oldestAt: at(29, 21, 5) } }, "messages"),
    ).toMatchObject({
      value: "2",
      status: { text: "To reply", tone: "warn" },
      sub: "Waiting since Sun 21:05",
    });
  });

  it("calories: behind, no verdict, and no counted days", () => {
    expect(cell({ caloriesOnTrack: false }, "calories").status).toEqual({
      text: "Behind",
      tone: "warn",
    });
    expect(cell({ caloriesOnTrack: null }, "calories").status).toBeUndefined();
    const none = cell({}, "calories", {
      ...REPORT,
      calories: { ...REPORT.calories!, daysCounted: 0, daysOnTarget: 0 },
    });
    expect(none).toMatchObject({ value: "–", of: undefined });
  });

  it("training: no target, and no Next", () => {
    const t = cell({ nextWorkout: null }, "training", {
      ...REPORT,
      training: {
        ...REPORT.training!,
        target: null,
        done: 2,
        label: "2 in the last 7 days",
        state: "noTarget",
      },
    });
    expect(t).toMatchObject({
      value: "2",
      of: undefined,
      status: { text: "No target", tone: "idle" },
      sub: "2 in the last 7 days",
    });
  });
});

describe("the band on a client's Overview", () => {
  it("reads the week from the 7-day adherence route", async () => {
    const api = fakeApi({
      clientAdherence: vi.fn().mockResolvedValue(REPORT),
    });
    renderCoach(<ThisWeekBandContainer client={ROSTER.data[0]!} />, {
      route: "/",
      path: "/",
      api,
    });
    expect(await screen.findByText("Weekly check-in")).toBeTruthy();
    expect(screen.getByText("Up to date")).toBeTruthy();
    expect(screen.getByText("Next: Upper B")).toBeTruthy();
  });
});
