import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { ProgrammeBuilderContainer } from "../library/ProgrammeBuilderContainer";
import { ProgrammeDetailContainer } from "../library/ProgrammeDetailContainer";
import { ProgrammesLibraryContainer } from "../library/ProgrammesLibraryContainer";
import { builderNote } from "../library/programmes";
import { PerParam } from "../library/PerParam";
import {
  ROSTER,
  apiError,
  currentPath,
  fakeApi,
  renderCoach,
  setOnline,
} from "./helpers";
import {
  PROGRAMMES,
  SAM,
  WORKOUTS,
  assignment,
  detail,
  exercise,
  fakeLibraryApi,
  summary,
  workout,
  type FakeLibraryApi,
} from "./libraryFixtures";

const NOTE = builderNote();

// The builder flows click through many steps; give them room on a busy CI box.
vi.setConfig({ testTimeout: 20_000 });

const ROSTER_MORE = {
  ...ROSTER,
  data: [
    ...ROSTER.data,
    {
      id: "client-beth",
      name: "Beth Collins",
      initials: "BC",
      avatarUrl: null,
      status: "active" as const,
      programLabel: null,
      lastSeenAt: null,
    },
    {
      id: "client-amir",
      name: "Amir Rahman",
      initials: "AR",
      avatarUrl: null,
      status: "active" as const,
      programLabel: null,
      lastSeenAt: null,
    },
  ],
};

function openList(library: FakeLibraryApi) {
  return renderCoach(<ProgrammesLibraryContainer />, {
    route: "/coach/library/programmes",
    path: "/coach/library/programmes",
    api: fakeApi({ roster: vi.fn().mockResolvedValue(ROSTER_MORE) }),
    library,
  });
}

function openDetail(library: FakeLibraryApi, id = "prog-lean") {
  return renderCoach(<ProgrammeDetailContainer />, {
    route: `/coach/library/programmes/${id}`,
    path: "/coach/library/programmes/:programId",
    api: fakeApi({ roster: vi.fn().mockResolvedValue(ROSTER_MORE) }),
    library,
  });
}

function openBuilder(library: FakeLibraryApi, id?: string) {
  return renderCoach(<ProgrammeBuilderContainer />, {
    route: id
      ? `/coach/library/programmes/${id}/edit`
      : "/coach/library/programmes/new",
    path: id
      ? "/coach/library/programmes/:programId/edit"
      : "/coach/library/programmes/new",
    api: fakeApi(),
    library,
  });
}

/** A client row's subline, by its whole text (the Next pill is its own span). */
function subline(text: string): HTMLElement {
  return screen.getByText(
    (_, el) => !!el && el.classList.contains("s") && el.textContent === text,
  );
}

beforeEach(() => setOnline(true));
afterEach(() => {
  cleanup();
  setOnline(true);
});

