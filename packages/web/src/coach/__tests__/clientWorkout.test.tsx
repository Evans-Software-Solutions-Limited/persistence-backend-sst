import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Link } from "react-router";
import { focusManager } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clientWorkoutLink,
  readSavedChange,
  type OpenClientWorkout,
} from "../clients/workout/openClientWorkout";
import {
  SaveChangeDialog,
  type SaveChangeDialogProps,
} from "../clients/workout/SaveChangeDialog";
import {
  CLIENT_ROUTES,
  TRAINING,
  UPPER_B,
  fakeClientWorkoutApi,
  finished,
  opened,
  ownVersion,
  row,
  saved,
  type FakeClientWorkoutApi,
} from "./clientWorkoutFixtures";
import {
  apiError,
  currentPath,
  currentState,
  fakeApi,
  renderCoach,
  setOnline,
} from "./helpers";
import {
  EXERCISES,
  SAM,
  detail,
  fakeLibraryApi,
  summary,
} from "./libraryFixtures";

/** PER-262: the workout editor for one client (C13b–g, S1–S6). */

afterEach(() => {
  cleanup();
  setOnline(true);
});

const ASK = {
  from: "message",
  text: "Can I swap the cable curl? My elbow is sore.",
  at: "2026-10-23T10:40:00.000Z",
} as const;
const CHAT = `/coach/clients/${SAM}/messages`;
/** Any page of the coach site, so the chat needn't be mounted. */
const BACK = "/coach/messages";
const MENU = "/coach/library";

function open(
  clientWorkouts: FakeClientWorkoutApi = fakeClientWorkoutApi(),
  context: Partial<OpenClientWorkout> = {},
  library = fakeLibraryApi(),
) {
  const { state } = clientWorkoutLink({
    clientId: SAM,
    workoutId: "w-upper-b",
    ...context,
  });
  const ui = (
    <>
      {/* The site's menu: a router link outside the page's <main>. */}
      <nav>
        <Link to={MENU}>Library menu</Link>
      </nav>
      {CLIENT_ROUTES}
    </>
  );
  renderCoach(ui, {
    route: UPPER_B,
    path: "/coach/*",
    api: fakeApi(),
    library,
    clientWorkouts,
    state,
  });
  return clientWorkouts;
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const dialog = () => screen.getByRole("dialog");
const inDialog = (name: string | RegExp) =>
  fireEvent.click(within(dialog()).getByRole("button", { name }));
const ready = () => screen.findByRole("button", { name: "Swap Cable curl" });

async function swapCurl() {
  await ready();
  press("Swap Cable curl");
  fireEvent.click(
    await within(dialog()).findByRole("radio", { name: /Incline DB press/ }),
  );
  inDialog("Swap exercise");
}

/** Swap, then the save dialog. */
async function toSave() {
  await swapCurl();
  press("Save");
  await screen.findByRole("dialog", { name: "Who gets this change?" });
}

describe("C13b a workout, open for one client", () => {
  it("says whose it is, where it sits, and what they did last time", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue([summary()]),
      programme: vi.fn().mockResolvedValue(detail()),
    });
    open(fakeClientWorkoutApi(), {}, library);
    await ready();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Upper B",
    );
    expect(
      await screen.findByText(
        "For Sam Patel · Lean bulk · Upper / Lower, week 6 of 12 · up next",
      ),
    ).toBeTruthy();
    // Every exercise is closed, and there is nothing to save.
    expect(screen.queryByLabelText("Reps, set 1")).toBeNull();
    expect((button("Save") as HTMLButtonElement).disabled).toBe(true);

    const last = screen.getByRole("region", { name: "Last time Sam did this" });
    expect(
      within(last)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "Bench press92.5 kg × 8 · 95 kg × 6 · 92.5 kg × 5, fewer reps than planned",
      "Cable curl12",
    ]);
    expect(
      within(last).getByText("Sam’s note on Cable curl: “Elbow sore”"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Your Library copy of Upper B is in Lean bulk · Upper / Lower, with 4 clients. When you save, you choose who gets the change.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(last).getByRole("link", { name: "Open it" }));
    expect(currentPath()).toBe(`${TRAINING}/sessions/s-1`);
  });

  it("without the programme read, still names the programme", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi.fn().mockResolvedValue(
          opened({
            isNext: false,
            library: { ...opened().library!, programmes: [], clientCount: 1 },
            lastTime: {
              status: "done",
              session: finished({ notes: "Felt good" }),
            },
          }),
        ),
      }),
    );
    await ready();
    expect(
      screen.getByText("For Sam Patel · Lean bulk · Upper / Lower"),
    ).toBeTruthy();
    expect(screen.getByText("Sam: “Felt good”")).toBeTruthy();
    expect(
      screen.getByText(/^Your Library copy of Upper B is with 1 client\./),
    ).toBeTruthy();
  });

  it.each([
    ["never", "Sam hasn’t done this workout yet."],
    ["not_shared", /Sam/],
  ] as const)("last time: %s", async (status, line) => {
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockResolvedValue(opened({ lastTime: { status, session: null } })),
      }),
    );
    await ready();
    const last = screen.getByRole("region", { name: "Last time Sam did this" });
    expect(within(last).getByText(line, { selector: "p" })).toBeTruthy();
    expect(within(last).queryByRole("link")).toBeNull();
  });

  it("sets each set's reps, adds a note, moves and removes: all counted", async () => {
    const api = open();
    await ready();
    press(/^Bench press/);
    press("Fewer reps, set 1");
    press("More reps, set 2");
    expect(screen.getByText("1 change")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Reps, set 2"), {
      target: { value: "9" },
    });
    press("Add a note");
    fireEvent.change(screen.getByLabelText("Note"), {
      target: { value: "Pause at the bottom" },
    });
    press("Remove Lateral raise");
    expect(screen.getByText("2 changes")).toBeTruthy();

    press("Save");
    fireEvent.click(
      await screen.findByRole("button", { name: "Save for Sam" }),
    );
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    const [, , body] = api.save.mock.calls[0]!;
    expect(body.exercises).toHaveLength(2);
    expect(body.exercises[0]).toMatchObject({
      exerciseId: "ex-Bench press",
      notes: "Pause at the bottom",
      setTargets: [{ reps: 7 }, { reps: 9 }, { reps: 6 }, { reps: 6 }],
    });
  });

  it("adds and removes a set, down to one (PER-232)", async () => {
    const api = open();
    await ready();
    press(/^Bench press/);
    press("Remove set 4");
    expect(screen.queryByLabelText("Reps, set 4")).toBeNull();
    expect(screen.getByText("1 change")).toBeTruthy();
    press("Add set");
    press("Remove set 4");
    press("Remove set 3");
    press("Remove set 2");
    // The last one stays: an exercise with no sets isn't one.
    expect(screen.queryByRole("button", { name: /^Remove set/ })).toBeNull();
    press("Save");
    fireEvent.click(
      await screen.findByRole("button", { name: "Save for Sam" }),
    );
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect(api.save.mock.calls[0]![2].exercises[0].setTargets).toHaveLength(1);
  });

  it("a range keeps both fields while it's typed over", async () => {
    const { workout: w } = opened();
    open(
      fakeClientWorkoutApi({
        open: vi.fn().mockResolvedValue(
          opened({
            workout: {
              ...w,
              exercises: [
                {
                  ...w.exercises[0]!,
                  setTargets: [{ reps: 8, repsMax: 10 }, { reps: 8 }],
                },
                w.exercises[1]!,
              ],
            },
          }),
        ),
      }),
    );
    await ready();
    press(/^Bench press/);
    const top = screen.getAllByRole("spinbutton")[1] as HTMLInputElement;
    expect(top.value).toBe("10");
    top.focus();
    fireEvent.change(top, { target: { value: "" } });
    expect(document.activeElement).toBe(top);
    fireEvent.change(top, { target: { value: "12" } });
    expect(document.activeElement).toBe(top);
    expect(screen.getByText(/8–12/)).toBeTruthy();
  });

  it("a note can be emptied and written again", async () => {
    const { workout: w } = opened();
    open(
      fakeClientWorkoutApi({
        open: vi.fn().mockResolvedValue(
          opened({
            workout: {
              ...w,
              exercises: [
                { ...w.exercises[0]!, notes: "Slow" },
                ...w.exercises.slice(1),
              ],
            },
          }),
        ),
      }),
    );
    await ready();
    press(/^Bench press/);
    const note = screen.getByLabelText<HTMLTextAreaElement>("Note");
    fireEvent.change(note, { target: { value: "" } });
    expect(screen.getByLabelText("Note")).toBe(note);
    fireEvent.change(note, { target: { value: "Pause" } });
    expect(note.value).toBe("Pause");
  });

  it("a coach's own notes from last time aren't the client's words", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi.fn().mockResolvedValue(
          opened({
            lastTime: {
              status: "done",
              session: finished({ loggedBy: "coach", notes: "Good pace" }),
            },
          }),
        ),
      }),
    );
    await ready();
    expect(screen.getByText("“Good pace”")).toBeTruthy();
    expect(screen.getByText("Cable curl: “Elbow sore”")).toBeTruthy();
    expect(screen.queryByText(/^Sam’s note/)).toBeNull();
  });

  it("adds an exercise from the Library's picker", async () => {
    open();
    await ready();
    press("Add exercise");
    fireEvent.click(
      await within(dialog()).findByRole("checkbox", { name: /Dips/ }),
    );
    inDialog(/^Add/);
    expect(
      await screen.findByRole("button", { name: "Swap Dips" }),
    ).toBeTruthy();
    expect(screen.getByText("1 change")).toBeTruthy();
  });

  it("a client of another coach, or a roster that won't load", async () => {
    renderCoach(CLIENT_ROUTES, {
      route: "/coach/clients/nobody/training/workouts/w-1",
      path: "/coach/*",
      api: fakeApi(),
    });
    expect(
      await screen.findByRole("button", { name: "Try again" }),
    ).toBeTruthy();
    expect(screen.queryByText("Save")).toBeNull();
    cleanup();
    const roster = vi.fn().mockRejectedValue(apiError(500, null));
    renderCoach(CLIENT_ROUTES, {
      route: UPPER_B,
      path: "/coach/*",
      api: fakeApi({ roster }),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(roster.mock.calls.length).toBeGreaterThan(1));
  });
});

