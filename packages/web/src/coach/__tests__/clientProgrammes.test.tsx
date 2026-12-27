import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { ClientPage } from "../clients/ClientPage";
import {
  ClientProgrammesView,
  PickProgrammeDialog,
} from "../clients/ClientProgrammes";
import {
  clientProgrammes,
  collapsedProgrammeLine,
  minutesLine,
  programmeLine,
  programmeWorkoutLine,
  singleWorkoutMeta,
  singleWorkouts,
  workoutStates,
} from "../clients/programmes";
import type { CoachClientAssignment } from "../library/types";
import type { TrainingWeek } from "../clients/sections/types";
import { libraryApi } from "../library/api";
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
  WORKOUTS,
  assignment,
  detail,
  fakeLibraryApi,
  summary,
  type FakeLibraryApi,
} from "./libraryFixtures";

vi.setConfig({ testTimeout: 20_000 });

vi.mock("../api/coachAuth", async (orig) => ({
  ...(await orig<typeof import("../api/coachAuth")>()),
  getAccessToken: vi.fn().mockResolvedValue("tok"),
}));

const PATH = "/coach/clients/:clientId/:tab";

const open = (
  over: Partial<CoachClientAssignment> = {},
): CoachClientAssignment => ({
  assignmentId: "wa-core",
  workoutId: "w-core",
  name: "Core finisher",
  estimatedDurationMinutes: 12,
  dueDate: null,
  status: "assigned",
  isProgrammeOccurrence: false,
  occurrenceIndex: null,
  isSwapped: false,
  ...over,
});

function openTraining(library: FakeLibraryApi, sections = fakeSectionsApi()) {
  return renderCoach(<ClientPage />, {
    route: `/coach/clients/${CLIENT_ID}/training`,
    path: PATH,
    api: fakeApi(),
    library,
    sections,
  });
}

/** A last-7-days read where Lower A set a record. */
const recordWeek = (): TrainingWeek => ({
  timezone: "Europe/London",
  from: "2026-10-20",
  to: "2026-10-26",
  days: [],
  sessions: [
    {
      id: "s2",
      name: "Lower A",
      date: "2026-10-21",
      startedAt: "2026-10-21T07:00:00.000Z",
      durationSeconds: 3660,
      volumeKg: 5300,
      sets: 23,
      record: true,
    },
    {
      id: "s1",
      name: "Upper A",
      date: "2026-10-20",
      startedAt: "2026-10-20T07:00:00.000Z",
      durationSeconds: 3240,
      volumeKg: 3800,
      sets: 12,
      record: false,
    },
  ],
  totals: { workouts: 2, durationSeconds: 6900, volumeKg: 9100, sets: 35 },
  prs: 1,
  sessionsTarget: 4,
  asOf: "2026-10-26T12:00:00.000Z",
});

beforeEach(() => setOnline(true));
afterEach(() => {
  cleanup();
  setOnline(true);
});

