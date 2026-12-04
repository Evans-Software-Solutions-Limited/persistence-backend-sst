import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { ClientPage } from "../clients/ClientPage";
import { ClientTabs } from "../clients/ClientTabs";
import {
  clientSince,
  headerMeta,
  programmePhrase,
  unreviewedCount,
} from "../clients/header";
import {
  overviewProgrammeLine,
  programmeProgress,
  type ClientProgramme,
} from "../clients/programmes";
import {
  bodyView,
  habitTone,
  paceOf,
  sparkGeometry,
  volumeParts,
  weighIns,
} from "../clients/sections/lib";
import {
  BodySection,
  HabitsSection,
  NotesSection,
  ProgrammesSection,
} from "../clients/sections/OverviewSections";
import {
  CLIENT_ID,
  apiError,
  fakeApi,
  fakeSectionsApi,
  renderCoach,
  setOnline,
} from "./helpers";
import {
  SAM,
  assignment,
  detail,
  fakeLibraryApi,
  summary,
} from "./libraryFixtures";

/**
 * PER-203: the coach web client header and Overview as the canvas draws
 * them (K2a). Adherence stays per area; no Regenerate (PER-156).
 */

vi.setConfig({ testTimeout: 20_000 });

vi.mock("../api/coachAuth", async (orig) => ({
  ...(await orig<typeof import("../api/coachAuth")>()),
  getAccessToken: vi.fn().mockResolvedValue("tok"),
}));

const PATH = "/coach/clients/:clientId/:tab";
const NOW = new Date("2026-10-27T12:00:00.000Z").getTime();

beforeEach(() => setOnline(true));
afterEach(() => {
  cleanup();
  setOnline(true);
});

const bodyViewDays = (trend: Parameters<typeof bodyView>[1]) => {
  const v = bodyView(null, trend);
  return {
    weekChangeKg: v.weekChangeKg,
    weekChangeFrom: v.weekChangeFrom,
    lastWeighIn: v.lastWeighIn,
  };
};

const programme = (over: Partial<ClientProgramme> = {}): ClientProgramme => ({
  programmeId: "p1",
  assignmentId: "a1",
  name: "Lean bulk · Upper / Lower",
  line: "",
  sequence: true,
  week: { week: 6, of: 12 },
  startDate: "2026-09-01",
  workouts: [
    {
      key: "w1",
      workoutId: "w1",
      name: "Upper A",
      estimatedDurationMinutes: null,
      state: "done",
    },
    {
      key: "w2",
      workoutId: "w2",
      name: "Upper B",
      estimatedDurationMinutes: null,
      state: "next",
    },
  ],
  ...over,
});

describe("header wording (lib)", () => {
  it("words the programme, the start and the meta line as K2a does", () => {
    expect(programmePhrase("Lean bulk · Wk 6 / 12")).toBe(
      "Lean bulk week 6 of 12",
    );
    expect(programmePhrase("Cut · Wk 4")).toBe("Cut week 4");
    expect(programmePhrase("Something else")).toBe("Something else");
    expect(programmePhrase(null)).toBeNull();

    expect(clientSince("2026-08-14T09:30:00.000Z", NOW)).toBe(
      "client since Aug",
    );
    expect(clientSince("2025-08-14T09:30:00.000Z", NOW)).toBe(
      "client since Aug 2025",
    );
    expect(clientSince(null, NOW)).toBeNull();
    expect(clientSince("nope", NOW)).toBeNull();

    expect(
      headerMeta(
        "Lean bulk · Wk 6 / 12",
        { ageYears: 27, heightCm: 181.4, clientSince: "2026-08-14T09:30:00Z" },
        "2h",
        NOW,
      ),
    ).toBe(
      "Age 27 · 181 cm · Lean bulk week 6 of 12 · client since Aug · active 2h ago",
    );
    expect(headerMeta(null, null, null, NOW)).toBe("");
    expect(
      headerMeta(null, { ageYears: null, heightCm: null }, "3d", NOW),
    ).toBe("active 3d ago");
  });

  it("counts the check-ins not reviewed yet", () => {
    expect(unreviewedCount(undefined)).toBe(0);
    expect(
      unreviewedCount([
        { reviewedAt: null },
        { reviewedAt: "2026-10-20T10:00:00Z" },
        { reviewedAt: null },
      ]),
    ).toBe(2);
  });
});