describe("what the client asked stays in view", () => {
  it("their message, the exercise it's about, and the way back to chat", async () => {
    const api = open(fakeClientWorkoutApi(), {
      ask: { ...ASK, exercise: { id: "ex-Cable curl", name: "Cable curl" } },
      returnTo: BACK,
    });
    const strip = await screen.findByRole("region", { name: /^Sam asked · / });
    expect(
      within(strip).getByText(/^Sam asked about Cable curl · /),
    ).toBeTruthy();
    expect(within(strip).getByText(`“${ASK.text}”`)).toBeTruthy();
    expect(
      within(strip)
        .getByRole("link", { name: "Back to chat" })
        .getAttribute("href"),
    ).toBe(BACK);
    await toSave();
    inDialog("Save for Sam");
    // The push is held for the reply, and the chat gets the change's id.
    await waitFor(() => expect(currentPath()).toBe(BACK));
    expect(api.save.mock.calls[0]![2].replyFollows).toBe(true);
    expect(readSavedChange(currentState())).toEqual({
      changeId: "ch-1",
      clientId: SAM,
      workoutId: "w-sam-upper-b",
      workoutName: "Upper B",
      scope: "client",
      changes: [
        {
          kind: "swapped",
          from: { exerciseId: "ex-Cable curl", name: "Cable curl" },
          to: { exerciseId: "ex-incline", name: "Incline DB press" },
        },
      ],
      clientsChanged: 1,
    });
  });

  it("a check-in's answers, and the way back to it", async () => {
    open(fakeClientWorkoutApi(), {
      ask: { from: "check-in", responseId: "resp-1" },
    });
    const strip = await screen.findByRole("region", { name: "Check-in" });
    expect(await within(strip).findByText(/^Weekly check-in · /)).toBeTruthy();
    expect(within(strip).getAllByRole("term").length).toBeGreaterThan(0);
    expect(
      within(strip)
        .getByRole("link", { name: "Back to check-in" })
        .getAttribute("href"),
    ).toBe(`/coach/clients/${SAM}/check-ins/resp-1`);
  });

  it("without a way back, a message goes to the client's own chat", async () => {
    open(fakeClientWorkoutApi(), { ask: ASK });
    const back = await screen.findByRole("link", { name: "Back to chat" });
    expect(back.getAttribute("href")).toBe(CHAT);
    expect(screen.getByText(/^Sam asked · /)).toBeTruthy();
  });
});