describe("C3.1a Programmes (PER-140, PER-204 K3a)", () => {
  it("lists the client's programme in order with Next, exercise counts, a PR pill, and single workouts", async () => {
    const library = fakeLibraryApi({
      programmes: vi
        .fn()
        .mockResolvedValue([
          summary(),
          summary({ id: "prog-draft", activeClientCount: 0 }),
        ]),
      clientSingleWorkouts: vi.fn().mockResolvedValue([open()]),
      workouts: vi.fn().mockResolvedValue(WORKOUTS),
    });
    openTraining(
      library,
      fakeSectionsApi({
        trainingWeek: vi.fn().mockResolvedValue(recordWeek()),
      }),
    );

    const block = await screen.findByRole(
      "region",
      { name: "Lean bulk · Upper / Lower" },
      { timeout: 5000 },
    );
    expect(
      within(block).getByText("Week 6 of 12 · 4 a week · workout 22 of 48"),
    ).toBeTruthy();
    // Workout 22 is the 2nd of a 2-workout cycle: Upper A done, Lower A
    // next. K3a: "N exercises · Done", and Lower A's record this week.
    await waitFor(() =>
      expect(
        within(block)
          .getAllByRole("listitem")
          .map((li) => li.textContent),
      ).toEqual(["Upper A2 exercises · Done", "Lower APR1 exercise · Next"]),
    );
    // Next reads in violet (the canvas's Next line).
    expect(
      within(block).getByText("1 exercise · Next").hasAttribute("data-next"),
    ).toBe(true);
    expect(
      within(block).getByText("2 exercises · Done").hasAttribute("data-next"),
    ).toBe(false);
    // No in-column Assign or "Assigned ·" count: the header's Assign (K3a).
    expect(screen.queryByRole("button", { name: "+ Assign" })).toBeNull();
    expect(screen.queryByText(/^Assigned ·/)).toBeNull();
    expect(screen.getByText("Single workout · Any time")).toBeTruthy();
    // Only programmes with clients are read.
    expect(library.programme).toHaveBeenCalledTimes(1);
    expect(library.programme).toHaveBeenCalledWith("prog-lean");
    expect(library.clientSingleWorkouts).toHaveBeenCalledWith(CLIENT_ID);
    // No weekdays, times, end or start dates anywhere in the block.
    expect(block.textContent).not.toMatch(
      /Mon|Tue|Wed|Thu|Fri|Sat|Sun|starts \d|ends \d|\d:\d\d/,
    );
  });

  it("each programme collapses: the first open, the rest closed with their next workout", async () => {
    const library = fakeLibraryApi({
      programmes: vi
        .fn()
        .mockResolvedValue([
          summary(),
          summary({ id: "prog-mob", name: "Mobility · 10 min daily" }),
        ]),
      programme: vi.fn().mockImplementation((id: string) =>
        Promise.resolve(
          id === "prog-mob"
            ? detail({
                id,
                name: "Mobility · 10 min daily",
                durationWeeks: 4,
                assignments: [
                  assignment({
                    id: "pa-mob",
                    weekOfProgramme: { week: 2, of: 4 },
                    next: {
                      workoutId: "w-upper-a",
                      workoutName: "Upper A",
                      number: 3,
                      of: 8,
                    },
                  }),
                ],
              })
            : detail({ id }),
        ),
      ),
    });
    openTraining(library);

    const lean = await screen.findByRole("region", {
      name: "Lean bulk · Upper / Lower",
    });
    const mob = await screen.findByRole("region", {
      name: "Mobility · 10 min daily",
    });
    const leanToggle = within(lean).getByRole("button", {
      name: /Lean bulk/,
    });
    const mobToggle = within(mob).getByRole("button", { name: /Mobility/ });
    expect(leanToggle.getAttribute("aria-expanded")).toBe("true");
    expect(mobToggle.getAttribute("aria-expanded")).toBe("false");
    // Closed: "Week 2 of 4 · 2 workouts · next: Upper A", no rows shown.
    expect(
      within(mob).getByText("Week 2 of 4 · 2 workouts · next: Upper A"),
    ).toBeTruthy();
    expect(within(mob).queryAllByRole("listitem")).toHaveLength(0);
    // The block heads are the column's headings (K3a has no "Programmes").
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent)
        .slice(0, 2),
    ).toEqual([
      "Lean bulk · Upper / LowerWeek 6 of 12 · 4 a week · workout 22 of 48",
      "Mobility · 10 min dailyWeek 2 of 4 · 2 workouts · next: Upper A",
    ]);

    fireEvent.click(mobToggle);
    expect(mobToggle.getAttribute("aria-expanded")).toBe("true");
    expect(within(mob).getAllByRole("listitem")).toHaveLength(2);
    expect(
      within(mob).getByText("Week 2 of 4 · 4 a week · workout 3 of 8"),
    ).toBeTruthy();
    fireEvent.click(leanToggle);
    expect(leanToggle.getAttribute("aria-expanded")).toBe("false");
    expect(within(lean).queryAllByRole("listitem")).toHaveLength(0);
    // No exercise counts read yet (empty Library): the length stands in.
    expect(within(mob).getByText("about 60 min · Next")).toBeTruthy();
    expect(within(mob).getByText("about 55 min · After that")).toBeTruthy();
  });

  it("Assign a programme (no programme yet): pick a programme, then PER-152's dialog with this client picked, no start date", async () => {
    const library = fakeLibraryApi({
      programmes: vi
        .fn()
        .mockResolvedValue([
          summary({ activeClientCount: 0 }),
          summary({ id: "prog-empty", name: "Empty", workoutCount: 0 }),
        ]),
      programme: vi.fn().mockResolvedValue(detail({ assignments: [] })),
    });
    openTraining(library);

    fireEvent.click(
      await screen.findByRole("button", { name: "Assign a programme" }),
    );
    const pick = screen.getByRole("dialog", { name: "Assign programme" });
    // A programme with no workouts can't be assigned, so it isn't offered.
    expect(within(pick).queryByText("Empty")).toBeNull();
    // PER-204: the name sits over its length, not run together ("Lower12 wk").
    const name = within(pick).getByText("Lean bulk · Upper / Lower");
    const length = within(pick).getByText("12 wk · 4 a week");
    expect(name.parentElement).toBe(length.parentElement);
    expect(name.parentElement!.classList.contains("cp-pick-tx")).toBe(true);
    fireEvent.click(within(pick).getByRole("button", { name: "Next" }));
    expect(await within(pick).findByText("Pick a programme.")).toBeTruthy();
    fireEvent.click(
      within(pick).getByRole("radio", { name: /Lean bulk · Upper \/ Lower/ }),
    );
    fireEvent.click(within(pick).getByRole("button", { name: "Next" }));

    const sam = await screen.findByRole("checkbox", { name: /Sam Patel/ });
    const dialog = screen.getByRole("dialog", { name: "Assign programme" });
    expect((sam as HTMLInputElement).checked).toBe(true);
    expect(
      within(dialog).getByText(/Sam starts at workout 1 .*No start date\./),
    ).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Assign programme" }),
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

  it("Cancel closes the picker (the header's Assign)", async () => {
    openTraining(fakeLibraryApi());
    fireEvent.click(await screen.findByRole("button", { name: "Assign" }));
    expect(
      await screen.findByText(/No programmes with workouts yet/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("can't read the order: the roster line, then Try again", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue([summary()]),
      programme: vi
        .fn()
        .mockResolvedValue(detail())
        .mockRejectedValueOnce(apiError(500, { message: "boom" })),
    });
    openTraining(library);
    expect(
      await screen.findByText("We couldn’t load the programme order."),
    ).toBeTruthy();
    // The section shows the roster's line; the header words it as K2a does.
    expect(screen.getAllByText("Lean bulk · Wk 6 / 12")).toHaveLength(1);
    expect(screen.getByText(/Lean bulk week 6 of 12/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("Week 6 of 12 · 4 a week · workout 22 of 48"),
    ).toBeTruthy();
  });

  it("a programme deleted meanwhile is skipped quietly", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue([summary()]),
      programme: vi
        .fn()
        .mockRejectedValue(apiError(404, { code: "not_found" })),
    });
    openTraining(library);
    expect(await screen.findByText("No programme yet.")).toBeTruthy();
  });

  it("a 48-workout sequence programme doesn't hide the single workouts", async () => {
    // The full list would be 20 sequence rows; singles come from their own
    // read, so a long programme can't push them out.
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue([summary()]),
      clientSingleWorkouts: vi
        .fn()
        .mockResolvedValue([
          open(),
          open({ assignmentId: "wa-mob", name: "Mobility" }),
        ]),
    });
    openTraining(library);
    expect(
      await screen.findByRole("heading", { name: "Single workouts" }),
    ).toBeTruthy();
    expect(screen.getByText("Core finisher")).toBeTruthy();
    expect(screen.getByText("Mobility")).toBeTruthy();
    expect(library.clientSingleWorkouts).toHaveBeenCalledWith(CLIENT_ID);
  });
});

