import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { RosterClient, Roster } from "../api/types";
import type { TrainingWeek } from "../clients/sections/types";
import { ClientsListContainer } from "../clients/ClientsListContainer";
import { RowWeek } from "../clients/RowWeek";
import { rowWeekDays } from "../clients/weekDays";
import {
  areaTones,
  checkInLine,
  endingSoon,
  filterCounts,
  hasNoProgramme,
  needsAttention,
  programmeLines,
  seatsEyebrow,
  visibleClients,
} from "../clients/roster";
import {
  CLIENT_ID,
  ROSTER,
  fakeApi,
  fakeSectionsApi,
  renderCoach,
} from "./helpers";

/** PER-202 / PER-226: the coach web Clients table matches C8a. */

// Friday 4 Dec 2026, midday local time.
const NOW = new Date(2026, 11, 4, 12, 0).getTime();
const iso = (y: number, m: number, d: number, h = 9) =>
  new Date(y, m - 1, d, h, 0).toISOString();

function client(over: Partial<RosterClient>): RosterClient {
  return {
    id: "c",
    name: "Client",
    initials: "CL",
    avatarUrl: null,
    status: "active",
    programLabel: null,
    lastSeenAt: null,
    adherenceByArea: {},
    checkIn: null,
    programmes: [],
    delivery: "online",
    ...over,
  };
}

const TRAINING_MET = {
  from: "2026-11-28",
  to: "2026-12-04",
  target: 4,
  done: 4,
  label: "4 of 4 in the last 7 days",
  state: "met" as const,
};
const TRAINING_BEHIND = {
  ...TRAINING_MET,
  done: 1,
  target: 3,
  label: "1 of 3 in the last 7 days",
  state: "behind" as const,
};
const calories = (on: number, counted: number) => ({
  daysOnTarget: on,
  daysCounted: counted,
  daysNotLogged: 0,
});

const SAM = client({
  id: CLIENT_ID,
  name: "Sam Patel",
  initials: "SP",
  programmes: [
    { name: "Lean bulk", week: 6, weeks: 12, endDate: "2027-01-14" },
    { name: "Mobility", week: 2, weeks: 4, endDate: null },
  ],
  checkIn: { state: "toReview", at: iso(2026, 11, 29) },
  adherenceByArea: { training: TRAINING_MET, calories: calories(6, 7) },
  delivery: "in_person",
});
const PRIYA = client({
  id: "c-priya",
  name: "Priya Shah",
  initials: "PS",
  programmes: [
    { name: "Fat loss", week: 3, weeks: 10, endDate: "2026-12-10" },
    { name: "Knee rehab", week: 1, weeks: 6, endDate: null },
    { name: "Core", week: 1, weeks: null, endDate: null },
  ],
  checkIn: { state: "reviewed", at: iso(2026, 11, 20) },
  adherenceByArea: { training: TRAINING_MET, calories: calories(4, 7) },
});
const JADE = client({
  id: "c-jade",
  name: "Jade Moss",
  initials: "JM",
  programmes: [{ name: "Return to running", week: 2, weeks: 6, endDate: null }],
  checkIn: { state: "overdue", at: iso(2026, 12, 1, 8) },
  adherenceByArea: { training: TRAINING_BEHIND },
});
// No initials from the server: the row makes them from the name.
const DAN = client({ id: "c-dan", name: "Dan Hughes", initials: "" });

const ROSTER_C8A: Roster = {
  data: [
    SAM,
    PRIYA,
    JADE,
    DAN,
    client({ id: "c-pending", name: "Pending Pat", status: "pending" }),
  ],
  invited: ROSTER.invited,
  seatLimit: 20,
};