describe("C12a Library → Programmes", () => {
  it("lists active programmes in a table, with the shipped tab order", async () => {
    openList(
      fakeLibraryApi({ programmes: vi.fn().mockResolvedValue(PROGRAMMES) }),
    );
    expect(await screen.findByText("Lean bulk · Upper / Lower")).toBeTruthy();
    // C12a: Workouts and Programmes carry their counts once loaded.
    await waitFor(() =>
      expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
        "Workouts 0",
        "Programmes 2",
        "Meal plans",
        "Forms",
        "Resources",
      ]),
    );
    expect(
      screen
        .getByRole("tab", { name: /^Programmes\s*2$/ })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("12 wk · 4 a week").className).toBe("lib-len");
    expect(screen.getByRole("radio", { name: "Active 1" })).toBeTruthy();
    // Drafts: no one on it.
    fireEvent.click(screen.getByRole("radio", { name: "Drafts 1" }));
    expect(screen.getByText("Hypertrophy PPL")).toBeTruthy();
    expect(screen.getByText("Ongoing · 3 a week")).toBeTruthy();
    expect(screen.queryByText("Lean bulk · Upper / Lower")).toBeNull();
  });

  it("C12a rows: a chevron, round Assign / Duplicate / More, violet clients, the hint below", async () => {
    openList(
      fakeLibraryApi({
        programmes: vi.fn().mockResolvedValue(PROGRAMMES),
        workouts: vi.fn().mockResolvedValue(WORKOUTS),
      }),
    );
    const name = await screen.findByText("Lean bulk · Upper / Lower");
    const row = name.closest("tr")!;
    expect(row.querySelector(".lib-chev svg")).toBeTruthy();
    for (const label of [
      "Assign Lean bulk · Upper / Lower",
      "Duplicate Lean bulk · Upper / Lower",
      "More for Lean bulk · Upper / Lower",
    ]) {
      const b = within(row).getByRole("button", { name: label });
      expect(b.className).toBe("lib-round");
      expect(b.querySelector("svg")).toBeTruthy();
    }
    const cells = row.querySelectorAll("td");
    expect(cells[3]!.className).toBe("mono lib-on");
    expect(cells[3]!.textContent).toBe("2");
    expect(
      screen.getByText(
        "Open a programme to see its workouts in order and who is on it. Hover a row for Assign and Duplicate.",
      ),
    ).toBeTruthy();
    expect(
      await screen.findByRole("tab", {
        name: new RegExp(`^Workouts\\s*${WORKOUTS.length}$`),
      }),
    ).toBeTruthy();
    // Drafts have no one on them: the count is quiet.
    fireEvent.click(screen.getByRole("radio", { name: "Drafts 1" }));
    const draft = screen.getByText("Hypertrophy PPL").closest("tr")!;
    expect(draft.querySelectorAll("td")[3]!.className).toBe("mono lib-on none");
  });

  it("S1: no programmes yet", async () => {
    openList(fakeLibraryApi());
    expect(await screen.findByText("No programmes yet")).toBeTruthy();
    // The header button and the empty-state button both create.
    fireEvent.click(
      screen.getAllByRole("button", { name: "New programme" })[1]!,
    );
    expect(currentPath()).toBe("/coach/library/programmes/new");
  });

  it("S3: a search with no match, then Clear search", async () => {
    openList(
      fakeLibraryApi({ programmes: vi.fn().mockResolvedValue(PROGRAMMES) }),
    );
    fireEvent.change(await screen.findByPlaceholderText("Search programmes"), {
      target: { value: "deadlift" },
    });
    expect(screen.getByText("No programmes match those filters.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Lean bulk · Upper / Lower")).toBeTruthy();
  });

  it("S3: an empty Drafts filter clears to Active", async () => {
    openList(
      fakeLibraryApi({ programmes: vi.fn().mockResolvedValue([summary()]) }),
    );
    fireEvent.click(await screen.findByRole("radio", { name: "Drafts 0" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Lean bulk · Upper / Lower")).toBeTruthy();
  });

  it("S3: an empty Active filter clears to Drafts", async () => {
    openList(
      fakeLibraryApi({
        programmes: vi.fn().mockResolvedValue([PROGRAMMES[1]!]),
      }),
    );
    expect(await screen.findByRole("radio", { name: "Active 0" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(await screen.findByText("Hypertrophy PPL")).toBeTruthy();
  });

  it("S4 loading, then S5 couldn't load with Try again", async () => {
    const programmes = vi
      .fn()
      .mockRejectedValueOnce(apiError(500, null))
      .mockResolvedValue(PROGRAMMES);
    openList(fakeLibraryApi({ programmes }));
    expect(
      screen.getByRole("status", { name: "Loading your programmes" }),
    ).toBeTruthy();
    expect(
      await screen.findByText(
        "Couldn’t load your programmes. Check your connection and try again.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Lean bulk · Upper / Lower")).toBeTruthy();
  });

  it("S6: offline shows what was loaded and switches changes off", async () => {
    openList(
      fakeLibraryApi({ programmes: vi.fn().mockResolvedValue(PROGRAMMES) }),
    );
    await screen.findByText("Lean bulk · Upper / Lower");
    setOnline(false);
    expect(
      await screen.findByText(/Offline · showing your programmes as of/),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "New programme",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole("button", {
          name: "Assign Lean bulk · Upper / Lower",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("opens a programme from its row", async () => {
    openList(
      fakeLibraryApi({ programmes: vi.fn().mockResolvedValue(PROGRAMMES) }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Lean bulk · Upper / Lower" }),
    );
    expect(currentPath()).toBe("/coach/library/programmes/prog-lean");
  });

  it("S11: delete is blocked while clients are on it (keeps the 409)", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue(PROGRAMMES),
    });
    openList(library);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "More for Lean bulk · Upper / Lower",
      }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dlg = await screen.findByRole("dialog", {
      name: "Remove clients first",
    });
    expect(
      within(dlg).getByText(
        /Sam Patel and 1 other are on this programme\. Remove them/,
      ),
    ).toBeTruthy();
    expect(library.deleteProgramme).not.toHaveBeenCalled();
    fireEvent.click(within(dlg).getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("S11 when the read fails, and Open programme from the dialog", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue(PROGRAMMES),
      programme: vi.fn().mockRejectedValue(apiError(500, null)),
    });
    openList(library);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "More for Lean bulk · Upper / Lower",
      }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dlg = await screen.findByRole("dialog", {
      name: "Remove clients first",
    });
    expect(
      within(dlg).getByText(/Clients are on this programme\./),
    ).toBeTruthy();
    fireEvent.click(
      within(dlg).getByRole("button", { name: "Open programme" }),
    );
    expect(currentPath()).toBe("/coach/library/programmes/prog-lean");
  });

  it("S12: delete a programme no one is on", async () => {
    const programmes = vi
      .fn()
      .mockResolvedValueOnce(PROGRAMMES)
      .mockResolvedValue([PROGRAMMES[0]]);
    const library = fakeLibraryApi({ programmes });
    openList(library);
    fireEvent.click(await screen.findByRole("radio", { name: "Drafts 1" }));
    fireEvent.click(
      screen.getByRole("button", { name: "More for Hypertrophy PPL" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dlg = screen.getByRole("dialog", { name: "Delete Hypertrophy PPL?" });
    expect(
      within(dlg).getByText(
        "It leaves your library. The workouts in it stay in Workouts.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(library.deleteProgramme).toHaveBeenCalledWith("prog-ppl"),
    );
    expect(await screen.findByText("Programme deleted")).toBeTruthy();
  });

  it("S12 cancel, a 409 race turns into S11, and other failures say so", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue(PROGRAMMES),
      deleteProgramme: vi
        .fn()
        .mockRejectedValueOnce(
          apiError(409, { code: "PROGRAM_HAS_LIVE_ASSIGNMENTS" }),
        )
        .mockRejectedValueOnce(apiError(500, null))
        .mockRejectedValueOnce(apiError(0, null, true)),
    });
    openList(library);
    fireEvent.click(await screen.findByRole("radio", { name: "Drafts 1" }));
    const ask = () => {
      fireEvent.click(
        screen.getByRole("button", { name: "More for Hypertrophy PPL" }),
      );
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    };
    ask();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    ask();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(
      await screen.findByRole("dialog", { name: "Remove clients first" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    ask();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(
      await screen.findByText("We couldn’t delete that programme. Try again."),
    ).toBeTruthy();
    ask();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(
      await screen.findByText(
        "You’re offline. Deleting a programme needs a connection.",
      ),
    ).toBeTruthy();
  });

  it("Duplicate creates 'Copy of …' with the same workouts", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue(PROGRAMMES),
      createProgramme: vi
        .fn()
        .mockResolvedValue(
          detail({ id: "copy", name: "Copy of Lean bulk · Upper / Lower" }),
        ),
    });
    openList(library);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Duplicate Lean bulk · Upper / Lower",
      }),
    );
    await waitFor(() =>
      expect(library.createProgramme).toHaveBeenCalledWith({
        name: "Copy of Lean bulk · Upper / Lower",
        description: "Four days a week, upper and lower split.",
        durationWeeks: 12,
        daysPerWeek: 4,
        workoutIds: ["w-upper-a", "w-lower-a"],
      }),
    );
    expect(
      await screen.findByText("Created Copy of Lean bulk · Upper / Lower"),
    ).toBeTruthy();
  });

  it("a double-click on Duplicate makes one copy", async () => {
    let finish: (v: ReturnType<typeof detail>) => void = () => {};
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue(PROGRAMMES),
      createProgramme: vi.fn(
        () =>
          new Promise<ReturnType<typeof detail>>((r) => {
            finish = r;
          }),
      ),
    });
    openList(library);
    const btn = await screen.findByRole("button", {
      name: "Duplicate Lean bulk · Upper / Lower",
    });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => expect(library.createProgramme).toHaveBeenCalled());
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(btn);
    finish(detail({ id: "copy", name: "Copy of Lean bulk · Upper / Lower" }));
    expect(
      await screen.findByText("Created Copy of Lean bulk · Upper / Lower"),
    ).toBeTruthy();
    expect(library.createProgramme).toHaveBeenCalledTimes(1);
    expect((btn as HTMLButtonElement).disabled).toBe(false);
  });

  it("Duplicate failures show a banner", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue(PROGRAMMES),
      createProgramme: vi
        .fn()
        .mockRejectedValueOnce(apiError(0, null, true))
        .mockRejectedValueOnce(apiError(500, null)),
    });
    openList(library);
    const btn = await screen.findByRole("button", {
      name: "Duplicate Lean bulk · Upper / Lower",
    });
    fireEvent.click(btn);
    expect(
      await screen.findByText(
        "You’re offline. Duplicating needs a connection.",
      ),
    ).toBeTruthy();
    fireEvent.click(btn);
    expect(
      await screen.findByText(
        "We couldn’t duplicate that programme. Try again.",
      ),
    ).toBeTruthy();
  });
});