describe("C13c swap an exercise", () => {
  const curl = (over: object) => ({ ...EXERCISES[0]!, ...over });
  const LIST = [
    curl({
      id: "ex-both",
      name: "Chin-up",
      primaryMuscles: ["m-chest", "m-quads"],
    }),
    curl({
      id: "ex-incline",
      description: "Sit back on a 45 degree bench.",
      instructions: "Curl up.\n\nLower slowly.",
    }),
    curl({ id: "ex-Bench press", name: "Bench press" }),
    curl({ id: "ex-Cable curl", name: "Cable curl" }),
  ];
  const library = (over = {}) =>
    fakeLibraryApi({
      exercise: vi
        .fn()
        .mockResolvedValue(curl({ id: "ex-Cable curl", name: "Cable curl" })),
      exercises: vi.fn().mockResolvedValue(LIST),
      ...over,
    });

  it("close matches first, what they've done before, and how to do it", async () => {
    const lib = library();
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockResolvedValue(opened({ doneExerciseIds: ["ex-incline"] })),
      }),
      {},
      lib,
    );
    await ready();
    press("Swap Cable curl");
    const d = screen.getByRole("dialog", { name: "Swap Cable curl" });
    expect(
      within(d).getByText(/^Sets, reps and rest carry over: /),
    ).toBeTruthy();
    const group = await within(d).findByRole("radiogroup", {
      name: "Works the same muscles",
    });
    await within(group).findAllByRole("radio");
    expect(lib.exercises).toHaveBeenCalledWith("", ["m-chest"]);
    const radios = within(group).getAllByRole("radio") as HTMLInputElement[];
    // The exercise itself is left out; the one that shares most is first.
    expect(radios.map((r) => r.closest("label")!.textContent)).toEqual([
      expect.stringMatching(/^Incline DB press.*Sam did this before$/),
      expect.stringMatching(/^Bench press.*Already in/),
      expect.stringMatching(/^Chin-up/),
    ]);
    expect(radios[1]!.disabled).toBe(true);
    const details = within(d).getByRole("button", {
      name: "Details for Incline DB press",
    });
    expect(details.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(details);
    expect(details.getAttribute("aria-expanded")).toBe("true");
    expect(within(d).getByText("Lower slowly.")).toBeTruthy();
    expect(
      (
        within(d).getByRole("button", {
          name: "Swap exercise",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.click(radios[0]!);
    inDialog("Swap exercise");
    // The swap reads on the card, and focus is back on the page.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Was Cable curl")).toBeTruthy();
    expect(button("Swap Incline DB press")).toBeTruthy();
    expect(screen.getByText("1 change")).toBeTruthy();
    // Swapped back, there's nothing to save again.
    press("Swap Incline DB press");
    fireEvent.click(
      await within(dialog()).findByRole("radio", { name: /^Cable curl/ }),
    );
    inDialog("Swap exercise");
    expect(screen.queryByText("1 change")).toBeNull();
  });

  it.each([undefined, []])(
    "no tag when nothing says they've done it (%j)",
    async (doneExerciseIds) => {
      open(
        fakeClientWorkoutApi({
          open: vi.fn().mockResolvedValue(opened({ doneExerciseIds })),
        }),
        {},
        library(),
      );
      await ready();
      press("Swap Cable curl");
      await within(dialog()).findByRole("radio", { name: /^Chin-up/ });
      expect(within(dialog()).queryByText("Sam did this before")).toBeNull();
    },
  );

  it("search looks through all exercises, and a pick searched away is off", async () => {
    const lib = library({
      exercises: vi
        .fn()
        .mockImplementation(async (q: string) => (q ? [] : LIST)),
    });
    open(fakeClientWorkoutApi(), {}, lib);
    await ready();
    press("Swap Cable curl");
    fireEvent.click(
      await within(dialog()).findByRole("radio", { name: /^Chin-up/ }),
    );
    fireEvent.change(within(dialog()).getByLabelText("Search all exercises"), {
      target: { value: "row" },
    });
    await waitFor(() =>
      expect(lib.exercises).toHaveBeenLastCalledWith("row", []),
    );
    await waitFor(() =>
      expect(within(dialog()).queryByRole("radio")).toBeNull(),
    );
    expect(
      (
        within(dialog()).getByRole("button", {
          name: "Swap exercise",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    inDialog("Close");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a list that won't load says so", async () => {
    open(
      fakeClientWorkoutApi(),
      {},
      library({ exercises: vi.fn().mockRejectedValue(apiError(500, null)) }),
    );
    await ready();
    press("Swap Cable curl");
    expect(await within(dialog()).findByRole("alert")).toBeTruthy();
    inDialog("Cancel");
  });

  it("Tab stays inside, Escape closes, and focus goes back", async () => {
    open(fakeClientWorkoutApi(), {}, library());
    const from = await ready();
    from.focus();
    fireEvent.click(from);
    await within(dialog()).findByRole("radio", { name: /^Chin-up/ });
    const cancel = within(dialog()).getByRole("button", { name: "Cancel" });
    const close = within(dialog()).getByRole("button", { name: "Close" });
    // "Swap exercise" is off until one is picked, so Cancel is the last stop.
    cancel.focus();
    fireEvent.keyDown(cancel, { key: "Tab" });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(cancel);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(from);
  });
});

describe("C13d, C13e who gets this change", () => {
  it("only this client, from now on, is already picked", async () => {
    const api = open();
    await toSave();
    const d = dialog();
    expect(
      within(d).getByText("Upper B · Cable curl becomes Incline DB press"),
    ).toBeTruthy();
    expect(
      (
        within(d).getByRole("radio", {
          name: /^Sam only, from now on/,
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(
      within(d).getByText(
        "Sam gets a notification. Workouts already started or finished don’t change.",
      ),
    ).toBeTruthy();
    inDialog("Save for Sam");
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const [client, id, body] = api.save.mock.calls[0]!;
    expect([client, id]).toEqual([SAM, "w-upper-b"]);
    expect(body).toMatchObject({
      revision: "r1",
      reach: "from_now_on",
      replyFollows: false,
    });
    expect(body.alsoSwap).toBeUndefined();
    // Sets, reps and rest carried over to the new exercise.
    expect(body.exercises[1]).toMatchObject({
      exerciseId: "ex-incline",
      restSeconds: 150,
      setTargets: [
        { reps: 8, repsMax: 8 },
        { reps: 6, repsMax: 6 },
        { reps: 6, repsMax: 6 },
        { reps: 6, repsMax: 6 },
      ],
    });
    // C13f: back on Training, saying what happened, once.
    expect(
      await screen.findByText(
        "Saved as Sam’s version of Upper B. Sam will get a notification.",
      ),
    ).toBeTruthy();
    expect(currentPath()).toBe(TRAINING);
    await waitFor(() => expect(currentState()).toBeNull());
  });

  it("swaps it in the client's other workout too, only when ticked", async () => {
    const api = open();
    await toSave();
    // Lower A doesn't have cable curls, so it isn't offered.
    const ticks = within(dialog()).getAllByRole("checkbox");
    expect(ticks).toHaveLength(1);
    const tick = within(dialog()).getByRole("checkbox", {
      name: /^Swap it in Sam’s Upper A too/,
    });
    expect((tick as HTMLInputElement).checked).toBe(false);
    fireEvent.click(tick);
    fireEvent.click(tick);
    fireEvent.click(tick);
    inDialog("Save for Sam");
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect(api.save.mock.calls[0]![2].alsoSwap).toEqual([
      {
        fromExerciseId: "ex-Cable curl",
        toExerciseId: "ex-incline",
        workoutIds: ["w-upper-a"],
      },
    ]);
  });

  it("no tick when nothing was swapped", async () => {
    open();
    await ready();
    press("Remove Cable curl");
    press("Save");
    await screen.findByRole("dialog");
    expect(within(dialog()).queryByRole("checkbox")).toBeNull();
    inDialog("Back");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("1 change")).toBeTruthy();
  });

  it("just the next time", async () => {
    const api = open();
    await toSave();
    fireEvent.click(
      within(dialog()).getByRole("radio", {
        name: /^Sam only, just the next time/,
      }),
    );
    inDialog("Save for Sam");
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect(api.save.mock.calls[0]![2].reach).toBe("next_time");
    expect(
      await screen.findByText(/^Saved for the next time Sam does Upper B\./),
    ).toBeTruthy();
  });

  it("everyone: names who it changes for and who keeps their own", async () => {
    const api = open(
      fakeClientWorkoutApi({
        save: vi.fn().mockResolvedValue(
          saved({
            version: "library",
            clientsChanged: opened().reach.everyone.changes,
          }),
        ),
      }),
    );
    await toSave();
    fireEvent.click(
      within(dialog()).getByRole("checkbox", { name: /Upper A too/ }),
    );
    fireEvent.click(
      within(dialog()).getByRole("radio", { name: /^Everyone using Upper B/ }),
    );
    expect(
      within(dialog()).getByText(
        /it changes for 3 clients: Sam, Jade and Dan\./,
      ),
    ).toBeTruthy();
    expect(
      within(dialog()).getByText(/Bo has their own version and keeps it\./),
    ).toBeTruthy();
    expect(
      within(dialog()).getByText(/^All 3 get a notification\./),
    ).toBeTruthy();
    expect(within(dialog()).queryByRole("checkbox")).toBeNull();
    inDialog("Change for 3 clients");
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    const body = api.save.mock.calls[0]![2];
    expect(body.reach).toBe("everyone");
    // Ticked before the coach switched to everyone: it doesn't go along.
    expect(body.alsoSwap).toBeUndefined();
    expect(
      await screen.findByText(/^Upper B changed for 3 clients\./),
    ).toBeTruthy();
  });

  it("only offers what the server says is open", async () => {
    const { reach } = opened();
    open(
      fakeClientWorkoutApi({
        open: vi.fn().mockResolvedValue(
          opened({
            reach: {
              ...reach,
              nextTime: { available: false, reason: "no_open_workout" },
              everyone: {
                ...reach.everyone,
                available: false,
                reason: "not_your_workout",
              },
            },
          }),
        ),
      }),
    );
    await toSave();
    expect(within(dialog()).getAllByRole("radio")).toHaveLength(1);
  });
});

describe("C13g the client's own version, later", () => {
  const own = (over = {}) =>
    fakeClientWorkoutApi({
      open: vi.fn().mockResolvedValue(ownVersion()),
      ...over,
    });

  it("lists what differs, and goes back to the Library copy", async () => {
    const api = open(own());
    await ready();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Upper BSam’s version",
    );
    const diff = screen.getByRole("region", {
      name: "Different from your Library copy",
    });
    expect(
      within(diff)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Barbell curl → Cable curl", "Bench press changed"]);
    expect(within(diff).getByText(/don’t reach Sam while/)).toBeTruthy();
    expect(screen.getByText("Was Barbell curl")).toBeTruthy();
    expect(
      screen.queryByRole("region", { name: "Where this workout is used" }),
    ).toBeNull();
    press("Go back to the Library copy");
    await waitFor(() =>
      expect(api.dropVersion).toHaveBeenCalledWith(
        SAM,
        "w-upper-b",
        "r1",
        false,
      ),
    );
    expect(
      await screen.findByText(/^Sam is back on your Library copy of Upper B\./),
    ).toBeTruthy();
  });

  it("still says so when the page reads the new copy before the answer comes", async () => {
    let dropped!: (r: unknown) => void;
    const read = vi
      .fn()
      .mockResolvedValueOnce(ownVersion())
      .mockResolvedValue(opened({ revision: "r2" }));
    const api = open(
      own({
        open: read,
        dropVersion: vi.fn(() => new Promise((resolve) => (dropped = resolve))),
      }),
    );
    await ready();
    press("Go back to the Library copy");
    await waitFor(() => expect(api.dropVersion).toHaveBeenCalled());
    // The coach looks at another tab and comes back.
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    focusManager.setFocused(undefined);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    await act(async () => dropped(saved()));
    expect(
      await screen.findByText(/^Sam is back on your Library copy of Upper B\./),
    ).toBeTruthy();
  });

  it("asks first when there are changes, and tries again after a failure", async () => {
    const api = open(
      own({
        dropVersion: vi
          .fn()
          .mockRejectedValueOnce(apiError(500, null))
          .mockResolvedValue(saved()),
      }),
    );
    await ready();
    press("Remove Lateral raise");
    press("Go back to the Library copy");
    expect(dialog().textContent).toContain(
      "Your change to Upper B will be lost.",
    );
    expect(api.dropVersion).not.toHaveBeenCalled();
    inDialog("Leave");
    expect(
      await screen.findByText("Couldn’t save. Your changes are still here."),
    ).toBeTruthy();
    // The changes are still there, so it asks about them again.
    press("Try again");
    expect(api.dropVersion).toHaveBeenCalledTimes(1);
    inDialog("Leave");
    await waitFor(() => expect(api.dropVersion).toHaveBeenCalledTimes(2));
  });

  it("changes made after going back failed aren't lost without asking", async () => {
    const api = open(
      own({
        dropVersion: vi
          .fn()
          .mockRejectedValueOnce(apiError(500, null))
          .mockReturnValue(new Promise(() => {})),
      }),
    );
    await ready();
    const list = () =>
      screen.getByRole("heading", { name: /exercises/i }).closest("[inert]");
    press("Go back to the Library copy");
    // Nothing can be changed while it's out.
    expect(list()).not.toBeNull();
    await screen.findByText("Couldn’t save. Your changes are still here.");
    expect(list()).toBeNull();
    press("Remove Lateral raise");
    press("Try again");
    inDialog("Keep editing");
    expect(api.dropVersion).toHaveBeenCalledTimes(1);
    press("Try again");
    inDialog("Leave");
    await waitFor(() => expect(api.dropVersion).toHaveBeenCalledTimes(2));
  });

  it("leaving while it goes back doesn't warn about changes already given up", async () => {
    const api = open(
      own({
        dropVersion: vi
          .fn()
          .mockRejectedValueOnce(apiError(500, null))
          .mockReturnValue(new Promise(() => {})),
      }),
    );
    await ready();
    press("Remove Lateral raise");
    press("Go back to the Library copy");
    inDialog("Leave");
    await screen.findByText("Couldn’t save. Your changes are still here.");
    // Nothing is out now, so the changes are still theirs to lose.
    fireEvent.click(screen.getByRole("link", { name: "Sam’s training" }));
    inDialog("Keep editing");
    press("Try again");
    inDialog("Leave");
    await waitFor(() => expect(api.dropVersion).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("link", { name: "Sam’s training" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(currentPath()).toBe(TRAINING));
  });

  it("a picker left open can't add to a workout that's going back", async () => {
    let fail!: (e: unknown) => void;
    open(
      own({
        dropVersion: vi.fn(() => new Promise((_, reject) => (fail = reject))),
      }),
    );
    await ready();
    press("Add exercise");
    fireEvent.click(
      await within(dialog()).findByRole("checkbox", { name: /Dips/ }),
    );
    // Reached by keyboard, behind the picker.
    press("Go back to the Library copy");
    inDialog(/^Add/);
    await act(async () => fail(apiError(500, null)));
    expect(screen.queryByRole("button", { name: "Swap Dips" })).toBeNull();
    expect(screen.queryByText("1 change")).toBeNull();
  });

  it("a one-time copy isn't called their version", async () => {
    open(
      own({ open: vi.fn().mockResolvedValue(ownVersion({ version: "once" })) }),
    );
    await ready();
    expect(screen.queryByText("Sam’s version")).toBeNull();
    expect(screen.queryByText(/don’t reach Sam while/)).toBeNull();
    expect(button("Go back to the Library copy")).toBeTruthy();
  });

  it("no way back once the Library copy is deleted", async () => {
    open(
      own({ open: vi.fn().mockResolvedValue(ownVersion({ library: null })) }),
    );
    await ready();
    expect(screen.getByText("Sam’s version")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Go back to the Library copy" }),
    ).toBeNull();
  });
});

describe("the states", () => {
  it("S1: the client is training now", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi.fn().mockResolvedValue(opened({ trainingNow: true })),
      }),
    );
    expect(
      await screen.findByText(
        "Sam is training this now. Your change starts the next time.",
      ),
    ).toBeTruthy();
  });

  it("S2: a save that fails keeps the changes, and tries again", async () => {
    const api = open(
      fakeClientWorkoutApi({
        save: vi
          .fn()
          .mockRejectedValueOnce(apiError(0, null, true))
          .mockResolvedValue(saved()),
      }),
    );
    await toSave();
    fireEvent.click(
      within(dialog()).getByRole("radio", { name: /just the next time/ }),
    );
    inDialog("Save for Sam");
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn’t save. Your changes are still here.",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Was Cable curl")).toBeTruthy();
    press("Try again");
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    // The same choice goes again.
    expect(api.save.mock.calls[1]![2].reach).toBe("next_time");
  });

  it("S2: trying again waits behind the save dialog, not a warning about losing changes", async () => {
    let fail!: (e: unknown) => void;
    let land!: (s: unknown) => void;
    const api = open(
      fakeClientWorkoutApi({
        save: vi
          .fn()
          .mockRejectedValueOnce(apiError(500, null))
          .mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
          .mockReturnValue(new Promise((resolve) => (land = resolve))),
      }),
      { ask: ASK, returnTo: BACK },
    );
    const menu = document.createElement("a");
    menu.href = "/coach/library";
    document.body.append(menu);
    const tryLeaving = () => {
      fireEvent.click(screen.getByRole("link", { name: "Sam’s training" }));
      fireEvent.click(screen.getByRole("link", { name: "Back to chat" }));
      fireEvent.click(menu);
    };
    try {
      await toSave();
      fireEvent.click(
        within(dialog()).getByRole("radio", { name: /just the next time/ }),
      );
      inDialog("Save for Sam");
      await screen.findByRole("alert");

      press("Try again");
      await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
      const waiting = screen.getByRole("dialog", {
        name: "Who gets this change?",
      });
      expect(within(waiting).getByText("Saving…")).toBeTruthy();
      expect(
        within(waiting).getByRole<HTMLInputElement>("radio", {
          name: /just the next time/,
        }).checked,
      ).toBe(true);
      tryLeaving();
      expect(screen.getAllByRole("dialog")).toEqual([waiting]);
      expect(currentPath()).toBe(UPPER_B);

      // It fails: the changes are here, and leaving asks again.
      await act(async () => fail(apiError(500, null)));
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.click(menu);
      inDialog("Keep editing");

      // It lands: the coach is told.
      press("Try again");
      await waitFor(() => expect(api.save).toHaveBeenCalledTimes(3));
      tryLeaving();
      await act(async () => land(saved()));
      expect(currentPath()).toBe(BACK);
      expect(readSavedChange(currentState())).not.toBeNull();
    } finally {
      menu.remove();
    }
  });

  it("S2: with the changes undone, there's nothing left to try again", async () => {
    open(
      fakeClientWorkoutApi({
        save: vi.fn().mockRejectedValue(apiError(500, null)),
      }),
    );
    await ready();
    const move = (key: string) =>
      fireEvent.keyDown(button(/^Move Cable curl, exercise/), { key });
    move("ArrowDown");
    press("Save");
    await screen.findByRole("dialog", { name: "Who gets this change?" });
    inDialog("Save for Sam");
    await screen.findByRole("button", { name: "Try again" });
    move("ArrowUp");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    move("ArrowDown");
    expect(button("Try again")).toBeTruthy();
  });

  it("S4: opening one of the page's links in a new tab doesn't ask", async () => {
    open(fakeClientWorkoutApi(), { ask: ASK, returnTo: BACK });
    await swapCurl();
    for (const name of ["Sam’s training", "Back to chat", "Open it"]) {
      const link = screen.getByRole("link", { name });
      // True: nothing stopped the browser opening it.
      expect(fireEvent.click(link, { metaKey: true })).toBe(true);
      expect(screen.queryByRole("dialog")).toBeNull();
    }
    expect(currentPath()).toBe(UPPER_B);
  });

  it("S5: leaving while the latest loads still asks", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockResolvedValueOnce(opened())
          .mockReturnValue(new Promise(() => {})),
        save: vi
          .fn()
          .mockRejectedValue(apiError(409, { code: "workout_changed" })),
      }),
    );
    await toSave();
    inDialog("Save for Sam");
    fireEvent.click(await screen.findByRole("button", { name: "Load latest" }));
    fireEvent.click(screen.getByRole("link", { name: "Sam’s training" }));
    inDialog("Leave");
    expect(currentPath()).toBe(TRAINING);
  });

  it("S3: opening shows the name it was opened with; Save waits", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi.fn().mockReturnValue(new Promise(() => {})),
      }),
      { workoutName: "Upper B" },
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Upper B" }),
    ).toBeTruthy();
    expect(screen.getByRole("status")).toBeTruthy();
    expect((button("Save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("S4: leaving with changes asks; keep editing, or leave", async () => {
    open(fakeClientWorkoutApi(), { ask: ASK, returnTo: BACK });
    await swapCurl();
    fireEvent.click(screen.getByRole("link", { name: "Sam’s training" }));
    expect(
      screen.getByRole("dialog", { name: "Leave without saving?" }),
    ).toBeTruthy();
    inDialog("Keep editing");
    expect(currentPath()).toBe(UPPER_B);
    fireEvent.click(screen.getByRole("link", { name: "Open it" }));
    inDialog("Keep editing");
    fireEvent.click(screen.getByRole("link", { name: "Back to chat" }));
    inDialog("Keep editing");
    press("Cancel");
    inDialog("Leave");
    expect(currentPath()).toBe(BACK);
    expect(readSavedChange(currentState())).toBeNull();
  });

  it("S4: the site's menu and closing the tab ask too", async () => {
    open();
    const menu = document.createElement("a");
    menu.href = "/coach/library";
    document.body.append(menu);
    const unload = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    try {
      await ready();
      expect(unload()).toBe(false);
      await swapCurl();
      expect(unload()).toBe(true);
      // A new tab leaves this one as it is.
      menu.addEventListener("click", (e) => e.preventDefault());
      fireEvent.click(menu, { metaKey: true });
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.click(menu);
      inDialog("Leave");
      expect(currentPath()).toBe("/coach/library");
      expect(unload()).toBe(false);
    } finally {
      menu.remove();
    }
  });

  it("S4: a link out of the site is left to the browser's own question", async () => {
    open();
    const out = document.createElement("a");
    out.href = "https://example.com/";
    out.addEventListener("click", (e) => e.preventDefault());
    document.body.append(out);
    try {
      await swapCurl();
      fireEvent.click(out);
      expect(screen.queryByRole("dialog")).toBeNull();
      // Nor does a click that isn't on a link ask.
      fireEvent.click(document);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(currentPath()).toBe(UPPER_B);
    } finally {
      out.remove();
    }
  });

  it("nothing changed: the last workout opens at once", async () => {
    open();
    await ready();
    fireEvent.click(screen.getByRole("link", { name: "Open it" }));
    expect(currentPath()).toBe(`${TRAINING}/sessions/s-1`);
  });

  it("S4: nothing changed, Cancel just goes", async () => {
    open();
    await ready();
    press("Cancel");
    expect(currentPath()).toBe(TRAINING);
  });

  it("S5: changed elsewhere: load the latest, then make the change again", async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(opened())
      .mockResolvedValue(
        opened({
          revision: "r2",
          workout: { ...opened().workout, name: "Upper B2" },
        }),
      );
    const api = open(
      fakeClientWorkoutApi({
        open: read,
        save: vi
          .fn()
          .mockRejectedValueOnce(apiError(409, { code: "workout_changed" }))
          .mockResolvedValue(saved()),
      }),
    );
    await toSave();
    inDialog("Save for Sam");
    expect((await screen.findByRole("alert")).textContent).toContain(
      "This workout changed on another device.",
    );
    press("Load latest");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Upper B2" }),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("1 change")).toBeNull();
    await toSave();
    inDialog("Save for Sam");
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    expect(api.save.mock.calls[1]![2].revision).toBe("r2");
  });

  it("S5: loading the latest can fail, or find it gone", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockResolvedValueOnce(opened())
          .mockRejectedValueOnce(apiError(400, null))
          .mockRejectedValue(apiError(404, { code: "workout_not_on_plan" })),
        save: vi
          .fn()
          .mockRejectedValue(apiError(409, { code: "workout_changed" })),
      }),
    );
    await toSave();
    inDialog("Save for Sam");
    await screen.findByRole("alert");
    press("Load latest");
    await waitFor(() =>
      expect((button("Load latest") as HTMLButtonElement).disabled).toBe(false),
    );
    expect(screen.getByText("1 change")).toBeTruthy();
    press("Load latest");
    expect(
      await screen.findByText("Upper B isn’t on Sam’s plan any more"),
    ).toBeTruthy();
  });

  it("S6: left the plan, with what they asked still there", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockRejectedValue(apiError(404, { code: "workout_not_on_plan" })),
      }),
      { ask: ASK, workoutName: "Upper B" },
    );
    expect(
      await screen.findByText("Upper B isn’t on Sam’s plan any more"),
    ).toBeTruthy();
    expect(screen.getByText(`“${ASK.text}”`)).toBeTruthy();
    expect(screen.getByText(/^You can still see what Sam asked/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "See Sam’s training" })
        .getAttribute("href"),
    ).toBe(TRAINING);
  });

  it("S6: opened from a link, without its name", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockRejectedValue(apiError(404, { code: "workout_not_on_plan" })),
      }),
    );
    expect(
      await screen.findByText("This workout isn’t on Sam’s plan any more"),
    ).toBeTruthy();
    expect(screen.getByText("Pick a workout they have now.")).toBeTruthy();
  });

  it("S6: it left the plan while the coach was editing", async () => {
    open(
      fakeClientWorkoutApi({
        save: vi
          .fn()
          .mockRejectedValue(apiError(404, { code: "workout_not_on_plan" })),
      }),
    );
    await toSave();
    inDialog("Save for Sam");
    expect(
      await screen.findByText("Upper B isn’t on Sam’s plan any more"),
    ).toBeTruthy();
  });

  it("couldn't load: says so and tries again", async () => {
    const api = open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockRejectedValueOnce(apiError(0, null, true))
          .mockResolvedValue(opened()),
      }),
      { ask: ASK },
    );
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await ready();
    expect(api.open).toHaveBeenCalledTimes(2);
  });

  it("offline: the changes stay and Save waits", async () => {
    open();
    await swapCurl();
    act(() => setOnline(false));
    await waitFor(() =>
      expect((button("Save") as HTMLButtonElement).disabled).toBe(true),
    );
    expect(screen.getByText("Was Cable curl")).toBeTruthy();
    act(() => setOnline(true));
    await waitFor(() =>
      expect((button("Save") as HTMLButtonElement).disabled).toBe(false),
    );
  });
});

