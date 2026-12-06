import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { ClientPage } from "../clients/ClientPage";
import { ClientTabsApiContext, type ClientTabsApi } from "../clients/tabs/api";
import type {
  HabitsMonth,
  Measurement,
  NotesTimeline,
} from "../clients/tabs/types";
import {
  CLIENT_ID,
  apiError,
  fakeApi,
  fakeSectionsApi,
  renderCoach,
  setOnline,
  settings,
} from "./helpers";

/**
 * PER-218: the client Body (C3.5a), Habits (C3.5c) and Notes (C3.8a) tabs
 * on the web, through the client page: data, empty, switched off, refused,
 * failed, and each form's checks and saves.
 */

const PATH = "/coach/clients/:clientId/:tab?";

afterEach(() => {
  cleanup();
  setOnline(true);
});

function measurement(over: Partial<Measurement>): Measurement {
  return {
    id: Math.random().toString(36).slice(2),
    measuredAt: null,
    weightKg: null,
    bodyFatPercentage: null,
    chestCm: null,
    waistCm: null,
    hipsCm: null,
    leftArmCm: null,
    rightArmCm: null,
    leftThighCm: null,
    rightThighCm: null,
    ...over,
  };
}

const MEASUREMENTS: Measurement[] = [
  measurement({
    id: "m3",
    measuredAt: "2026-10-26T08:00:00.000Z",
    weightKg: "82.4",
    bodyFatPercentage: "14.5",
    waistCm: "82",
    leftArmCm: "37",
    rightArmCm: "38",
  }),
  measurement({
    id: "m2",
    measuredAt: "2026-10-20T08:00:00.000Z",
    weightKg: "82.0",
    bodyFatPercentage: "14.6",
    waistCm: "82",
    leftArmCm: "37",
  }),
  measurement({
    id: "m1",
    measuredAt: "2026-09-16T08:00:00.000Z",
    weightKg: "80.2",
    bodyFatPercentage: "15.2",
    waistCm: "83",
    leftArmCm: "36",
  }),
];

const TREND = [
  { date: "2026-09-16", weightKg: 80.2, bodyFat: 15.2 },
  { date: "2026-09-23", weightKg: 80.6, bodyFat: null },
  { date: "2026-10-20", weightKg: 82.0, bodyFat: 14.6 },
  { date: "2026-10-26", weightKg: 82.4, bodyFat: 14.5 },
];

const days = (pattern: string) => pattern.split("").map((c) => c === "1");

const HABITS: HabitsMonth = {
  from: "2026-09-29",
  to: "2026-10-26",
  habits: [
    {
      goalId: "g-steps",
      category: "steps",
      label: "Steps",
      targetValue: 8000,
      unit: "steps",
      period: "daily",
      setByYou: true,
      daysDone: 26,
      days: days("1111111111111111111111110011"),
    },
    {
      goalId: "g-water",
      category: "water",
      label: "Water",
      targetValue: 3,
      unit: "l",
      period: "daily",
      setByYou: false,
      daysDone: 28,
      days: days("1111111111111111111111111111"),
    },
  ],
  asOf: "2026-10-26T12:00:00.000Z",
};

const TIMELINE: NotesTimeline = {
  entries: [
    {
      id: "s1",
      kind: "session",
      at: "2026-10-21T07:00:00.000Z",
      text: "Studio A · Lower A · great depth",
    },
    {
      id: "b1",
      kind: "brief",
      at: "2026-10-20T09:00:00.000Z",
      text: "Week 6 focus: squat top set +2.5 kg",
    },
    {
      id: "n1",
      kind: "private",
      at: "2026-10-14T09:00:00.000Z",
      text: "Left knee: no deep lunges.",
    },
    {
      id: "n2",
      kind: "private",
      at: "2026-08-04T09:00:00.000Z",
      text: "Prefers 07:00 sessions.",
    },
  ],
  asOf: "2026-10-26T12:00:00.000Z",
};

type FakeTabsApi = { [K in keyof ClientTabsApi]: ReturnType<typeof vi.fn> };