describe("roster helpers (C8a)", () => {
  it("the seats eyebrow, with and without a cap", () => {
    expect(seatsEyebrow(14, 20)).toBe("14 of 20 seats");
    expect(seatsEyebrow(3, null)).toBe("3 active");
    expect(seatsEyebrow(3, undefined)).toBe("3 active");
  });

  it("programme lines: every live programme; an older server's label; none", () => {
    expect(programmeLines(PRIYA)).toEqual([
      "Fat loss · wk 3/10",
      "Knee rehab · wk 1/6",
      "Core · wk 1",
    ]);
    const legacy = client({
      programmes: undefined,
      programLabel: "Lean bulk · Wk 6 / 12",
    });
    expect(programmeLines(legacy)).toEqual(["Lean bulk · Wk 6 / 12"]);
    expect(hasNoProgramme(legacy)).toBe(false);
    expect(programmeLines(client({ programmes: undefined }))).toEqual([]);
    expect(hasNoProgramme(client({ programmes: undefined }))).toBe(true);
    expect(hasNoProgramme(DAN)).toBe(true);
  });

  it("the check-in line: today, a weekday, a date, overdue and reviewed", () => {
    expect(checkInLine(null, NOW)).toBeNull();
    expect(
      checkInLine({ state: "toReview", at: iso(2026, 12, 4, 8) }, NOW),
    ).toEqual({ day: "Today", text: "to review", tone: "review" });
    expect(checkInLine(SAM.checkIn, NOW)).toEqual({
      day: "Sun",
      text: "to review",
      tone: "review",
    });
    expect(checkInLine(PRIYA.checkIn, NOW)).toEqual({
      day: "20 Nov",
      text: "reviewed",
      tone: "reviewed",
    });
    expect(checkInLine(JADE.checkIn, NOW)).toEqual({
      day: "",
      text: "Overdue 3 d",
      tone: "overdue",
    });
    expect(
      checkInLine({ state: "overdue", at: iso(2026, 12, 4, 8) }, NOW)?.text,
    ).toBe("Overdue");
  });

  it("need attention: training behind or an overdue check-in; old servers by band", () => {
    expect(needsAttention(JADE)).toBe(true);
    expect(
      needsAttention(
        client({ checkIn: { state: "overdue", at: iso(2026, 12, 1) } }),
      ),
    ).toBe(true);
    expect(needsAttention(SAM)).toBe(false);
    expect(
      needsAttention(client({ adherenceByArea: undefined, band: "atRisk" })),
    ).toBe(true);
    expect(
      needsAttention(client({ adherenceByArea: null, band: "crisis" })),
    ).toBe(true);
    expect(
      needsAttention(client({ adherenceByArea: null, band: "strong" })),
    ).toBe(false);
  });

  it("ending soon: any live programme ending within 14 days; old servers by end date", () => {
    expect(endingSoon(PRIYA, NOW)).toBe(true);
    expect(endingSoon(SAM, NOW)).toBe(false);
    expect(
      endingSoon(
        client({
          programmes: [
            { name: "Done", week: 4, weeks: 4, endDate: "2026-12-01" },
          ],
        }),
        NOW,
      ),
    ).toBe(false);
    expect(
      endingSoon(
        client({ programmes: undefined, programEndDate: "2026-12-18" }),
        NOW,
      ),
    ).toBe(true);
    expect(endingSoon(client({ programmes: undefined }), NOW)).toBe(false);
  });

  it("chip counts, and search plus a chip, sorted by name either way", () => {
    const active = [SAM, PRIYA, JADE, DAN];
    expect(filterCounts(active, NOW)).toEqual({
      all: 4,
      attention: 1,
      toReview: 1,
      noProgramme: 1,
      ending: 1,
      inPerson: 1,
      online: 3,
    });
    const names = (cs: RosterClient[]) => cs.map((c) => c.name);
    expect(names(visibleClients(active, "all", "", "asc", NOW))).toEqual([
      "Dan Hughes",
      "Jade Moss",
      "Priya Shah",
      "Sam Patel",
    ]);
    expect(names(visibleClients(active, "all", "", "desc", NOW))[0]).toBe(
      "Sam Patel",
    );
    expect(
      names(visibleClients(active, "online", " SHAH ", "asc", NOW)),
    ).toEqual(["Priya Shah"]);
    expect(visibleClients(active, "inPerson", "priya", "asc", NOW)).toEqual([]);
  });

  it("area tones: each area on its own, never blended", () => {
    expect(areaTones(SAM.adherenceByArea)).toEqual({
      Training: "met",
      Calories: "met",
    });
    expect(areaTones(PRIYA.adherenceByArea)).toEqual({
      Training: "met",
      Calories: "behind",
    });
    expect(areaTones(JADE.adherenceByArea)).toEqual({
      Training: "behind",
      Calories: null,
    });
    expect(
      areaTones({
        training: { ...TRAINING_MET, target: null, state: "noTarget" },
        calories: calories(0, 0),
      }),
    ).toEqual({ Training: null, Calories: null });
    expect(areaTones(null)).toEqual({ Training: null, Calories: null });
  });
});