describe("Overview wording (lib)", () => {
  it("programmes: week and Next, no weekday or time; progress by week", () => {
    expect(overviewProgrammeLine(programme())).toBe(
      "Week 6 of 12 · next Upper B",
    );
    expect(
      overviewProgrammeLine(
        programme({
          week: { week: 3, of: null },
          workouts: [{ ...programme().workouts[0]! }],
        }),
      ),
    ).toBe("Week 3 · all workouts done");
    expect(overviewProgrammeLine(programme({ sequence: false }))).toBe(
      "Week 6 of 12",
    );
    expect(programmeProgress(programme())).toBe(0.5);
    expect(programmeProgress(programme({ week: { week: 14, of: 12 } }))).toBe(
      1,
    );
    expect(
      programmeProgress(programme({ week: { week: 2, of: null } })),
    ).toBeNull();
    expect(
      programmeProgress(programme({ week: { week: 2, of: 0 } })),
    ).toBeNull();
  });

  it("pace: reaches the target by its date at this week's rate", () => {
    const b = {
      weightKg: 82.4,
      weekChangeKg: 0.4,
      weekChangeFrom: "2026-10-18",
      lastWeighIn: "2026-10-25",
      targetKg: 84,
      targetDate: "2027-01-31",
    };
    expect(paceOf(b)).toBe("on");
    // Too slow: 0.05 a week won't make 1.6 kg in 14 weeks.
    expect(paceOf({ ...b, weekChangeKg: 0.05 })).toBe("behind");
    // The wrong way.
    expect(paceOf({ ...b, weekChangeKg: -0.4 })).toBe("behind");
    // Already within half a kilo.
    expect(paceOf({ ...b, weightKg: 83.7 })).toBe("on");
    // A cut works the same way down.
    expect(
      paceOf({ ...b, weightKg: 90, weekChangeKg: -0.5, targetKg: 85 }),
    ).toBe("on");
    // Nothing to judge by.
    expect(paceOf({ ...b, targetDate: null })).toBeNull();
    expect(paceOf({ ...b, weekChangeKg: null })).toBeNull();
    expect(paceOf({ ...b, weekChangeFrom: null })).toBeNull();
    expect(paceOf({ ...b, lastWeighIn: null })).toBeNull();
    expect(paceOf({ ...b, targetDate: "2026-10-01" })).toBeNull();
    // Two readings on one day give no rate.
    expect(paceOf({ ...b, weekChangeFrom: "2026-10-25" })).toBeNull();
  });

  it("pace uses the real days between the weigh-ins, not a week (#615 lead)", () => {
    // +0.1 kg over 2 days is 0.05 kg a day: 3.5 kg in 10 weeks, enough
    // for +2 kg. Read as a week's change it would be 1 kg: behind.
    const b = {
      weightKg: 80,
      weekChangeKg: 0.1,
      weekChangeFrom: "2026-10-23",
      lastWeighIn: "2026-10-25",
      targetKg: 82,
      targetDate: "2027-01-03",
    };
    expect(paceOf(b)).toBe("on");
    // The same change over a full week is behind.
    expect(paceOf({ ...b, weekChangeFrom: "2026-10-18" })).toBe("behind");
    // bodyView hands over both days.
    expect(
      bodyViewDays([
        { date: "2026-10-23", weightKg: 79.9, bodyFat: null },
        { date: "2026-10-25", weightKg: 80, bodyFat: null },
      ]),
    ).toEqual({
      weekChangeKg: 0.1,
      weekChangeFrom: "2026-10-23",
      lastWeighIn: "2026-10-25",
    });
    expect(
      bodyViewDays([{ date: "2026-10-25", weightKg: 80, bodyFat: null }]),
    ).toEqual({
      weekChangeKg: null,
      weekChangeFrom: null,
      lastWeighIn: "2026-10-25",
    });
  });

  it("spark geometry, weigh-ins, habit tones and volume parts", () => {
    const points = weighIns([
      { date: "2026-10-01", weightKg: 80, bodyFat: null },
      { date: "2026-10-05", weightKg: null, bodyFat: 15 },
      { date: "2026-10-11", weightKg: 82, bodyFat: null },
    ]);
    expect(points).toEqual([
      { date: "2026-10-01", kg: 80 },
      { date: "2026-10-11", kg: 82 },
    ]);
    const g = sparkGeometry(points, 84)!;
    expect(g.path).toBe("M4.0 52.0 L296.0 31.0");
    expect(g.last).toEqual({ x: 296, y: 31 });
    expect(g.targetY).toBe(10);
    expect(sparkGeometry(points, null)!.targetY).toBeNull();
    expect(sparkGeometry(points.slice(0, 1), 84)).toBeNull();
    // A flat line on one day still draws.
    expect(
      sparkGeometry(
        [
          { date: "2026-10-01", kg: 80 },
          { date: "2026-10-01", kg: 80 },
        ],
        null,
      )!.path,
    ).toBe("M4.0 52.0 L4.0 52.0");

    expect([7, 6, 5, 4, 3, 0].map(habitTone)).toEqual([
      "good",
      "good",
      null,
      null,
      "low",
      "low",
    ]);
    expect(volumeParts(18_600)).toEqual({ value: "18.6", unit: "t" });
    expect(volumeParts(850)).toEqual({ value: "850", unit: "kg" });
  });
});