function fakeTabsApi(over: Partial<FakeTabsApi> = {}): FakeTabsApi {
  return {
    measurements: vi.fn().mockResolvedValue(MEASUREMENTS),
    logMeasurement: vi.fn().mockResolvedValue(measurement({ id: "new" })),
    bodyTrend: vi.fn().mockResolvedValue(TREND),
    habitsMonth: vi.fn().mockResolvedValue(HABITS),
    setHabit: vi.fn().mockResolvedValue({}),
    notesTimeline: vi.fn().mockResolvedValue(TIMELINE),
    addNote: vi.fn().mockResolvedValue({}),
    sendBrief: vi.fn().mockResolvedValue({}),
    ...over,
  };
}

const GOAL = {
  goal: {
    id: "goal-1",
    title: "Lean bulk",
    targetDate: "2027-01-31",
    weight: { startKg: 80.2, nowKg: 82.4, targetKg: 84 },
  },
  prs: [],
  notes: [],
};

function open(
  tab: "body" | "habits" | "notes",
  opts: {
    tabs?: FakeTabsApi;
    api?: ReturnType<typeof fakeApi>;
    sections?: ReturnType<typeof fakeSectionsApi>;
  } = {},
) {
  const tabs = opts.tabs ?? fakeTabsApi();
  const utils = renderCoach(
    <ClientTabsApiContext.Provider value={tabs as unknown as ClientTabsApi}>
      <ClientPage />
    </ClientTabsApiContext.Provider>,
    {
      route: `/coach/clients/${CLIENT_ID}/${tab}`,
      path: PATH,
      api: opts.api ?? fakeApi(),
      sections:
        opts.sections ??
        fakeSectionsApi({ clientDetail: vi.fn().mockResolvedValue(GOAL) }),
    },
  );
  return { ...utils, tabs };
}