describe("Programmes pieces (PER-204)", () => {
  it("a single workout with no name, and a workout with nothing to say", () => {
    const [prog] = clientProgrammes(
      [
        detail({
          workouts: [
            {
              id: "pw-x",
              workoutId: "w-x",
              position: 0,
              name: "Stretch",
              estimatedDurationMinutes: null,
            },
          ],
          assignments: [assignment({ scheduleMode: "dated" })],
        }),
      ],
      SAM,
    );
    render(
      <ClientProgrammesView
        status="ready"
        programmes={[prog!]}
        singles={[open({ name: null })]}
        fallbackLine="x"
        clientFirst="Sam"
        openFor={() => ({ link: null, own: false, exerciseCount: null })}
        onAssign={() => {}}
        onRetry={() => {}}
      />,
    );
    // No length, no count and no state (dated): the row is the name only.
    const block = screen.getByRole("region", {
      name: "Lean bulk · Upper / Lower",
    });
    expect(
      within(block)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Stretch"]);
    expect(screen.getByText("Workout")).toBeTruthy();
  });

  it("the picker: loading, an ongoing programme and the field's error", () => {
    const onPick = vi.fn();
    const { rerender } = render(
      <PickProgrammeDialog
        clientFirst="Sam"
        programmes={null}
        selected=""
        fieldError={null}
        onPick={onPick}
        onNext={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText("Loading…")).toBeTruthy();
    rerender(
      <PickProgrammeDialog
        clientFirst="Sam"
        programmes={[summary({ name: "Lower", durationWeeks: null })]}
        selected=""
        fieldError="Pick a programme."
        onPick={onPick}
        onNext={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText("Ongoing · 4 a week")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("Pick a programme.");
    fireEvent.click(screen.getByRole("radio", { name: /Lower/ }));
    expect(onPick).toHaveBeenCalledWith("prog-lean");
  });

  it("the single-workout read fails: Try again reads it again", async () => {
    const clientSingleWorkouts = vi
      .fn()
      .mockRejectedValueOnce(apiError(500, { message: "boom" }))
      .mockResolvedValue([open()]);
    openTraining(
      fakeLibraryApi({
        programmes: vi.fn().mockResolvedValue([summary()]),
        clientSingleWorkouts,
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Core finisher")).toBeTruthy();
    expect(clientSingleWorkouts).toHaveBeenCalledTimes(2);
  });
});

describe("programmes.ts (PER-140)", () => {
  it("dated (1.2.0) keeps its calendar week and no Next", () => {
    const d = detail({
      assignments: [
        assignment({
          scheduleMode: "dated",
          next: null,
          weekOfProgramme: undefined,
        }),
      ],
    });
    const [p] = clientProgrammes([d], SAM);
    expect(p!.line).toBe("Week 6 of 12 · 4 a week · 2 workouts");
    expect(p!.sequence).toBe(false);
    expect(p!.workouts.map((w) => w.state)).toEqual([null, null]);
  });

  it("ongoing, all done, older API and later rounds", () => {
    const ongoing = assignment({
      weekOfProgramme: { week: 3, of: null },
      next: { workoutId: "w", workoutName: "Upper A", number: 9, of: null },
    });
    expect(programmeLine(detail({ durationWeeks: null }), ongoing)).toBe(
      "Week 3 · 4 a week · workout 9",
    );
    const done = assignment({ next: null });
    expect(programmeLine(detail(), done)).toBe(
      "Week 6 of 12 · 4 a week · all workouts done",
    );
    expect(workoutStates(3, done)).toEqual(["done", "done", "done"]);
    expect(
      workoutStates(3, assignment({ scheduleMode: undefined })),
    ).toBeNull();
    const round = assignment({
      next: { workoutId: "w", workoutName: "x", number: 5, of: 12 },
    });
    expect(workoutStates(4, round)).toEqual([
      "next",
      "later",
      "later",
      "later",
    ]);
    expect(
      programmeLine(
        detail({ workouts: [] }),
        assignment({ scheduleMode: undefined, weekOfProgramme: undefined }),
      ),
    ).toBe("Week 6 of 12 · 4 a week · 0 workouts");
  });

  it("other clients and finished assignments are left out", () => {
    expect(clientProgrammes([detail()], "someone-else")).toEqual([]);
    const finished = detail({
      assignments: [assignment({ status: "completed" })],
    });
    expect(clientProgrammes([finished], SAM)).toEqual([]);
  });

  it("single workouts and copy", () => {
    expect(
      singleWorkouts([open(), open({ isProgrammeOccurrence: true })]),
    ).toHaveLength(1);
    expect(singleWorkoutMeta(open({ dueDate: "2026-12-03" }))).toBe(
      "Single workout · due 3 Dec",
    );
    expect(singleWorkoutMeta(open({ dueDate: "soon" }))).toBe(
      "Single workout · due soon",
    );
    expect(minutesLine(null)).toBe("");
    expect(minutesLine(40)).toBe("about 40 min");
  });

  it("K3a block lines: closed line and workout rows, never a day or time (PER-204)", () => {
    const [seq] = clientProgrammes([detail()], SAM);
    expect(collapsedProgrammeLine(seq!)).toBe(
      "Week 6 of 12 · 2 workouts · next: Lower A",
    );
    const [allDone] = clientProgrammes(
      [detail({ assignments: [assignment({ next: null })] })],
      SAM,
    );
    expect(collapsedProgrammeLine(allDone!)).toBe(
      "Week 6 of 12 · 2 workouts · all workouts done",
    );
    const [dated] = clientProgrammes(
      [
        detail({
          durationWeeks: null,
          assignments: [
            assignment({
              scheduleMode: "dated",
              weekOfProgramme: { week: 3, of: null },
            }),
          ],
        }),
      ],
      SAM,
    );
    expect(collapsedProgrammeLine(dated!)).toBe("Week 3 · 2 workouts");

    expect(programmeWorkoutLine(6, 60, "done")).toBe("6 exercises · Done");
    expect(programmeWorkoutLine(1, null, "next")).toBe("1 exercise · Next");
    expect(programmeWorkoutLine(7, 50, "later")).toBe("7 exercises");
    expect(programmeWorkoutLine(null, 55, "next")).toBe("about 55 min · Next");
    expect(programmeWorkoutLine(null, null, null)).toBe("");
  });
});

describe("libraryApi.clientSingleWorkouts (PER-140)", () => {
  it("reads only the client's single workouts from the existing route", async () => {
    vi.stubEnv("VITE_CORE_API_URL", "https://api.test/");
    const rows = [open()];
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ data: { assignments: rows } })),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(libraryApi.clientSingleWorkouts("c 1")).resolves.toEqual(rows);
    const [url, init] = (
      fetchMock.mock.calls as unknown as [string, RequestInit][]
    )[0]!;
    expect(url).toBe(
      "https://api.test/trainers/me/clients/c%201/workout-assignments?scope=single",
    );
    expect(init?.method ?? "GET").toBe("GET");
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