describe("the ways out of the editor", () => {
  const never = () => new Promise<never>(() => {});
  const drop = async () => {
    press("Go back to the Library copy");
    inDialog("Leave");
  };

  /** Each situation, from opening the workout, with its last request still out. */
  const situations: Record<string, () => Promise<unknown>> = {
    "nothing changed": async () => {
      open();
      await ready();
    },
    "with changes": async () => {
      open();
      await swapCurl();
    },
    saving: async () => {
      const api = open(fakeClientWorkoutApi({ save: vi.fn(never) }));
      await toSave();
      inDialog("Save for Sam");
      await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    },
    "trying a save again": async () => {
      const save = vi.fn(never).mockRejectedValueOnce(apiError(500, null));
      open(fakeClientWorkoutApi({ save }));
      await toSave();
      inDialog("Save for Sam");
      fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
      await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    },
    "going back to the Library copy": async () => {
      const dropVersion = vi.fn(never);
      open(
        fakeClientWorkoutApi({
          open: vi.fn().mockResolvedValue(ownVersion()),
          dropVersion,
        }),
      );
      await ready();
      press("Remove Lateral raise");
      await drop();
      await waitFor(() => expect(dropVersion).toHaveBeenCalledTimes(1));
    },
    "trying to go back again": async () => {
      const dropVersion = vi
        .fn(never)
        .mockRejectedValueOnce(apiError(500, null));
      open(
        fakeClientWorkoutApi({
          open: vi.fn().mockResolvedValue(ownVersion()),
          dropVersion,
        }),
      );
      await ready();
      press("Remove Lateral raise");
      await drop();
      fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
      inDialog("Leave");
      await waitFor(() => expect(dropVersion).toHaveBeenCalledTimes(2));
    },
    "loading the latest": async () => {
      const read = vi.fn(never).mockResolvedValueOnce(opened() as never);
      open(
        fakeClientWorkoutApi({
          open: read,
          save: vi
            .fn()
            .mockRejectedValue(apiError(409, { code: "workout_changed" })),
        }),
      );
      await toSave();
      inDialog("Save for Sam");
      fireEvent.click(
        await screen.findByRole("button", { name: "Load latest" }),
      );
      await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    },
  };

  /** What a link does, then whether closing the tab warns. */
  const rules: [string, "leaves" | "asks" | "waits", "warns" | "closes"][] = [
    ["nothing changed", "leaves", "closes"],
    ["with changes", "asks", "warns"],
    ["saving", "waits", "warns"],
    ["trying a save again", "waits", "warns"],
    ["going back to the Library copy", "leaves", "closes"],
    ["trying to go back again", "leaves", "closes"],
    ["loading the latest", "asks", "warns"],
  ];

  const LEAVE = "Leave without saving?";
  const outcome = (to: string) =>
    currentPath() === to
      ? "leaves"
      : screen.queryByRole("dialog", { name: LEAVE })
        ? "asks"
        : within(dialog()).getByText("Saving…") && "waits";

  it.each(rules)("%s: a link in the page %s", async (at, link) => {
    await situations[at]!();
    fireEvent.click(screen.getByRole("link", { name: "Sam’s training" }));
    expect(outcome(TRAINING)).toBe(link);
  });

  it.each(rules)("%s: a link in the site's menu %s", async (at, link) => {
    await situations[at]!();
    fireEvent.click(screen.getByRole("link", { name: "Library menu" }));
    expect(outcome(MENU)).toBe(link);
  });

  it.each(rules)("%s: closing the tab (links: %s) %s", async (at, _, tab) => {
    await situations[at]!();
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented ? "warns" : "closes").toBe(tab);
  });

  /**
   * Runs `then` as soon as `shown` finds something: after React has drawn it,
   * but before the page's passive effects (`useEffect`) have run.
   */
  function theMoment(shown: () => unknown, then: () => void) {
    return new Promise<void>((resolve) => {
      const seen = new MutationObserver(() => {
        if (!shown()) return;
        seen.disconnect();
        then();
        resolve();
      });
      seen.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
  }
  const clickMenu = () =>
    screen.getByRole("link", { name: "Library menu" }).click();

  it("the menu waits from the moment a retried save shows “Saving…”", async () => {
    const save = vi.fn(never).mockRejectedValueOnce(apiError(500, null));
    open(fakeClientWorkoutApi({ save }));
    await toSave();
    inDialog("Save for Sam");
    const again = await screen.findByRole("button", { name: "Try again" });
    const clicked = theMoment(
      () => screen.queryAllByText("Saving…").length > 0,
      clickMenu,
    );
    fireEvent.click(again);
    await waitFor(() => clicked);
    await act(async () => {});
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(outcome(MENU)).toBe("waits");
  });

  it("the menu and the tab ask from the moment going back has failed", async () => {
    let fail!: (e: unknown) => void;
    open(
      fakeClientWorkoutApi({
        open: vi.fn().mockResolvedValue(ownVersion()),
        dropVersion: vi.fn(() => new Promise<never>((_, no) => (fail = no))),
      }),
    );
    await ready();
    press("Remove Lateral raise");
    await drop();
    const unload = new Event("beforeunload", { cancelable: true });
    const clicked = theMoment(
      () => screen.queryByRole("button", { name: "Try again" }),
      () => {
        window.dispatchEvent(unload);
        clickMenu();
      },
    );
    fail(apiError(500, null));
    await waitFor(() => clicked);
    await act(async () => {});
    expect(unload.defaultPrevented).toBe(true);
    expect(outcome(MENU)).toBe("asks");
  });

  it("gone to another page, a reply that lands at that moment doesn't pull them back", async () => {
    let land!: (s: unknown) => void;
    open(
      fakeClientWorkoutApi({
        open: vi.fn().mockResolvedValue(ownVersion()),
        dropVersion: vi.fn(() => new Promise((resolve) => (land = resolve))),
      }),
      { returnTo: BACK },
    );
    await ready();
    press("Remove Lateral raise");
    await drop();
    const link = () => screen.queryByRole("link", { name: "Sam’s training" });
    expect(link()).not.toBeNull();
    const landed = theMoment(
      () => !link(),
      () => land(saved()),
    );
    // Clicked outside act(), which would run the effects before `landed`.
    await waitFor(() => {
      clickMenu();
      return landed;
    });
    await act(async () => {});
    expect(currentPath()).toBe(MENU);
  });
});

describe("what the server refuses", () => {
  const refusing = (status: number, body: Record<string, unknown>) =>
    fakeClientWorkoutApi({
      save: vi.fn().mockRejectedValue(apiError(status, body)),
    });

  it.each([
    ["training_plan_off", "The training plan is switched off for Sam."],
    ["workout_logging_off", "Workout logging is switched off for Sam."],
    ["not_your_client", "This client isn't one of your active clients."],
  ])(
    "403 %s in its own words, with nothing to try again",
    async (code, words) => {
      open(refusing(403, { code }));
      await toSave();
      inDialog("Save for Sam");
      expect((await screen.findByRole("alert")).textContent).toBe(words);
      // Switched back on, the same changes can be saved.
      expect(screen.getByText("Was Cable curl")).toBeTruthy();
      expect((button("Save") as HTMLButtonElement).disabled).toBe(false);
    },
  );

  it("403 before it opens", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi.fn().mockRejectedValue(apiError(403, { code: "not_shared" })),
      }),
    );
    expect(
      await screen.findByRole("button", { name: "Try again" }),
    ).toBeTruthy();
    cleanup();
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockRejectedValue(apiError(403, { code: "not_your_client" })),
      }),
    );
    expect(
      await screen.findByRole("button", { name: "Try again" }),
    ).toBeTruthy();
  });

  const FAILED = "Couldn’t save. Your changes are still here.";
  const loadLatest = () =>
    screen.queryByRole("button", { name: "Load latest" });
  const edited = () => {
    expect(screen.getByText("Was Cable curl")).toBeTruthy();
    expect(screen.getByText("1 change")).toBeTruthy();
  };
  const nextTimeOver = () =>
    opened({
      reach: {
        ...opened().reach,
        nextTime: { available: false, reason: "no_open_workout" },
      },
    });

  it("409 workout_changed is the only one that says it changed", async () => {
    open(refusing(409, { code: "workout_changed" }));
    await toSave();
    inDialog("Save for Sam");
    expect(
      await screen.findByText(/This workout changed on another device/),
    ).toBeTruthy();
    expect(loadLatest()).not.toBeNull();
    edited();
  });

  it("409 reach_unavailable: the changes stay, and the coach picks again", async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(opened())
      .mockResolvedValue(nextTimeOver());
    const api = open(
      fakeClientWorkoutApi({
        open: read,
        save: vi
          .fn()
          .mockRejectedValueOnce(
            apiError(409, {
              code: "reach_unavailable",
              reason: "no_open_workout",
            }),
          )
          .mockResolvedValue(saved()),
      }),
    );
    await toSave();
    fireEvent.click(
      within(dialog()).getByRole("radio", { name: /just the next time/ }),
    );
    inDialog("Save for Sam");
    expect((await within(dialog()).findByRole("alert")).textContent).toBe(
      FAILED,
    );
    expect(read).toHaveBeenCalledTimes(2);
    expect(loadLatest()).toBeNull();
    expect(
      within(dialog()).queryByRole("radio", { name: /just the next time/ }),
    ).toBeNull();
    expect(
      within(dialog()).getByRole<HTMLInputElement>("radio", {
        name: /from now on/,
      }).checked,
    ).toBe(true);
    edited();
    inDialog("Save for Sam");
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    const [first, second] = api.save.mock.calls.map((c) => c[2]);
    expect([first!.reach, second!.reach]).toEqual(["next_time", "from_now_on"]);
    expect(second!.exercises).toEqual(first!.exercises);
  });

  it("409 reach_unavailable, and the choices can't be read: the dialog stays", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockResolvedValueOnce(opened())
          .mockRejectedValue(apiError(0, null, true)),
        save: vi
          .fn()
          .mockRejectedValue(apiError(409, { code: "reach_unavailable" })),
      }),
    );
    await toSave();
    inDialog("Save for Sam");
    expect((await within(dialog()).findByRole("alert")).textContent).toBe(
      FAILED,
    );
    inDialog("Back");
    edited();
  });

  it("409 reach_unavailable with no choice left: the changes stay", async () => {
    const none = { available: false, reason: "not_your_workout" as const };
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockResolvedValueOnce(opened())
          .mockResolvedValue(
            opened({
              reach: {
                fromNowOn: none,
                nextTime: none,
                everyone: { ...none, changes: [], keepsOwn: [] },
              },
            }),
          ),
        save: vi
          .fn()
          .mockRejectedValue(apiError(409, { code: "reach_unavailable" })),
      }),
    );
    await toSave();
    inDialog("Save for Sam");
    expect((await screen.findByRole("alert")).textContent).toBe(FAILED);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((button("Save") as HTMLButtonElement).disabled).toBe(true);
    edited();
  });

  it("409 reach_unavailable on a workout that did change: says so, and keeps the draft", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockResolvedValueOnce(opened())
          .mockResolvedValue(
            opened({
              revision: "r2",
              workout: { ...opened().workout, name: "Upper B2" },
            }),
          ),
        save: vi
          .fn()
          .mockRejectedValue(apiError(409, { code: "reach_unavailable" })),
      }),
    );
    await toSave();
    inDialog("Save for Sam");
    await screen.findByRole("button", { name: "Load latest" });
    expect(screen.queryByRole("dialog")).toBeNull();
    // The newer copy waits: only "Load latest" lets the draft go.
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Upper B",
    );
    edited();
    press("Load latest");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Upper B2" }),
    ).toBeTruthy();
  });

  it("the same with nothing changed: the newer copy waits to be loaded", async () => {
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockResolvedValueOnce(ownVersion())
          .mockResolvedValue(
            ownVersion({
              revision: "r-newer",
              workout: { ...opened().workout, name: "Upper B2" },
            }),
          ),
        dropVersion: vi
          .fn()
          .mockRejectedValue(apiError(409, { code: "reach_unavailable" })),
      }),
    );
    await ready();
    press("Go back to the Library copy");
    await screen.findByText(/This workout changed on another device/);
    const title = () => screen.getByRole("heading", { level: 1 }).textContent;
    expect(title()).toContain("Upper B");
    expect(title()).not.toContain("Upper B2");
    press("Load latest");
    await waitFor(() => expect(title()).toContain("Upper B2"));
  });

  it("422 invalid_also_swap: the changes stay, without the workout that's gone", async () => {
    const other = {
      workoutId: "w-upper-a",
      name: "Upper A",
      exerciseIds: opened().workout.exercises.map((e) => e.exerciseId),
    };
    const api = open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockResolvedValueOnce(opened({ otherWorkouts: [other] }))
          .mockResolvedValue(opened({ otherWorkouts: [] })),
        save: vi
          .fn()
          .mockRejectedValueOnce(apiError(422, { code: "invalid_also_swap" }))
          .mockResolvedValue(saved()),
      }),
    );
    await toSave();
    fireEvent.click(
      within(dialog()).getByRole("checkbox", { name: /Upper A/ }),
    );
    inDialog("Save for Sam");
    await within(dialog()).findByRole("alert");
    expect(within(dialog()).queryByRole("checkbox")).toBeNull();
    edited();
    inDialog("Save for Sam");
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    expect(api.save.mock.calls[0]![2].alsoSwap).toHaveLength(1);
    expect(api.save.mock.calls[1]![2].alsoSwap).toBeUndefined();
  });

  it.each([
    ["reach_unavailable", { library: null }],
    ["no_own_version", { version: "library" as const, differences: [] }],
  ])("409 %s when going back: the changes stay", async (code, now) => {
    open(
      fakeClientWorkoutApi({
        open: vi
          .fn()
          .mockResolvedValueOnce(ownVersion())
          .mockResolvedValue(ownVersion(now)),
        dropVersion: vi.fn().mockRejectedValue(apiError(409, { code })),
      }),
    );
    await ready();
    press("Remove Lateral raise");
    press("Go back to the Library copy");
    inDialog("Leave");
    expect((await screen.findByRole("alert")).textContent).toBe(FAILED);
    expect(loadLatest()).toBeNull();
    expect(screen.getByText("1 change")).toBeTruthy();
    // There's nothing to go back to now, so it's not offered.
    expect(
      screen.queryByRole("button", { name: "Go back to the Library copy" }),
    ).toBeNull();
  });

  it.each([
    [409, null],
    [409, { code: "something_new" }],
    [404, null],
    [403, { code: "something_new" }],
    [422, { code: "no_changes" }],
  ])("%s %o keeps the changes, to try again", async (status, body) => {
    open(refusing(status, body as never));
    await toSave();
    inDialog("Save for Sam");
    expect((await screen.findByRole("alert")).textContent).toContain(FAILED);
    expect(button("Try again")).toBeTruthy();
    expect(loadLatest()).toBeNull();
    edited();
  });

  it.each([
    [
      "an exercise that's gone",
      { code: "exercise_not_found", exerciseIds: ["ex-incline"] },
      "This exercise can’t be used any more. Swap or remove it.",
    ],
    ["reps out of range", { code: "invalid_reps_range", index: 1 }, /reps/i],
  ])("422 %s lands on that exercise", async (_name, body, words) => {
    open(refusing(422, body));
    await toSave();
    inDialog("Save for Sam");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(words);
    expect(alert.closest(".lib-xcard")!.textContent).toContain(
      "Incline DB press",
    );
    expect(
      screen.queryByText("Couldn’t save. Your changes are still here."),
    ).toBeNull();
  });
});