describe("Body tab (C3.5a)", () => {
  it("is a live tab with the weight, its chart and figures, and every measurement", async () => {
    const { container } = open("body");
    expect(
      (await screen.findByRole("tab", { name: "Body" })).getAttribute(
        "aria-selected",
      ),
    ).toBe("true");
    expect(await screen.findByLabelText("82.4 kg")).toBeTruthy();
    // 82.0 on 20 Oct → 82.4 on 26 Oct; on pace for 84 kg by January.
    expect(screen.getByText("+0.4 this week · on pace")).toBeTruthy();
    expect(
      screen.getByRole("img", {
        name: "Weight from 80.2 kg on 16 Sep to 82.4 kg on 26 Oct, target 84 kg",
      }),
    ).toBeTruthy();
    expect(screen.getByText("Target 84")).toBeTruthy();
    const strip = container.querySelector(".body-strip") as HTMLElement;
    expect(within(strip).getByText("Start · 16 Sep")).toBeTruthy();
    expect(within(strip).getByText("Target · Jan")).toBeTruthy();
    // Weigh-ins in 4 Monday-to-Sunday weeks: Wed 16 Sep, Wed 23 Sep,
    // Tue 20 Oct and Mon 26 Oct (a new week).
    expect(within(strip).getByText("Logged weekly")).toBeTruthy();
    expect(strip.textContent).toContain("4wk");

    expect(
      await screen.findByRole("heading", { name: "Measurements · 26 Oct" }),
    ).toBeTruthy();
    const table = screen.getByRole("table");
    const row = (name: string) =>
      within(table)
        .getByRole("rowheader", { name })
        .closest("tr") as HTMLElement;
    expect(
      within(row("Weight"))
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["82.4 kg", "+0.4", "80.2"]);
    expect(
      within(row("Body fat"))
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["14.5 %", "−0.1", "15.2"]);
    expect(
      within(row("Waist"))
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["82 cm", "0", "83"]);
    // Arm is the mean of the sides measured.
    expect(
      within(row("Arm"))
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["37.5 cm", "+0.5", "36"]);
    // A gain is green; a loss and no change are muted.
    expect(within(row("Weight")).getAllByRole("cell")[1]!.dataset.tone).toBe(
      "up",
    );
    expect(
      within(row("Body fat")).getAllByRole("cell")[1]!.dataset.tone,
    ).toBeUndefined();
    // Never measured: no row.
    expect(
      within(table).queryByRole("rowheader", { name: "Chest" }),
    ).toBeNull();
    expect(
      screen.getByText(
        "Logged by you shows as “by Ellie” in Sam’s history (audited).",
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "History" }));
    const history = screen.getByRole("list", { name: "Measurement history" });
    expect(within(history).getAllByRole("listitem")).toHaveLength(3);
    expect(history.textContent).toContain(
      "Weight 82.4 kg · Body fat 14.5 % · Waist 82 cm · Left arm 37 cm · Right arm 38 cm",
    );
    fireEvent.click(screen.getByRole("button", { name: "Hide history" }));
    expect(
      screen.queryByRole("list", { name: "Measurement history" }),
    ).toBeNull();
  });

  it("says when there are no weigh-ins or measurements yet", async () => {
    open("body", {
      tabs: fakeTabsApi({
        measurements: vi.fn().mockResolvedValue([]),
        bodyTrend: vi.fn().mockResolvedValue([]),
      }),
      sections: fakeSectionsApi(),
    });
    expect(await screen.findByText("No weigh-ins from Sam yet.")).toBeTruthy();
    expect(
      await screen.findByText("No measurements from Sam yet."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "History" })).toBeNull();
    // A coach can still log the first one.
    expect(
      screen.getByRole("button", { name: "Log weight for Sam" }),
    ).toBeTruthy();
  });

  it("a failed read says so and retries", async () => {
    const measurements = vi
      .fn()
      .mockRejectedValueOnce(apiError(403, { message: "refused" }))
      .mockResolvedValue(MEASUREMENTS);
    open("body", {
      tabs: fakeTabsApi({
        measurements,
        bodyTrend: vi.fn().mockRejectedValue(apiError(0, null, true)),
      }),
    });
    expect(
      await screen.findByText(/We couldn't load Sam's measurements\./),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /You're offline\. Sam's weight will show when you're back online\./,
      ),
    ).toBeTruthy();
    const retry = screen.getAllByRole("button", { name: "Retry" })[1]!;
    fireEvent.click(retry);
    expect(
      await screen.findByRole("heading", { name: "Measurements · 26 Oct" }),
    ).toBeTruthy();
  });

  it("Log weight checks the number, saves it for the client and refreshes", async () => {
    const { tabs } = open("body");
    fireEvent.click(
      await screen.findByRole("button", { name: "Log weight for Sam" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Log weight for Sam" });
    // Only the weight is asked for.
    expect(within(dialog).getAllByRole("textbox")).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Enter a weight.")).toBeTruthy();
    const input = within(dialog).getByLabelText("Weight (kg)");
    fireEvent.change(input, { target: { value: "8" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await within(dialog).findByText("Weight: enter 20–400 kg."),
    ).toBeTruthy();
    expect(tabs.logMeasurement).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: " 82.6 " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(tabs.logMeasurement).toHaveBeenCalledWith(CLIENT_ID, {
        weightKg: 82.6,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(tabs.measurements).toHaveBeenCalledTimes(2));
    expect(tabs.bodyTrend).toHaveBeenCalledTimes(2);
  });

  it("Add measurement takes any field; the server's 422 lands on it, other failures in a banner", async () => {
    const logMeasurement = vi
      .fn()
      .mockRejectedValueOnce(
        apiError(422, {
          type: "validation",
          validation: [{ path: "/waistCm", message: "Expected number" }],
        }),
      )
      .mockRejectedValueOnce(apiError(0, null, true))
      .mockResolvedValue(measurement({ id: "new" }));
    const { tabs } = open("body", { tabs: fakeTabsApi({ logMeasurement }) });
    fireEvent.click(
      await screen.findByRole("button", { name: "Add measurement" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Add measurement" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await within(dialog).findByText("Enter at least one measurement."),
    ).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Waist (cm)"), {
      target: { value: "81.5" },
    });
    fireEvent.change(within(dialog).getByLabelText("Left arm (cm)"), {
      target: { value: "38" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Check the waist.")).toBeTruthy();
    expect(logMeasurement).toHaveBeenLastCalledWith(CLIENT_ID, {
      waistCm: 81.5,
      leftArmCm: 38,
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await within(dialog).findByText(
        "You're offline. Try again when you're back online.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(tabs.logMeasurement).toHaveBeenCalledTimes(3);
  });

  it("Cancel closes the dialog without saving", async () => {
    const { tabs } = open("body");
    fireEvent.click(
      await screen.findByRole("button", { name: "Add measurement" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(tabs.logMeasurement).not.toHaveBeenCalled();
  });
});

describe("Habits tab (C3.5c)", () => {
  it("shows each habit's 4 weeks, This week and who set each habit", async () => {
    const { container, tabs } = open("habits");
    expect(
      await screen.findByRole("img", {
        name: "Steps 8,000: done 26 of the last 28 days",
      }),
    ).toBeTruthy();
    const rows = container.querySelectorAll(".habit-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]!.querySelectorAll("i")).toHaveLength(28);
    expect(rows[0]!.querySelectorAll("i[data-done]")).toHaveLength(26);
    expect(rows[0]!.textContent).toContain("26/28");
    expect(rows[1]!.textContent).toContain("Water 3 L");
    expect(tabs.habitsMonth).toHaveBeenCalledWith(CLIENT_ID);

    const strip = container.querySelector(".habits-strip") as HTMLElement;
    // Last 7 days: steps 5 + water 7 of 14; 54 of 56 over 4 weeks; every
    // habit done on the first 24 days.
    expect(strip.textContent).toBe("12/14Done96%4-wk avg24dBest streak");
    expect(screen.getByRole("heading", { name: "Set by you" })).toBeTruthy();
    expect(screen.getByText("8,000 a day")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Set by Sam" })).toBeTruthy();
    expect(screen.getByText("3 L a day")).toBeTruthy();
  });

  it("is switched off when this coach turned Habits off, without reading them", async () => {
    const tabs = fakeTabsApi();
    open("habits", {
      tabs,
      api: fakeApi({
        settings: vi.fn().mockResolvedValue(
          settings({
            features: { ...settings().features, habits: false },
          }),
        ),
      }),
    });
    expect(
      await screen.findByText("Habits are switched off for Sam."),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Settings" }).getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/settings`);
    expect(tabs.habitsMonth).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "+ Add habit" })).toBeNull();
  });

  it("the server's habits_off refusal reads as switched off", async () => {
    open("habits", {
      tabs: fakeTabsApi({
        habitsMonth: vi
          .fn()
          .mockRejectedValue(apiError(403, { code: "habits_off" })),
      }),
    });
    expect(
      await screen.findByText("Habits are switched off for Sam."),
    ).toBeTruthy();
  });

  it("says when the client has no habits, and a failed read retries", async () => {
    const habitsMonth = vi
      .fn()
      .mockRejectedValueOnce(apiError(403, { code: "not_your_client" }))
      .mockResolvedValue({ ...HABITS, habits: [] });
    open("habits", { tabs: fakeTabsApi({ habitsMonth }) });
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Sam has no habits set.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "This week" })).toBeNull();
  });

  it("+ Add habit offers the habits not set yet, checks the target and saves", async () => {
    const setHabit = vi
      .fn()
      .mockRejectedValueOnce(
        apiError(422, { error: "targetValue out of range" }),
      )
      .mockRejectedValueOnce(
        apiError(403, {
          code: "not_your_habit",
          message: "This habit was assigned by a different coach",
        }),
      )
      .mockResolvedValue({});
    const { tabs } = open("habits", { tabs: fakeTabsApi({ setHabit }) });
    fireEvent.click(await screen.findByRole("button", { name: "+ Add habit" }));
    const form = screen.getByRole("form", { name: "Add habit" });
    const select = within(form).getByLabelText("Habit") as HTMLSelectElement;
    // Steps and Water are set; Calories is Nutrition's.
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      "Sleep",
      "Gym",
    ]);
    const target = within(form).getByLabelText(
      "Target (h a day)",
    ) as HTMLInputElement;
    expect(target.value).toBe("8");
    fireEvent.change(select, { target: { value: "gym" } });
    expect(
      (
        within(form).getByLabelText(
          "Target (sessions a week)",
        ) as HTMLInputElement
      ).value,
    ).toBe("3");
    fireEvent.change(within(form).getByLabelText("Target (sessions a week)"), {
      target: { value: "40" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Add habit" }));
    expect(
      await within(form).findByText("Enter 1–14 sessions a week."),
    ).toBeTruthy();
    expect(setHabit).not.toHaveBeenCalled();

    fireEvent.change(within(form).getByLabelText("Target (sessions a week)"), {
      target: { value: "4" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Add habit" }));
    expect(await within(form).findByText("Check the target.")).toBeTruthy();
    expect(setHabit).toHaveBeenLastCalledWith(CLIENT_ID, "gym", 4);

    fireEvent.click(within(form).getByRole("button", { name: "Add habit" }));
    expect(
      await within(form).findByText(
        "Another coach set this habit, so only they can change it.",
      ),
    ).toBeTruthy();

    fireEvent.click(within(form).getByRole("button", { name: "Add habit" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Add habit" })).toBeNull(),
    );
    await waitFor(() => expect(tabs.habitsMonth).toHaveBeenCalledTimes(2));
  });

  it("Cancel closes Add habit", async () => {
    open("habits");
    fireEvent.click(await screen.findByRole("button", { name: "+ Add habit" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form", { name: "Add habit" })).toBeNull();
    expect(screen.getByRole("button", { name: "+ Add habit" })).toBeTruthy();
  });
});

describe("Notes tab (C3.8a)", () => {
  it("shows one timeline, newest first, with filters and their counts", async () => {
    const { container } = open("notes");
    expect(await screen.findByText("Left knee: no deep lunges.")).toBeTruthy();
    const filters = screen.getByRole("group", { name: "Show" });
    expect(
      within(filters)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["All 4", "Private 2", "Briefs 1", "Sessions 1"]);
    const items = () =>
      Array.from(container.querySelectorAll(".note-item")).map(
        (li) => li.querySelector(".note-meta")!.textContent,
      );
    expect(items()).toEqual([
      "Session21 Oct",
      "Brief sent20 Oct",
      "Private14 Oct",
      "Private4 Aug",
    ]);
    fireEvent.click(within(filters).getByRole("button", { name: "Briefs 1" }));
    expect(items()).toEqual(["Brief sent20 Oct"]);
    expect(
      within(filters)
        .getByRole("button", { name: "Briefs 1" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("says when there are no notes, and per filter", async () => {
    open("notes", {
      tabs: fakeTabsApi({
        notesTimeline: vi.fn().mockResolvedValue({ entries: [], asOf: "x" }),
      }),
    });
    expect(await screen.findByText("No notes on Sam yet.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sessions 0" }));
    expect(screen.getByText("Nothing here yet.")).toBeTruthy();
  });

  it("a failed read says so and retries", async () => {
    const notesTimeline = vi
      .fn()
      .mockRejectedValueOnce(apiError(403, { code: "not_your_client" }))
      .mockResolvedValue(TIMELINE);
    open("notes", { tabs: fakeTabsApi({ notesTimeline }) });
    expect(
      await screen.findByText(/We couldn't load Sam's notes\./),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Prefers 07:00 sessions.")).toBeTruthy();
  });

  it("saves a private note and refreshes the timeline", async () => {
    const { tabs } = open("notes");
    await screen.findByText("Left knee: no deep lunges.");
    const box = screen.getByLabelText("Private note") as HTMLTextAreaElement;
    expect(box.placeholder).toBe("Only you see private notes…");
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByText("Write something first.")).toBeTruthy();
    fireEvent.change(box, {
      target: { value: "  Sleeps badly on shift weeks. " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    await waitFor(() =>
      expect(tabs.addNote).toHaveBeenCalledWith(
        CLIENT_ID,
        "Sleeps badly on shift weeks.",
      ),
    );
    expect(await screen.findByText("Note saved.")).toBeTruthy();
    expect(box.value).toBe("");
    expect(tabs.sendBrief).not.toHaveBeenCalled();
    await waitFor(() => expect(tabs.notesTimeline).toHaveBeenCalledTimes(2));
  });

  it("sends a brief to the client, up to 500 characters", async () => {
    const sendBrief = vi
      .fn()
      .mockRejectedValueOnce(apiError(0, null, true))
      .mockResolvedValue({});
    const { tabs } = open("notes", { tabs: fakeTabsApi({ sendBrief }) });
    await screen.findByText("Left knee: no deep lunges.");
    fireEvent.click(screen.getByRole("tab", { name: "Brief to Sam" }));
    expect(
      screen
        .getByRole("tab", { name: "Brief to Sam" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    const box = screen.getByLabelText("Brief to Sam") as HTMLTextAreaElement;
    expect(box.placeholder).toBe("Sam gets this as a notification…");
    fireEvent.change(box, { target: { value: "x".repeat(501) } });
    fireEvent.click(screen.getByRole("button", { name: "Send brief" }));
    expect(
      await screen.findByText("Keep a brief under 500 characters."),
    ).toBeTruthy();
    fireEvent.change(box, { target: { value: "Deload this week." } });
    fireEvent.click(screen.getByRole("button", { name: "Send brief" }));
    expect(
      await screen.findByText(
        "You're offline. Try again when you're back online.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send brief" }));
    expect(await screen.findByText("Brief sent to Sam.")).toBeTruthy();
    expect(sendBrief).toHaveBeenLastCalledWith(CLIENT_ID, "Deload this week.");
    expect(tabs.addNote).not.toHaveBeenCalled();
    // Back to a private note clears the message.
    fireEvent.click(screen.getByRole("tab", { name: "Private note" }));
    expect(screen.queryByText("Brief sent to Sam.")).toBeNull();
  });

  it("the server's field error lands on the note", async () => {
    open("notes", {
      tabs: fakeTabsApi({
        addNote: vi.fn().mockRejectedValue(
          apiError(422, {
            type: "validation",
            validation: [{ path: "/content", message: "too short" }],
          }),
        ),
      }),
    });
    await screen.findByText("Left knee: no deep lunges.");
    fireEvent.change(screen.getByLabelText("Private note"), {
      target: { value: "x" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByText("Check the note.")).toBeTruthy();
  });
});

describe("PER-225: a revoked area on the Body and Habits tabs (round 2)", () => {
  const refused = (area: string) =>
    apiError(403, { code: "not_shared", area, message: "Not shared" });
  const LINE = "Not shared. Only Sam can change this, from their Coach tab.";

  it("Habits: kept habits give way to Not shared after a refused refetch", async () => {
    const tabs = fakeTabsApi({
      habitsMonth: vi
        .fn()
        .mockResolvedValueOnce(HABITS)
        .mockRejectedValue(refused("habits")),
    });
    const { queryClient } = open("habits", { tabs });
    expect((await screen.findAllByText(/Steps/)).length).toBeGreaterThan(0);
    await queryClient.refetchQueries();
    expect(await screen.findByText(LINE)).toBeTruthy();
    expect(screen.queryByText(/Steps/)).toBeNull();
  });

  it("Body: kept measurements give way to Not shared after a refused refetch", async () => {
    const tabs = fakeTabsApi({
      measurements: vi
        .fn()
        .mockResolvedValueOnce(MEASUREMENTS)
        .mockRejectedValue(refused("body")),
      bodyTrend: vi
        .fn()
        .mockResolvedValueOnce(TREND)
        .mockRejectedValue(refused("body")),
    });
    const { queryClient } = open("body", { tabs });
    expect((await screen.findAllByText(/82\.4/)).length).toBeGreaterThan(0);
    await queryClient.refetchQueries();
    await waitFor(() => expect(screen.getAllByText(LINE).length).toBe(2));
  });
});