describe("client header (K2a)", () => {
  it("Age · height · programme · client since · active, then Message · Schedule · Assign", async () => {
    const sections = fakeSectionsApi({
      clientDetail: vi.fn().mockResolvedValue({
        client: { ageYears: 27, heightCm: 181, clientSince: null },
        goal: null,
        prs: [],
        notes: [],
      }),
    });
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/settings`,
      path: PATH,
      api: fakeApi(),
      sections,
    });
    expect(
      await screen.findByText("Age 27 · 181 cm · Lean bulk week 6 of 12"),
    ).toBeTruthy();
    const header = document.querySelector<HTMLElement>(".client-head")!;
    expect(
      within(header)
        .getAllByRole("link")
        .concat(within(header).getAllByRole("button"))
        .map((el) => el.textContent),
    ).toEqual(["Message", "Schedule", "Assign"]);
  });

  it("a single 5xx on the shared Client Detail read is tried again (#615 lead)", async () => {
    const sections = fakeSectionsApi({
      clientDetail: vi
        .fn()
        .mockRejectedValueOnce(apiError(500, { message: "boom" }))
        .mockResolvedValue({
          client: { ageYears: 27, heightCm: 181, clientSince: null },
          goal: null,
          prs: [],
          notes: [],
        }),
    });
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/settings`,
      path: PATH,
      api: fakeApi(),
      sections,
    });
    expect(
      await screen.findByText(
        "Age 27 · 181 cm · Lean bulk week 6 of 12",
        {},
        { timeout: 5000 },
      ),
    ).toBeTruthy();
    expect(sections.clientDetail).toHaveBeenCalledTimes(2);
  });

  it("a refusal (403) on it isn't retried", async () => {
    const sections = fakeSectionsApi({
      clientDetail: vi
        .fn()
        .mockRejectedValue(apiError(403, { code: "forbidden" })),
    });
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/settings`,
      path: PATH,
      api: fakeApi(),
      sections,
    });
    expect(await screen.findByText("Lean bulk week 6 of 12")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 1200));
    expect(sections.clientDetail).toHaveBeenCalledTimes(1);
  });

  it("Assign picks a programme and opens the Assign dialog with this client", async () => {
    const library = fakeLibraryApi({
      programmes: vi
        .fn()
        .mockResolvedValue([summary({ activeClientCount: 0 })]),
      programme: vi.fn().mockResolvedValue(detail({ assignments: [] })),
    });
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/photos`,
      path: PATH,
      api: fakeApi(),
      library,
    });
    await screen.findByRole("heading", { name: "Sam Patel" });
    const header = document.querySelector<HTMLElement>(".client-head")!;
    fireEvent.click(within(header).getByRole("button", { name: "Assign" }));
    const pick = screen.getByRole("dialog", { name: "Assign programme" });
    fireEvent.click(
      await within(pick).findByRole("radio", {
        name: /Lean bulk · Upper \/ Lower/,
      }),
    );
    fireEvent.click(within(pick).getByRole("button", { name: "Next" }));
    const sam = await screen.findByRole("checkbox", { name: /Sam Patel/ });
    expect((sam as HTMLInputElement).checked).toBe(true);
    fireEvent.click(
      within(
        screen.getByRole("dialog", { name: "Assign programme" }),
      ).getByRole("button", { name: "Assign programme" }),
    );
    await waitFor(() =>
      expect(library.assignProgramme).toHaveBeenCalledWith("prog-lean", {
        clientId: SAM,
        showInPlan: true,
        showInLibrary: true,
      }),
    );
    expect(await screen.findByText("Assigned to Sam Patel")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Cancel closes the picker", async () => {
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/photos`,
      path: PATH,
      api: fakeApi(),
      library: fakeLibraryApi(),
    });
    await screen.findByRole("heading", { name: "Sam Patel" });
    const header = document.querySelector<HTMLElement>(".client-head")!;
    fireEvent.click(within(header).getByRole("button", { name: "Assign" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("tabs: a count reads in the name; none, no count", () => {
    render(
      <MemoryRouter>
        <ClientTabs
          selected="Overview"
          open={["Overview", "Check-ins", "Training"]}
          locked={false}
          lockedReason=""
          hrefFor={(t) => `/x/${t}`}
          counts={{ "Check-ins": 2, Training: 0 }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole("tab", { name: "Check-ins, 2 new" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Training" })).toBeTruthy();
    expect(document.querySelectorAll(".tab-count")).toHaveLength(1);
  });
});

describe("Overview cards (K2a)", () => {
  it("Programmes · N with Assign: bold names, week and Next, a bar on the first", async () => {
    const library = fakeLibraryApi({
      programmes: vi
        .fn()
        .mockResolvedValue([
          summary(),
          summary({ id: "prog-mob", name: "Mobility · 10 min daily" }),
        ]),
      programme: vi.fn((id: string) =>
        Promise.resolve(
          id === "prog-mob"
            ? detail({
                id: "prog-mob",
                name: "Mobility · 10 min daily",
                assignments: [
                  assignment({
                    id: "pa-mob",
                    weekOfProgramme: { week: 2, of: 4 },
                  }),
                ],
              })
            : detail(),
        ),
      ),
    });
    const { container } = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      library,
    });
    expect(
      await screen.findByRole("heading", { name: "Programmes · 2" }),
    ).toBeTruthy();
    const card = container.querySelector<HTMLElement>(
      '[data-slot="programmes"]',
    )!;
    expect(
      [...card.querySelectorAll(".ov-prog-name")].map((b) => b.textContent),
    ).toEqual(["Lean bulk · Upper / Lower", "Mobility · 10 min daily"]);
    expect(within(card).getByText("Week 6 of 12 · next Lower A")).toBeTruthy();
    expect(within(card).getByText("Week 2 of 4 · next Lower A")).toBeTruthy();
    const bars = within(card).getAllByRole("progressbar");
    expect(bars).toHaveLength(1);
    expect(bars[0]!.getAttribute("aria-valuetext")).toBe("Week 6 of 12");
    expect(card.textContent).not.toMatch(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/);
    fireEvent.click(within(card).getByRole("button", { name: "Assign" }));
    expect(
      screen.getByRole("dialog", { name: "Assign programme" }),
    ).toBeTruthy();
  });

  it("Programmes: none, loading, and a failed read with the roster line", () => {
    const onRetry = vi.fn();
    const base = {
      clientFirst: "Sam",
      fallbackLine: "Lean bulk · Wk 6 / 12",
      onAssign: vi.fn(),
      onRetry,
    };
    const { rerender } = render(
      <ProgrammesSection {...base} status="ready" programmes={[]} />,
    );
    expect(screen.getByRole("heading", { name: "Programmes" })).toBeTruthy();
    expect(screen.getByText("Sam isn't on a programme from you.")).toBeTruthy();
    rerender(<ProgrammesSection {...base} status="loading" programmes={[]} />);
    expect(screen.getByText("Loading…")).toBeTruthy();
    rerender(<ProgrammesSection {...base} status="error" programmes={[]} />);
    expect(
      screen.getByText(
        /Lean bulk · Wk 6 \/ 12\. We couldn't load Sam's programmes\./,
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
    rerender(
      <ProgrammesSection
        {...base}
        fallbackLine={null}
        status="error"
        programmes={[]}
      />,
    );
    expect(
      screen.getByText(/^We couldn't load Sam's programmes\./),
    ).toBeTruthy();
  });

  it("a failed programme read says so on the Overview, and tries again", async () => {
    const library = fakeLibraryApi({
      programmes: vi
        .fn()
        .mockRejectedValueOnce(apiError(500, { message: "boom" }))
        .mockResolvedValue([summary()]),
    });
    const { container } = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      library,
    });
    const card = await waitFor(() => {
      const c = container.querySelector<HTMLElement>(
        '[data-slot="programmes"]',
      )!;
      expect(
        within(c).getByText(/We couldn't load Sam's programmes/),
      ).toBeTruthy();
      return c;
    });
    fireEvent.click(within(card).getByRole("button", { name: "Try again" }));
    expect(
      await within(card).findByText("Week 6 of 12 · next Lower A"),
    ).toBeTruthy();
  });

  it("Body: behind pace in amber, no target line without a target", () => {
    const { rerender, container } = render(
      <MemoryRouter>
        <BodySection
          clientFirst="Sam"
          state={{
            kind: "ready",
            data: {
              goal: {
                id: "g",
                title: "Lean bulk",
                targetDate: "2027-01-31",
                weight: { startKg: 80, nowKg: 82, targetKg: 90 },
              },
              trend: [
                { date: "2026-10-19", weightKg: 81.9, bodyFat: null },
                { date: "2026-10-25", weightKg: 82, bodyFat: null },
              ],
            },
          }}
          link={{ label: "Body", to: "/coach/clients/c1/body" }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("+0.1 · behind pace").className).toBe("pl warn");
    expect(screen.getByRole("link", { name: "Body" })).toBeTruthy();
    expect(screen.getByText("Target 90")).toBeTruthy();
    rerender(
      <MemoryRouter>
        <BodySection
          clientFirst="Sam"
          state={{
            kind: "ready",
            data: {
              goal: null,
              trend: [
                { date: "2026-10-19", weightKg: 81.9, bodyFat: null },
                { date: "2026-10-25", weightKg: 82, bodyFat: null },
              ],
            },
          }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("+0.1 this week").className).toBe("pl idle");
    expect(screen.queryByText(/^Target/)).toBeNull();
    expect(container.querySelector("line")).toBeNull();
  });

  it("Habits: amber at 3 or fewer, plain in between; links once the tab is built", () => {
    render(
      <MemoryRouter>
        <HabitsSection
          clientFirst="Sam"
          settingsHref="/s"
          link={{ label: "Habits", to: "/coach/clients/c1/habits" }}
          state={{
            kind: "ready",
            data: {
              from: "2026-10-20",
              to: "2026-10-26",
              asOf: "2026-10-26T12:00:00Z",
              habits: [
                {
                  goalId: "h1",
                  category: "water",
                  label: "Water",
                  targetValue: 3,
                  unit: "l",
                  daysDone: 5,
                  days: [],
                },
                {
                  goalId: "h2",
                  category: "sleep",
                  label: "Sleep",
                  targetValue: 7,
                  unit: "h",
                  daysDone: 3,
                  days: [],
                },
              ],
            },
          }}
        />
        <NotesSection
          clientFirst="Sam"
          link={{ label: "Notes", to: "/coach/clients/c1/notes" }}
          state={{ kind: "ready", data: [] }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Water 3 L")).toBeTruthy();
    expect(screen.getByLabelText("5 of 7 days").dataset.tone).toBeUndefined();
    expect(screen.getByLabelText("3 of 7 days").dataset.tone).toBe("low");
    expect(
      screen.getByRole("link", { name: "Habits" }).getAttribute("href"),
    ).toBe("/coach/clients/c1/habits");
    expect(
      screen.getByRole("link", { name: "Notes" }).getAttribute("href"),
    ).toBe("/coach/clients/c1/notes");
  });
});