it("a newer copy takes over only while there's nothing to lose", async () => {
  const newer = opened({
    revision: "r2",
    workout: { ...opened().workout, name: "Upper B2" },
  });
  const read = vi.fn().mockResolvedValueOnce(opened()).mockResolvedValue(newer);
  const { queryClient } = renderCoach(CLIENT_ROUTES, {
    route: UPPER_B,
    path: "/coach/*",
    api: fakeApi(),
    library: fakeLibraryApi(),
    clientWorkouts: fakeClientWorkoutApi({
      open: read,
      list: vi
        .fn()
        .mockResolvedValue({ workouts: [row()], sharing: { workouts: true } }),
    }),
  });
  await ready();
  press("Remove Lateral raise");
  const refetch = () =>
    act(() =>
      queryClient.invalidateQueries({ queryKey: ["coach", "client-workout"] }),
    );
  await refetch();
  expect(read).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Upper B");
  expect(screen.getByText("1 change")).toBeTruthy();
});

it("a newer copy opens by itself when nothing was changed", async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce(opened())
    .mockResolvedValue(
      opened({
        revision: "r2",
        workout: { ...opened().workout, name: "Upper B2" },
      }),
    );
  const { queryClient } = renderCoach(CLIENT_ROUTES, {
    route: UPPER_B,
    path: "/coach/*",
    api: fakeApi(),
    clientWorkouts: fakeClientWorkoutApi({ open: read }),
  });
  await ready();
  await act(() =>
    queryClient.invalidateQueries({ queryKey: ["coach", "client-workout"] }),
  );
  expect(
    await screen.findByRole("heading", { level: 1, name: "Upper B2" }),
  ).toBeTruthy();
});

