import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { ClientPage } from "../clients/ClientPage";
import {
  assignedLine,
  clientProgrammes,
  minutesLine,
  programmeLine,
  singleWorkoutMeta,
  singleWorkouts,
  workoutStates,
} from "../clients/programmes";
import type { CoachClientAssignment } from "../library/types";
import { libraryApi } from "../library/api";
import {
  CLIENT_ID,
  apiError,
  fakeApi,
  renderCoach,
  setOnline,
} from "./helpers";
import {
  SAM,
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

function openTraining(library: FakeLibraryApi) {
  return renderCoach(<ClientPage />, {
    route: `/coach/clients/${CLIENT_ID}/training`,
    path: PATH,
    api: fakeApi(),
    library,
  });
}

beforeEach(() => setOnline(true));
afterEach(() => {
  cleanup();
  setOnline(true);
});

describe("C3.1a Programmes (PER-140)", () => {
  it("lists the client's programme in order with Next, and single workouts", async () => {
    const library = fakeLibraryApi({
      programmes: vi
        .fn()
        .mockResolvedValue([
          summary(),
          summary({ id: "prog-draft", activeClientCount: 0 }),
        ]),
      clientSingleWorkouts: vi.fn().mockResolvedValue([open()]),
    });
    openTraining(library);

    const block = await screen.findByRole("group", {
      name: "Lean bulk · Upper / Lower",
    });
    expect(
      within(block).getByText("Week 6 of 12 · 4 a week · workout 22 of 48"),
    ).toBeTruthy();
    const rows = within(block)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    // Workout 22 is the 2nd of a 2-workout cycle: Upper A done, Lower A next.
    expect(rows).toEqual([
      "Upper Aabout 60 min · Done",
      "Lower Aabout 55 min · Next",
    ]);
    expect(screen.getByText("Assigned · 1 programme, 1 workout")).toBeTruthy();
    expect(screen.getByText("Single workout · Any time")).toBeTruthy();
    // Only programmes with clients are read.
    expect(library.programme).toHaveBeenCalledTimes(1);
    expect(library.programme).toHaveBeenCalledWith("prog-lean");
    expect(library.clientSingleWorkouts).toHaveBeenCalledWith(CLIENT_ID);
    // No weekdays or start dates anywhere in the section.
    const section = block.closest("section")!;
    expect(section.textContent).not.toMatch(
      /Mon|Tue|Wed|Thu|Fri|Sat|Sun|starts \d/,
    );
  });

  it("+ Assign: pick a programme, then PER-152's dialog with this client picked, no start date", async () => {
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

    fireEvent.click(await screen.findByRole("button", { name: "+ Assign" }));
    const pick = screen.getByRole("dialog", { name: "Assign programme" });
    // A programme with no workouts can't be assigned, so it isn't offered.
    expect(within(pick).queryByText("Empty")).toBeNull();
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

  it("Cancel closes the picker", async () => {
    openTraining(fakeLibraryApi());
    fireEvent.click(await screen.findByRole("button", { name: "+ Assign" }));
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
      await screen.findByText("Assigned · 1 programme, 2 workouts"),
    ).toBeTruthy();
    expect(screen.getByText("Core finisher")).toBeTruthy();
    expect(screen.getByText("Mobility")).toBeTruthy();
    expect(library.clientSingleWorkouts).toHaveBeenCalledWith(CLIENT_ID);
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
    expect(assignedLine(2, 0)).toBe("Assigned · 2 programmes, 0 workouts");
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