describe("C12d Assign programme (several clients, no start date)", () => {
  it("assigns several clients with the two switches, and no startDate", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue(PROGRAMMES),
    });
    openList(library);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Assign Lean bulk · Upper / Lower",
      }),
    );
    const dlg = await screen.findByRole("dialog", { name: "Assign programme" });
    expect(
      await within(dlg).findByText("Lean bulk · Upper / Lower · 48 workouts"),
    ).toBeTruthy();
    // Sam is already on it.
    const sam = within(dlg).getByRole("checkbox", { name: /Sam Patel/ });
    await waitFor(() => expect((sam as HTMLInputElement).disabled).toBe(true));
    expect(within(dlg).getByText("Already on this programme")).toBeTruthy();
    // Nothing picked: react-hook-form says so.
    fireEvent.click(
      within(dlg).getByRole("button", { name: "Assign programme" }),
    );
    expect(
      await within(dlg).findByText("Pick at least one client."),
    ).toBeTruthy();
    fireEvent.click(
      within(dlg).getByRole("checkbox", { name: /Beth Collins/ }),
    );
    expect(
      within(dlg).getByText(
        "Beth starts at workout 1 and does them in order. Next moves on each time they finish one. No start date.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("checkbox", { name: /Amir Rahman/ }));
    expect(
      within(dlg).getByText(/^Each client starts at workout 1/),
    ).toBeTruthy();
    fireEvent.click(
      within(dlg).getByRole("switch", { name: "Show in workouts library" }),
    );
    fireEvent.click(
      within(dlg).getByRole("button", { name: "Assign to 2 clients" }),
    );
    await waitFor(() =>
      expect(library.assignProgramme).toHaveBeenCalledTimes(2),
    );
    expect(library.assignProgramme).toHaveBeenCalledWith("prog-lean", {
      clientId: "client-beth",
      showInPlan: true,
      showInLibrary: false,
    });
    expect(await screen.findByText("Assigned to 2 clients")).toBeTruthy();
  });

  it("S10: refusals are listed per client and stay picked", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue(PROGRAMMES),
      assignProgramme: vi
        .fn()
        .mockRejectedValueOnce(apiError(409, { code: "already_assigned" }))
        .mockResolvedValueOnce(undefined)
        .mockResolvedValue(undefined),
    });
    openList(library);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Assign Lean bulk · Upper / Lower",
      }),
    );
    const dlg = await screen.findByRole("dialog", { name: "Assign programme" });
    fireEvent.click(
      await within(dlg).findByRole("checkbox", { name: /Beth Collins/ }),
    );
    fireEvent.click(within(dlg).getByRole("checkbox", { name: /Amir Rahman/ }));
    fireEvent.click(
      within(dlg).getByRole("button", { name: "Assign to 2 clients" }),
    );
    expect(
      await within(dlg).findByText(
        "Beth Collins: This client already has this programme active.",
      ),
    ).toBeTruthy();
    // Amir went through; only Beth stays picked.
    expect(
      (
        within(dlg).getByRole("checkbox", {
          name: /Amir Rahman/,
        }) as HTMLInputElement
      ).checked,
    ).toBe(false);
    fireEvent.click(
      within(dlg).getByRole("button", { name: "Assign programme" }),
    );
    expect(await screen.findByText("Assigned to Beth Collins")).toBeTruthy();
  });

  it("S10 offline, search, and Cancel", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue(PROGRAMMES),
      assignProgramme: vi.fn().mockRejectedValue(apiError(0, null, true)),
    });
    openList(library);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Assign Lean bulk · Upper / Lower",
      }),
    );
    const dlg = await screen.findByRole("dialog", { name: "Assign programme" });
    fireEvent.change(within(dlg).getByPlaceholderText("Search your clients"), {
      target: { value: "zz" },
    });
    expect(await within(dlg).findByText("No clients match.")).toBeTruthy();
    fireEvent.change(within(dlg).getByPlaceholderText("Search your clients"), {
      target: { value: "beth" },
    });
    fireEvent.click(
      within(dlg).getByRole("checkbox", { name: /Beth Collins/ }),
    );
    // Unpick and pick again.
    fireEvent.click(
      within(dlg).getByRole("checkbox", { name: /Beth Collins/ }),
    );
    fireEvent.click(
      within(dlg).getByRole("checkbox", { name: /Beth Collins/ }),
    );
    fireEvent.click(
      within(dlg).getByRole("switch", { name: "Show in training plan" }),
    );
    fireEvent.click(
      within(dlg).getByRole("button", { name: "Assign programme" }),
    );
    expect(
      await within(dlg).findByText(/You’re offline\. Assigning needs/),
    ).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("C12b Programme detail", () => {
  it("shows workouts in order, the cycle, and each client's Next", async () => {
    openDetail(
      fakeLibraryApi({ workouts: vi.fn().mockResolvedValue(WORKOUTS) }),
    );
    expect(
      await screen.findByRole("heading", { name: "Lean bulk · Upper / Lower" }),
    ).toBeTruthy();
    expect(screen.getByText("Workouts in all")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Clients on it" })).toBeTruthy();
    expect(
      screen.getByText("Repeats as a cycle · 24 rounds · 48 workouts in all"),
    ).toBeTruthy();
    // C12b: a Next pill, where they're up to, and a bar of the share done.
    const sam = subline("Next Lower A · workout 22 of 48");
    expect(within(sam).getByText("Next").className).toBe("lib-nextpl");
    const samRow = sam.closest<HTMLElement>(".lib-client")!;
    expect(
      samRow.querySelector<HTMLElement>(".lib-bar > span")!.style.width,
    ).toBe("44%");
    const priya = subline("Next Upper A · workout 9 of 48");
    expect(
      priya
        .closest(".lib-client")!
        .querySelector<HTMLElement>(".lib-bar > span")!.style.width,
    ).toBe("17%");
    // Remove is a round × (shown on hover), not red text.
    const remove = within(samRow).getByRole("button", {
      name: "Remove Sam Patel from this programme",
    });
    expect(remove.className).toBe("lib-round");
    expect(remove.textContent).toBe("");
    // Section heads are the canvas's 15px .st, not page-size headings.
    expect(
      screen.getByRole("heading", { name: "Workouts in order" }).className,
    ).toBe("st");
    // A client who left the programme isn't listed.
    expect(screen.queryByText("Old Client")).toBeNull();
    // The first workout opens to its exercises with reps per set.
    expect(await screen.findByText("4 sets · 8, 6, 6, 6")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Upper A" }));
    expect(currentPath()).toBe("/coach/library/workouts?workout=w-upper-a");
  });

  it("opens and closes workouts; no dates or weekdays anywhere", async () => {
    const { container } = openDetail(fakeLibraryApi());
    await screen.findByText("Lower A");
    fireEvent.click(screen.getByRole("button", { name: /Lower A/ }));
    expect(screen.getByText("Exercises load with your workouts.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Lower A/ }));
    expect(screen.queryByText("Exercises load with your workouts.")).toBeNull();
    expect(container.textContent).not.toMatch(
      /Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|start date/i,
    );
  });

  it("S15 one workout, one client; S16 ongoing with no 'of N'", async () => {
    openDetail(
      fakeLibraryApi({
        programme: vi.fn().mockResolvedValue(
          detail({
            name: "Return to running",
            durationWeeks: 6,
            daysPerWeek: 3,
            workouts: [
              {
                id: "x",
                workoutId: "w-run",
                position: 0,
                name: "Easy run · 30 min",
                estimatedDurationMinutes: 30,
              },
            ],
            assignments: [assignment()],
          }),
        ),
      }),
    );
    expect(
      await screen.findByText("Repeats · 18 workouts in all"),
    ).toBeTruthy();
    expect(screen.getByText("Client on it")).toBeTruthy();
    cleanup();
    openDetail(
      fakeLibraryApi({
        programme: vi.fn().mockResolvedValue(
          detail({
            durationWeeks: null,
            description: null,
            assignments: [
              assignment({
                next: {
                  workoutId: "w",
                  workoutName: "Mobility reset",
                  number: 11,
                  of: null,
                },
              }),
            ],
          }),
        ),
      }),
    );
    await waitFor(() => subline("Next Mobility reset · workout 11"));
    // Ongoing: no "of N", so no bar.
    expect(document.querySelector(".lib-bar")).toBeNull();
    expect(screen.getByText("Ongoing")).toBeTruthy();
    expect(screen.queryByText("Workouts in all")).toBeNull();
  });

  it("a client with no name or next workout, and an exercise with no name (PER-211)", async () => {
    openDetail(
      fakeLibraryApi({
        programme: vi.fn().mockResolvedValue(
          detail({
            assignments: [assignment({ clientName: "", next: undefined })],
          }),
        ),
        workouts: vi
          .fn()
          .mockResolvedValue([
            workout({ exercises: [exercise({ exercise: null })] }),
            ...WORKOUTS.slice(1),
          ]),
      }),
    );
    // The first workout opens: an exercise the API can't name still shows.
    expect(await screen.findByText("Exercise")).toBeTruthy();
    const remove = screen.getByRole("button", {
      name: "Remove client from this programme",
    });
    const row = remove.closest<HTMLElement>(".lib-client")!;
    expect(within(row).getByText("Client")).toBeTruthy();
    // No next workout: no Next pill and no bar.
    expect(row.querySelector(".lib-nextpl")).toBeNull();
    expect(row.querySelector(".lib-bar")).toBeNull();
    fireEvent.click(remove);
    expect(
      screen.getByRole("dialog", { name: "Remove this client?" }),
    ).toBeTruthy();
  });

  it("an empty programme and no one on it", async () => {
    openDetail(
      fakeLibraryApi({
        programme: vi
          .fn()
          .mockResolvedValue(detail({ workouts: [], assignments: [] })),
      }),
    );
    expect(
      await screen.findByText(
        "No workouts yet. Add one in Edit before you assign it.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("No one is on this programme yet.")).toBeTruthy();
  });

  it("removes a client after confirming", async () => {
    const library = fakeLibraryApi();
    openDetail(library);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Remove Sam Patel from this programme",
      }),
    );
    const dlg = screen.getByRole("dialog", { name: "Remove Sam Patel?" });
    fireEvent.click(within(dlg).getByRole("button", { name: "Cancel" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Remove Sam Patel from this programme",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(library.unassignProgramme).toHaveBeenCalledWith(
        "prog-lean",
        "pa-sam",
      ),
    );
    expect(await screen.findByText("Sam Patel removed")).toBeTruthy();
  });

  it("says when removing fails, online or off", async () => {
    const library = fakeLibraryApi({
      unassignProgramme: vi
        .fn()
        .mockRejectedValueOnce(apiError(500, null))
        .mockRejectedValueOnce(apiError(0, null, true)),
    });
    openDetail(library);
    const remove = async () => {
      fireEvent.click(
        await screen.findByRole("button", {
          name: "Remove Sam Patel from this programme",
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    };
    await remove();
    expect(
      await screen.findByText("We couldn’t remove that client. Try again."),
    ).toBeTruthy();
    await remove();
    expect(
      await screen.findByText(
        "You’re offline. Removing a client needs a connection.",
      ),
    ).toBeTruthy();
  });

  it("Edit, Assign and Duplicate from the header", async () => {
    const library = fakeLibraryApi({
      createProgramme: vi.fn().mockResolvedValue(detail({ id: "copy-2" })),
    });
    openDetail(library);
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "Assign" }))[0]!,
    );
    expect(
      await screen.findByRole("dialog", { name: "Assign programme" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    await waitFor(() =>
      expect(currentPath()).toBe("/coach/library/programmes/copy-2"),
    );
  });

  it("a double-click on the header Duplicate makes one copy", async () => {
    let finish: (v: ReturnType<typeof detail>) => void = () => {};
    const library = fakeLibraryApi({
      createProgramme: vi.fn(
        () =>
          new Promise<ReturnType<typeof detail>>((r) => {
            finish = r;
          }),
      ),
    });
    openDetail(library);
    const btn = await screen.findByRole("button", { name: "Duplicate" });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => expect(library.createProgramme).toHaveBeenCalled());
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    finish(detail({ id: "copy-3" }));
    await waitFor(() =>
      expect(currentPath()).toBe("/coach/library/programmes/copy-3"),
    );
    expect(library.createProgramme).toHaveBeenCalledTimes(1);
  });

  it("Edit order goes to the builder; Assign from Clients on it", async () => {
    openDetail(fakeLibraryApi());
    fireEvent.click(await screen.findByRole("button", { name: "Edit order" }));
    expect(currentPath()).toBe("/coach/library/programmes/prog-lean/edit");
  });

  it("assigns from the detail and shows the toast", async () => {
    const library = fakeLibraryApi();
    renderCoach(<ProgrammeDetailContainer />, {
      route: "/coach/library/programmes/prog-lean",
      path: "/coach/library/programmes/:programId",
      api: fakeApi({ roster: vi.fn().mockResolvedValue(ROSTER_MORE) }),
      library,
    });
    const assignLinks = await screen.findAllByRole("button", {
      name: "Assign",
    });
    fireEvent.click(assignLinks[assignLinks.length - 1]!);
    const dlg = await screen.findByRole("dialog", { name: "Assign programme" });
    fireEvent.click(
      await within(dlg).findByRole("checkbox", { name: /Beth Collins/ }),
    );
    fireEvent.click(
      within(dlg).getByRole("button", { name: "Assign programme" }),
    );
    expect(await screen.findByText("Assigned to Beth Collins")).toBeTruthy();
  });

  it("not found, couldn't load, and offline", async () => {
    const programme = vi
      .fn()
      .mockRejectedValueOnce(apiError(404, { code: "not_found" }))
      .mockRejectedValueOnce(apiError(500, null))
      .mockResolvedValue(detail());
    openDetail(fakeLibraryApi({ programme }));
    expect(
      await screen.findByText("This programme isn’t in your library."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText(
        "Couldn’t load this programme. Check your connection and try again.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { name: "Lean bulk · Upper / Lower" });
    setOnline(false);
    expect(await screen.findByText(/Offline · showing Lean bulk/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit order" })).toBeNull();
  });
});

describe("C12c Programme builder", () => {
  it("creates a programme: fields, order, How it runs, Save", async () => {
    const library = fakeLibraryApi({
      workouts: vi.fn().mockResolvedValue(WORKOUTS),
      createProgramme: vi.fn().mockResolvedValue(detail({ id: "new-1" })),
    });
    openBuilder(library);
    expect(
      await screen.findByText("New programme", { selector: "p" }),
    ).toBeTruthy();
    expect(screen.getByText(NOTE)).toBeTruthy();
    expect(NOTE).toBe(
      "Changes apply to each client's next workout onward. Workouts they've already done stay as they are.",
    );
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Strength block" },
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "Top sets climb." },
    });
    fireEvent.change(screen.getByLabelText("Weeks"), {
      target: { value: "8" },
    });
    fireEvent.click(screen.getByRole("button", { name: "More days" }));
    // C12h: add two workouts (the same one may appear twice).
    fireEvent.click(screen.getByRole("button", { name: "Add workout" }));
    const dlg = await screen.findByRole("dialog", { name: "Add a workout" });
    expect(within(dlg).getByText("2 exercises · 7 sets")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Add Upper A" }));
    fireEvent.click(screen.getByRole("button", { name: "Add workout" }));
    fireEvent.change(screen.getByPlaceholderText("Search workouts"), {
      target: { value: "lower" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add Lower A" }));
    // How it runs: Next on the first, then the run line.
    const runs = screen.getByRole("complementary");
    expect(within(runs).getByText("Next")).toBeTruthy();
    expect(
      within(runs).getByText("Then repeats · 32 workouts over 8 weeks"),
    ).toBeTruthy();
    // Keyboard reorder on the handle.
    fireEvent.keyDown(
      screen.getByRole("button", { name: /Move Lower A, workout 2 of 2/ }),
      {
        key: "ArrowUp",
      },
    );
    const order = within(
      screen.getByRole("list", { name: "Workouts in order" }),
    )
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(order[0]).toMatch(/Lower A/);
    fireEvent.click(screen.getByRole("button", { name: "Create programme" }));
    await waitFor(() =>
      expect(library.createProgramme).toHaveBeenCalledWith({
        name: "Strength block",
        description: "Top sets climb.",
        durationWeeks: 8,
        daysPerWeek: 4,
        workoutIds: ["w-lower-a", "w-upper-a"],
      }),
    );
    await waitFor(() =>
      expect(currentPath()).toBe("/coach/library/programmes/new-1"),
    );
  });

  it("S8: can't save yet, in the canvas copy", async () => {
    const library = fakeLibraryApi();
    openBuilder(library);
    fireEvent.change(await screen.findByLabelText("Weeks"), {
      target: { value: "120" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create programme" }));
    expect(await screen.findByText("Give the programme a name.")).toBeTruthy();
    expect(screen.getByText("Between 1 and 104 weeks.")).toBeTruthy();
    expect(
      screen.getByText("Add at least one workout to assign this programme."),
    ).toBeTruthy();
    expect(library.createProgramme).not.toHaveBeenCalled();
    // Fixing a field clears its message.
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "X" } });
    await waitFor(() =>
      expect(screen.queryByText("Give the programme a name.")).toBeNull(),
    );
    // Ongoing hides weeks and drops its error.
    fireEvent.click(screen.getByRole("radio", { name: "Ongoing" }));
    expect(screen.queryByLabelText("Weeks")).toBeNull();
    expect(screen.getByText("Add a workout to see the order.")).toBeTruthy();
  });

  it("maps the server's 422s onto the fields", async () => {
    const library = fakeLibraryApi({
      workouts: vi.fn().mockResolvedValue(WORKOUTS),
      createProgramme: vi
        .fn()
        .mockRejectedValueOnce(
          apiError(422, {
            validation: [{ path: "/durationWeeks", message: "x" }],
          }),
        )
        .mockRejectedValueOnce(apiError(422, { code: "invalid_workouts" })),
    });
    openBuilder(library);
    fireEvent.change(await screen.findByLabelText("Name"), {
      target: { value: "A" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add workout" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add Upper A" }));
    fireEvent.click(screen.getByRole("button", { name: "Create programme" }));
    expect(await screen.findByText("Between 1 and 104 weeks.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create programme" }));
    expect(
      await screen.findByText(
        "One of these workouts isn't yours any more. Remove it and save.",
      ),
    ).toBeTruthy();
  });

  it("edits a programme: seeds the form, reorders with buttons and drag, saves", async () => {
    const library = fakeLibraryApi({
      workouts: vi.fn().mockResolvedValue(WORKOUTS),
      updateProgramme: vi.fn().mockResolvedValue(detail()),
    });
    openBuilder(library, "prog-lean");
    expect(
      await screen.findByDisplayValue("Lean bulk · Upper / Lower"),
    ).toBeTruthy();
    expect(screen.getByText("Edit programme")).toBeTruthy();
    expect(screen.getByText("Clients on it 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Move Upper A down" }));
    fireEvent.click(screen.getByRole("button", { name: "Move Upper A up" }));
    // Drag Lower A onto the first row.
    const rows = within(
      screen.getByRole("list", { name: "Workouts in order" }),
    ).getAllByRole("listitem");
    const dt = { effectAllowed: "" };
    fireEvent.dragStart(rows[1]!, { dataTransfer: dt });
    fireEvent.dragOver(rows[0]!, { dataTransfer: dt });
    fireEvent.drop(rows[0]!, { dataTransfer: dt });
    fireEvent.dragEnd(rows[1]!, { dataTransfer: dt });
    fireEvent.keyDown(
      screen.getByRole("button", { name: /Move Upper A, workout 2 of 2/ }),
      {
        key: "ArrowDown",
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove Lower A" }));
    fireEvent.click(screen.getByRole("button", { name: "Fewer days" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(library.updateProgramme).toHaveBeenCalledWith("prog-lean", {
        name: "Lean bulk · Upper / Lower",
        description: "Four days a week, upper and lower split.",
        durationWeeks: 12,
        daysPerWeek: 3,
        workoutIds: ["w-upper-a"],
      }),
    );
    await waitFor(() =>
      expect(currentPath()).toBe("/coach/library/programmes/prog-lean"),
    );
  });

  it("S13: Cancel with edits asks first; without edits it just leaves", async () => {
    openBuilder(fakeLibraryApi(), "prog-lean");
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(currentPath()).toBe("/coach/library/programmes/prog-lean");
  });

  it("S13: Keep editing and Discard", async () => {
    openBuilder(fakeLibraryApi());
    fireEvent.change(await screen.findByLabelText("Name"), {
      target: { value: "Draft" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    const dlg = screen.getByRole("dialog", { name: "Discard your changes?" });
    expect(
      within(dlg).getByText("Your edits to this programme won’t be saved."),
    ).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Keep editing" }));
    expect(screen.getByDisplayValue("Draft")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(currentPath()).toBe("/coach/library/programmes");
  });

  it("S14: save failed keeps every edit; offline and 404 say so", async () => {
    const library = fakeLibraryApi({
      workouts: vi.fn().mockResolvedValue(WORKOUTS),
      updateProgramme: vi
        .fn()
        .mockRejectedValueOnce(apiError(500, null))
        .mockRejectedValueOnce(apiError(0, null, true))
        .mockRejectedValueOnce(apiError(404, { code: "not_found" })),
    });
    openBuilder(library, "prog-lean");
    fireEvent.change(await screen.findByLabelText("Name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(
      await screen.findByText(
        "Couldn’t save. Your changes are still here — try again.",
      ),
    ).toBeTruthy();
    expect(screen.getByDisplayValue("Renamed")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(
      await screen.findByText(
        "You’re offline. Your changes stay here; save when you’re back online.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(
      await screen.findByText("This programme isn’t in your library any more."),
    ).toBeTruthy();
  });

  it("offline: Save waits and the notice shows", async () => {
    setOnline(false);
    openBuilder(fakeLibraryApi());
    expect(
      await screen.findByText(
        "You’re offline. Your changes stay here; save when you’re back online.",
      ),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Create programme",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("C12h: Create a workout in place keeps the programme's edits", async () => {
    const made = workout({ id: "w-new", name: "Push day", exercises: [] });
    const library = fakeLibraryApi({
      workouts: vi.fn().mockResolvedValue(WORKOUTS),
      createWorkout: vi.fn().mockResolvedValue(made),
    });
    openBuilder(library);
    fireEvent.change(await screen.findByLabelText("Name"), {
      target: { value: "Block" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add workout" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Create a workout" }),
    );
    // The workout builder, with a way back to the programme.
    expect(
      await screen.findByRole("heading", { name: "Create workout" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Block/ }));
    expect(await screen.findByDisplayValue("Block")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add workout" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Create a workout" }),
    );
    fireEvent.change(await screen.findByLabelText("Workout name *"), {
      target: { value: "Push day" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add exercise" }));
    fireEvent.click(
      await screen.findByRole("checkbox", { name: /Incline DB press/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "Save workout" }));
    await waitFor(() => expect(library.createWorkout).toHaveBeenCalled());
    expect(await screen.findByDisplayValue("Block")).toBeTruthy();
    expect(screen.getAllByText("Push day").length).toBeGreaterThan(0);
  });

  it("not found and couldn't load", async () => {
    const programme = vi
      .fn()
      .mockRejectedValueOnce(apiError(404, null))
      .mockRejectedValueOnce(apiError(500, null))
      .mockResolvedValue(detail());
    openBuilder(fakeLibraryApi({ programme }), "prog-lean");
    expect(
      await screen.findByText("This programme isn’t in your library."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText(/Couldn’t load this programme/),
    ).toBeTruthy();
  });

  it("names workouts it can't find in the list from the programme", async () => {
    openBuilder(fakeLibraryApi(), "prog-lean");
    expect((await screen.findAllByText("Upper A")).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Add workout" }));
    expect(await screen.findByText("No workouts yet.")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Search workouts"), {
      target: { value: "x" },
    });
    expect(screen.getByText("No workouts match.")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Sam's id", () => {
  it("matches the shared roster", () => {
    expect(ROSTER.data[0]!.id).toBe(SAM);
  });
});

describe("row menu and routes", () => {
  it("More → Open, Escape closes the menu, a row click opens", async () => {
    openList(
      fakeLibraryApi({ programmes: vi.fn().mockResolvedValue(PROGRAMMES) }),
    );
    const more = await screen.findByRole("button", {
      name: "More for Lean bulk · Upper / Lower",
    });
    fireEvent.click(more);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(more);
    fireEvent.click(screen.getByRole("menuitem", { name: "Open" }));
    expect(currentPath()).toBe("/coach/library/programmes/prog-lean");
  });

  it("clicking anywhere on a row opens it", async () => {
    openList(
      fakeLibraryApi({ programmes: vi.fn().mockResolvedValue(PROGRAMMES) }),
    );
    fireEvent.click(await screen.findByText("12 wk · 4 a week"));
    expect(currentPath()).toBe("/coach/library/programmes/prog-lean");
  });

  it("PerParam remounts the builder per programme", async () => {
    renderCoach(
      <PerParam name="programId" screen={ProgrammeBuilderContainer} />,
      {
        route: "/coach/library/programmes/prog-lean/edit",
        path: "/coach/library/programmes/:programId/edit",
        api: fakeApi(),
        library: fakeLibraryApi(),
      },
    );
    expect(
      await screen.findByDisplayValue("Lean bulk · Upper / Lower"),
    ).toBeTruthy();
  });
});