describe("the save dialog's other wordings", () => {
  const dialogWith = (over: Partial<SaveChangeDialogProps>) => (
    <SaveChangeDialog
      clientFirst="Sam"
      workoutName="Upper B"
      summary="Upper B"
      options={["from_now_on", "next_time", "everyone"]}
      reach="everyone"
      everyone={{ changes: [], keepsOwn: [] }}
      also={[]}
      ticked={[]}
      error={null}
      busy={false}
      onReach={() => {}}
      onAlso={() => {}}
      onSave={() => {}}
      onBack={() => {}}
      {...over}
    />
  );
  const show = (over: Partial<SaveChangeDialogProps> = {}) =>
    render(dialogWith(over));
  const jade = { clientId: "c-jade", name: "Jade Okafor" };

  it("everyone is one client, and two keep their own", () => {
    show({
      everyone: {
        changes: [jade],
        keepsOwn: [
          { clientId: "c-bo", name: "Bo Lind" },
          { clientId: "c-dan", name: "Dan Reid" },
        ],
      },
    });
    expect(screen.getByText(/it changes for 1 client: Jade\./)).toBeTruthy();
    expect(
      screen.getByText(/Bo and Dan have their own versions and keep them\./),
    ).toBeTruthy();
    // The one who hears about it is named.
    expect(screen.getByText(/^Jade gets a notification\./)).toBeTruthy();
    expect(button("Change for 1 client")).toBeTruthy();
  });

  it("refused and still open, the keyboard is back on Save", () => {
    const view = show({ busy: true });
    expect(document.activeElement).not.toBe(button("Saving…"));
    view.rerender(dialogWith({ busy: false, error: "Pick again" }));
    expect(document.activeElement).toBe(button(/^Change for/));
  });

  it("nobody else has it, a problem with the choice, and saving", () => {
    show({ error: "Pick one", busy: true });
    expect(screen.getByRole("alert").textContent).toBe("Pick one");
    expect((button("Saving…") as HTMLButtonElement).disabled).toBe(true);
    expect((button("Back") as HTMLButtonElement).disabled).toBe(true);
  });
});

it("the note about a save goes after a few seconds", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    open();
    await toSave();
    inDialog("Save for Sam");
    await screen.findByText(/^Saved as Sam’s version/);
    await waitFor(() => expect(currentState()).toBeNull());
    await act(() => vi.advanceTimersByTimeAsync(7000));
    expect(screen.queryByText(/^Saved as Sam’s version/)).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