describe("Clients table (C8a)", () => {
  const open = (roster: Roster = ROSTER_C8A, sections = fakeSectionsApi()) =>
    renderCoach(<ClientsListContainer />, {
      route: "/coach/clients",
      path: "/coach/clients",
      api: fakeApi({ roster: vi.fn().mockResolvedValue(roster) }),
      sections,
    });

  const rowNames = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((r) => r.querySelector("a.who")?.textContent ?? r.textContent);

  it("eyebrow, chips with counts, columns, and rows sorted by client", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    try {
      open();
      expect(await screen.findByText("4 of 20 seats")).toBeTruthy();
      const chips = screen.getByRole("group", { name: "Filter clients" });
      expect(
        within(chips)
          .getAllByRole("button")
          .map((b) => b.textContent),
      ).toEqual([
        "All4",
        "Need attention1",
        "To review1",
        "No programme1",
        "Ending soon1",
        "In person1",
        "Online3",
      ]);
      expect(
        screen.getAllByRole("columnheader").map((h) => h.textContent),
      ).toEqual([
        "Client ↑",
        "Programmes",
        "Check-in",
        "Active",
        "Adherence",
        "More",
      ]);
      expect(rowNames()).toEqual([
        "DHDan Hughes",
        "JMJade Moss",
        "PSPriya Shah",
        "SPSam Patel",
      ]);
      // Up to two programme lines, then "+N".
      expect(screen.getByText("Fat loss · wk 3/10")).toBeTruthy();
      expect(screen.getByText(/Knee rehab · wk 1\/6/)).toBeTruthy();
      expect(screen.getByLabelText("and 1 more").textContent).toBe(" +1");
      expect(screen.queryByText(/Core · wk 1/)).toBeNull();
      expect(
        within(screen.getByRole("table")).getByText("No programme"),
      ).toBeTruthy();
      // The check-in column: violet to review, red overdue.
      expect(screen.getByText("Sun · to review").dataset.tone).toBe("review");
      expect(screen.getByText("Overdue 3 d").dataset.tone).toBe("overdue");
      expect(screen.getByText("20 Nov · reviewed").dataset.tone).toBe(
        "reviewed",
      );
      // Adherence: each area coloured on its own.
      const priya = screen.getByLabelText(
        "Adherence: Training 4/4, Calories 4/7",
      );
      const [t, c] = Array.from(priya.querySelectorAll("b"));
      expect(t!.dataset.tone).toBe("met");
      expect(c!.dataset.tone).toBe("behind");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sorting, chips and search narrow the rows; nothing matching says so", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    try {
      open();
      const sort = await screen.findByRole("button", { name: /Client/ });
      fireEvent.click(sort);
      expect(sort.textContent).toBe("Client ↓");
      expect(
        screen
          .getByRole("columnheader", { name: /Client/ })
          .getAttribute("aria-sort"),
      ).toBe("descending");
      expect(rowNames()[0]).toBe("SPSam Patel");
      fireEvent.click(sort);
      expect(sort.textContent).toBe("Client ↑");

      const attention = screen.getByRole("button", { name: /Need attention/ });
      fireEvent.click(attention);
      expect(attention.getAttribute("aria-pressed")).toBe("true");
      expect(rowNames()).toEqual(["JMJade Moss"]);

      fireEvent.click(screen.getByRole("button", { name: /^All/ }));
      fireEvent.change(screen.getByLabelText("Search clients"), {
        target: { value: "pri" },
      });
      expect(rowNames()).toEqual(["PSPriya Shah"]);
      // Search doesn't change the chip counts.
      expect(screen.getByRole("button", { name: /^All/ }).textContent).toBe(
        "All4",
      );

      fireEvent.click(screen.getByRole("button", { name: /In person/ }));
      expect(screen.getByText("No clients match.")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("no active clients: no search or chips, just the empty line", async () => {
    open({ data: [], invited: [], seatLimit: 20 });
    expect(await screen.findByText("0 of 20 seats")).toBeTruthy();
    expect(screen.queryByLabelText("Search clients")).toBeNull();
    expect(screen.queryByRole("group", { name: "Filter clients" })).toBeNull();
    expect(screen.getByText(/No active clients yet/)).toBeTruthy();
  });

  it("the expanded card: THIS WEEK's circles from the training week", async () => {
    const sections = fakeSectionsApi({
      trainingWeek: vi.fn().mockResolvedValue(WEEK),
    });
    open(ROSTER_C8A, sections);
    fireEvent.click(
      await screen.findByRole("button", { name: "Show more for Sam Patel" }),
    );
    const area = document.getElementById(`client-row-${CLIENT_ID}`)!;
    expect(
      await within(area).findByLabelText("Mon: Upper A, trained"),
    ).toBeTruthy();
    expect(
      within(area).getByLabelText("Tue: Lower A +1, trained, new record"),
    ).toBeTruthy();
    expect(within(area).getByLabelText("Wed: rest")).toBeTruthy();
    expect(within(area).getByLabelText("Sat: to come")).toBeTruthy();
    expect(sections.trainingWeek).toHaveBeenCalledWith(CLIENT_ID);
    expect(within(area).getByRole("link", { name: "Open Sam" })).toBeTruthy();
  });

  it("the expanded card says when this week couldn't load", async () => {
    open(
      ROSTER_C8A,
      fakeSectionsApi({
        trainingWeek: vi.fn().mockRejectedValue(new Error("down")),
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Show more for Sam Patel" }),
    );
    expect(await screen.findByText("Couldn’t load this week.")).toBeTruthy();
  });
});

// The client's today: Friday 4 Dec 2026.
const WEEK: TrainingWeek = {
  timezone: "Europe/London",
  from: "2026-11-28",
  to: "2026-12-04",
  days: [
    { date: "2026-11-28", sessions: [{ id: "s0", name: "Old" }], record: null },
    { date: "2026-11-29", sessions: [], record: null },
    {
      date: "2026-11-30",
      sessions: [{ id: "s1", name: "Upper A" }],
      record: null,
    },
    {
      date: "2026-12-01",
      sessions: [
        { id: "s2", name: "Lower A" },
        { id: "s3", name: "Run" },
      ],
      record: { exerciseName: "Squat", recordType: "weight", value: 142.5 },
    },
    { date: "2026-12-02", sessions: [], record: null },
    {
      date: "2026-12-03",
      sessions: [{ id: "s4", name: "Upper B" }],
      record: null,
    },
    { date: "2026-12-04", sessions: [], record: null },
  ],
  sessions: [],
  totals: { workouts: 4, durationSeconds: 0, volumeKg: 0, sets: 0 },
  prs: 1,
  sessionsTarget: 4,
  asOf: "2026-12-04T12:00:00.000Z",
} as unknown as TrainingWeek;

describe("THIS WEEK strip (C8a)", () => {
  it("Monday to Sunday of the client's week; days to come are blank", () => {
    expect(rowWeekDays(WEEK).map((d) => [d.day, d.state, d.label])).toEqual([
      ["Mon", "done", "Upper A"],
      ["Tue", "record", "Lower A +1"],
      ["Wed", "rest", "Rest"],
      ["Thu", "done", "Upper B"],
      ["Fri", "rest", "Rest"],
      ["Sat", "upcoming", ""],
      ["Sun", "upcoming", ""],
    ]);
  });

  it("on a Sunday the whole week is past; loading shows a line", () => {
    const sunday = { ...WEEK, to: "2026-12-06" } as TrainingWeek;
    const days = rowWeekDays(sunday);
    expect(days[0]!.date).toBe("2026-11-30");
    expect(days.every((d) => d.state !== "upcoming")).toBe(true);
    render(<RowWeek days={null} />);
    expect(screen.getByText("Loading…")).toBeTruthy();
  });
});
