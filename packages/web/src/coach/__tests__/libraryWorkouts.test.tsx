import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { WorkoutBuilderContainer } from "../library/WorkoutBuilderContainer";
import { WorkoutsLibraryContainer } from "../library/WorkoutsLibraryContainer";
import { SetupContainer } from "../setup/SetupContainer";
import { InvitedClientContainer } from "../invited/InvitedClientContainer";
import {
  PROFILE_ID,
  apiError,
  currentPath,
  detail as profile,
  fakeApi,
  renderCoach,
  setOnline,
} from "./helpers";
import {
  PROGRAMMES,
  WORKOUTS,
  detail,
  exercise,
  fakeLibraryApi,
  workout,
  type FakeLibraryApi,
} from "./libraryFixtures";

// The builder flows click through many steps; give them room on a busy CI box.
vi.setConfig({ testTimeout: 20_000 });

function openList(library: FakeLibraryApi, route = "/coach/library/workouts") {
  return renderCoach(<WorkoutsLibraryContainer />, {
    route,
    path: "/coach/library/workouts",
    api: fakeApi(),
    library,
  });
}

function openBuilder(library: FakeLibraryApi, id?: string) {
  return renderCoach(<WorkoutBuilderContainer />, {
    route: id
      ? `/coach/library/workouts/${id}/edit`
      : "/coach/library/workouts/new",
    path: id
      ? "/coach/library/workouts/:workoutId/edit"
      : "/coach/library/workouts/new",
    api: fakeApi(),
    library,
  });
}

beforeEach(() => setOnline(true));
afterEach(() => {
  cleanup();
  setOnline(true);
  vi.useRealTimers();
});

describe("C12e Library → Workouts", () => {
  it("lists every workout with sets, programmes and the hidden marker; previews one", async () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-12-01T12:00:00Z"),
    });
    openList(
      fakeLibraryApi({
        workouts: vi.fn().mockResolvedValue(WORKOUTS),
        programmes: vi.fn().mockResolvedValue(PROGRAMMES),
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Workouts" }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("tab", { name: "Workouts" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    const table = await screen.findByRole("table");
    // C12e: an eye-off icon beside the name says it is hidden.
    const hidden = within(table).getByText("Hidden from my workouts");
    expect(hidden.closest(".lib-hidden")?.querySelector("svg")).toBeTruthy();
    // C12a/e: both tabs carry counts once loaded.
    await waitFor(() =>
      expect(
        screen
          .getAllByRole("tab")
          .slice(0, 2)
          .map((t) => t.textContent),
      ).toEqual([`Workouts ${WORKOUTS.length}`, "Programmes 2"]),
    );
    // C12e: no single-workout assign on the web; Duplicate and Edit only.
    expect(screen.queryByRole("button", { name: "Assign to a client" })).toBe(
      null,
    );
    expect(within(table).getAllByText("Edited 20 Oct")).toHaveLength(2);
    // The first workout is previewed: exercises with reps per set.
    const preview = screen.getByRole("complementary", {
      name: "Upper A preview",
    });
    expect(
      within(preview).getByText("2 exercises · 7 sets · about 60 min"),
    ).toBeTruthy();
    expect(within(preview).getByText("4 sets · 8, 6, 6, 6")).toBeTruthy();
    // In programmes, from each programme's read.
    expect(
      (await within(preview).findAllByText("Workout 1 of 2 · 2 clients"))
        .length,
    ).toBeGreaterThan(0);
    fireEvent.click(
      within(preview).getAllByRole("button", { name: /Lean bulk/ })[0]!,
    );
    expect(currentPath()).toBe("/coach/library/programmes/prog-lean");
  });

  it("selects another workout, searches, and clears", async () => {
    openList(fakeLibraryApi({ workouts: vi.fn().mockResolvedValue(WORKOUTS) }));
    fireEvent.click(
      await screen.findByRole("button", { name: /Mobility reset/ }),
    );
    expect(currentPath()).toBe("/coach/library/workouts?workout=w-mobility");
    expect(
      screen.getByRole("complementary", { name: "Mobility reset preview" }),
    ).toBeTruthy();
    expect(screen.getByText("2 sets · 8–12 reps")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Search workouts"), {
      target: { value: "zzz" },
    });
    expect(screen.getByText("No workouts match that search.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Lower A")).toBeTruthy();
  });

  it("S2: no workouts yet, then Create workout", async () => {
    openList(fakeLibraryApi());
    expect(await screen.findByText("No workouts yet")).toBeTruthy();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Create workout" })[1]!,
    );
    expect(currentPath()).toBe("/coach/library/workouts/new");
  });

  it("loading, couldn't load and offline", async () => {
    const workouts = vi
      .fn()
      .mockRejectedValueOnce(apiError(500, null))
      .mockResolvedValue(WORKOUTS);
    openList(fakeLibraryApi({ workouts }));
    expect(
      screen.getByRole("status", { name: "Loading your workouts" }),
    ).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByText("Lower A");
    setOnline(false);
    expect(
      await screen.findByText(/Offline · showing your workouts as of/),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Edit" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("Duplicate makes 'Copy of …' with the same sets", async () => {
    const library = fakeLibraryApi({
      workouts: vi.fn().mockResolvedValue(WORKOUTS),
      createWorkout: vi
        .fn()
        .mockResolvedValue(workout({ id: "w-copy", name: "Copy of Upper A" })),
    });
    openList(library);
    fireEvent.click(await screen.findByRole("button", { name: "Duplicate" }));
    await waitFor(() => expect(library.createWorkout).toHaveBeenCalled());
    const [input] = library.createWorkout.mock.calls[0]!;
    expect(input.name).toBe("Copy of Upper A");
    expect(input.exercises[0].setTargets).toEqual([
      { reps: 8, repsMax: 8 },
      { reps: 6, repsMax: 6 },
      { reps: 6, repsMax: 6 },
      { reps: 6, repsMax: 6 },
    ]);
    expect(await screen.findByText("Created Copy of Upper A")).toBeTruthy();
    await waitFor(() =>
      expect(currentPath()).toBe("/coach/library/workouts?workout=w-copy"),
    );
  });

  it("the toast hides after 2.5 s, and closing the page cancels its timer", async () => {
    const library = fakeLibraryApi({
      workouts: vi.fn().mockResolvedValue(WORKOUTS),
      createWorkout: vi
        .fn()
        .mockResolvedValue(workout({ id: "w-copy", name: "Copy of Upper A" })),
    });
    const setSpy = vi.spyOn(window, "setTimeout");
    const clearSpy = vi.spyOn(window, "clearTimeout");
    try {
      openList(library);
      fireEvent.click(await screen.findByRole("button", { name: "Duplicate" }));
      expect(await screen.findByText("Created Copy of Upper A")).toBeTruthy();
      // The timer is set in an effect, which can run after the text appears.
      const toastTimer = await waitFor(() => {
        const timer = setSpy.mock.results.find(
          (_r, i) => setSpy.mock.calls[i]![1] === 2500,
        )?.value as number | undefined;
        expect(timer).toBeDefined();
        return timer;
      });
      // Closing the page before 2.5 s clears the toast's timer.
      cleanup();
      expect(clearSpy).toHaveBeenCalledWith(toastTimer);
    } finally {
      setSpy.mockRestore();
      clearSpy.mockRestore();
    }

    // Left open, the toast goes after 2.5 s.
    openList(library);
    fireEvent.click(await screen.findByRole("button", { name: "Duplicate" }));
    expect(await screen.findByText("Created Copy of Upper A")).toBeTruthy();
    await waitFor(
      () => expect(screen.queryByText("Created Copy of Upper A")).toBeNull(),
      { timeout: 4000 },
    );
  });

  it("Duplicate failures: offline, the plan's limit, anything else", async () => {
    const library = fakeLibraryApi({
      workouts: vi.fn().mockResolvedValue(WORKOUTS),
      createWorkout: vi
        .fn()
        .mockRejectedValueOnce(apiError(0, null, true))
        .mockRejectedValueOnce(apiError(402, null))
        .mockRejectedValueOnce(apiError(500, null)),
    });
    openList(library);
    const dup = await screen.findByRole("button", { name: "Duplicate" });
    fireEvent.click(dup);
    expect(
      await screen.findByText(
        "You’re offline. Duplicating needs a connection.",
      ),
    ).toBeTruthy();
    fireEvent.click(dup);
    expect(await screen.findByText(/workout limit is reached/)).toBeTruthy();
    fireEvent.click(dup);
    expect(
      await screen.findByText("We couldn’t duplicate that workout. Try again."),
    ).toBeTruthy();
  });

  it("Edit opens the builder", async () => {
    openList(fakeLibraryApi({ workouts: vi.fn().mockResolvedValue(WORKOUTS) }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(currentPath()).toBe("/coach/library/workouts/w-upper-a/edit");
  });
});

describe("C12f Workout builder with the C5 set editor", () => {
  it("edits 10/8/8, rest and order; saves setTargets", async () => {
    const library = fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue(PROGRAMMES),
      updateWorkout: vi.fn().mockResolvedValue(workout()),
    });
    openBuilder(library, "w-upper-a");
    expect(
      await screen.findByRole("heading", { name: "Edit workout" }),
    ).toBeTruthy();
    expect(screen.getByDisplayValue("Upper A")).toBeTruthy();
    // Collapsed card line.
    expect(screen.getByText("3 sets · 10, 8, 8 · Rest 2:00")).toBeTruthy();
    // In programmes: the programme's name, its clients on the right.
    const use = (
      await screen.findAllByText("Lean bulk · Upper / Lower")
    )[0]!.closest<HTMLElement>(".row")!;
    expect(within(use).getByText("2 clients").className).toBe("mono hint");
    // C12f: no note under In programmes; each row says who is on it.
    expect(
      screen.queryByText("Changes apply to each client's next workout onward."),
    ).toBeNull();
    // C12f: the first exercise opens with the builder.
    expect(
      screen
        .getByRole("button", { name: /^Bench press/ })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    const sets = screen.getByRole("group", { name: "Sets for Bench press" });
    // Type, arrow keys, and a range on a set.
    fireEvent.change(within(sets).getByLabelText("Reps from, set 1"), {
      target: { value: "10" },
    });
    fireEvent.keyDown(within(sets).getByLabelText("Reps from, set 2"), {
      key: "ArrowUp",
    });
    fireEvent.keyDown(within(sets).getByLabelText("Reps from, set 2"), {
      key: "ArrowUp",
    });
    fireEvent.keyDown(within(sets).getByLabelText("Reps from, set 3"), {
      key: "ArrowUp",
    });
    fireEvent.keyDown(within(sets).getByLabelText("Reps from, set 3"), {
      key: "ArrowDown",
    });
    fireEvent.keyDown(within(sets).getByLabelText("Reps from, set 3"), {
      key: "Enter",
    });
    fireEvent.change(within(sets).getByLabelText("Reps from, set 3"), {
      target: { value: "8" },
    });
    // An exact number's bottom moved its top along…
    expect(
      (within(sets).getByLabelText("Reps up to, set 3") as HTMLInputElement)
        .value,
    ).toBe("8");
    // …and a top makes the set a range ("8–10"); arrows step it too.
    fireEvent.change(within(sets).getByLabelText("Reps up to, set 3"), {
      target: { value: "9" },
    });
    fireEvent.keyDown(within(sets).getByLabelText("Reps up to, set 3"), {
      key: "ArrowUp",
    });
    // A backwards range is flagged.
    fireEvent.change(within(sets).getByLabelText("Reps up to, set 2"), {
      target: { value: "4" },
    });
    expect(
      screen.getByText("A rep range's first number can't be above its second."),
    ).toBeTruthy();
    expect(
      within(sets)
        .getByLabelText("Reps up to, set 2")
        .getAttribute("aria-invalid"),
    ).toBe("true");
    // Emptying the top makes it exact again.
    fireEvent.change(within(sets).getByLabelText("Reps up to, set 2"), {
      target: { value: "" },
    });
    fireEvent.click(within(sets).getByRole("button", { name: "Remove set 4" }));
    fireEvent.click(within(sets).getByRole("button", { name: "More rest" }));
    fireEvent.click(within(sets).getByRole("button", { name: "Less rest" }));
    fireEvent.click(within(sets).getByRole("button", { name: "Less rest" }));
    fireEvent.click(within(sets).getByRole("button", { name: "Add set" }));
    fireEvent.click(within(sets).getByRole("button", { name: "Remove set 4" }));
    expect(
      screen
        .getByRole("button", { name: /^Bench press/ })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    // Collapse: "3 sets · 10, 8, 8–10".
    fireEvent.click(screen.getByRole("button", { name: /^Bench press/ }));
    expect(screen.getByText("3 sets · 10, 8, 8–10 · Rest 2:15")).toBeTruthy();
    // Reorder shows the arrows; Done hides them again.
    expect(
      screen.queryByRole("button", { name: "Move Barbell row up" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reorder" }));
    expect(
      screen.getByRole("button", { name: "Move Bench press up" }),
    ).toHaveProperty("disabled", true);
    fireEvent.click(
      screen.getByRole("button", { name: "Move Barbell row up" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Move Barbell row down" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(
      screen.queryByRole("button", { name: "Move Barbell row up" }),
    ).toBeNull();
    fireEvent.change(screen.getByLabelText(/Description/), {
      target: { value: "Tempo 3-1-1" },
    });
    fireEvent.click(
      screen.getByRole("radio", { name: "Friends · Your circle" }),
    );
    fireEvent.click(
      screen.getByRole("switch", { name: "Show in my workouts" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save workout" }));
    await waitFor(() => expect(library.updateWorkout).toHaveBeenCalled());
    const [id, input] = library.updateWorkout.mock.calls[0]!;
    expect(id).toBe("w-upper-a");
    expect(input).toMatchObject({
      name: "Upper A",
      description: "Tempo 3-1-1",
      visibility: "friends",
      showInOwnerLibrary: false,
    });
    expect(input.exercises[0]).toMatchObject({
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 10,
      restSeconds: 135,
      setTargets: [
        { reps: 10, repsMax: 10 },
        { reps: 8, repsMax: 8 },
        { reps: 8, repsMax: 10 },
      ],
    });
    await waitFor(() =>
      expect(currentPath()).toBe("/coach/library/workouts?workout=w-upper-a"),
    );
  });

  it("Same reps for all, and a public workout keeps Public", async () => {
    openBuilder(
      fakeLibraryApi({
        workout: vi.fn().mockResolvedValue(workout({ visibility: "public" })),
      }),
      "w-upper-a",
    );
    expect(
      await screen.findByRole("radio", { name: "Public · Anyone" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Same reps for all" }));
    expect(
      (screen.getByLabelText("Reps from, set 4") as HTMLInputElement).value,
    ).toBe("8");
  });

  it("C12f: drag a card or use the grip's arrow keys to reorder; supersets group", async () => {
    const library = fakeLibraryApi({
      workout: vi.fn().mockResolvedValue(
        workout({
          exercises: [
            exercise(),
            exercise({ name: "Barbell row", sortOrder: 1 }),
            exercise({ name: "Lat pulldown", sortOrder: 2, supersetGroup: 1 }),
            exercise({ name: "Lateral raise", sortOrder: 3, supersetGroup: 1 }),
          ],
        }),
      ),
      updateWorkout: vi.fn().mockResolvedValue(workout()),
    });
    openBuilder(library, "w-upper-a");
    expect(
      await screen.findByRole("heading", { name: "Exercises · 4" }),
    ).toBeTruthy();
    const ss = screen.getByRole("group", { name: "Superset A" });
    expect(within(ss).getAllByText("SUPERSET A")).toHaveLength(2);
    expect(within(ss).getByText("Lat pulldown")).toBeTruthy();
    expect(within(ss).queryByText("Bench press")).toBeNull();
    const names = () =>
      [...document.querySelectorAll(".lib-xcard b")].map((b) => b.textContent);
    const grip = (n: string) =>
      screen.getByRole("button", { name: new RegExp(`^Move ${n}, exercise`) });
    // Grip keys: the first can't go up, the last can't go down.
    fireEvent.keyDown(grip("Bench press"), { key: "ArrowUp" });
    fireEvent.keyDown(grip("Lateral raise"), { key: "ArrowDown" });
    fireEvent.keyDown(grip("Bench press"), { key: "Tab" });
    expect(names()).toEqual([
      "Bench press",
      "Barbell row",
      "Lat pulldown",
      "Lateral raise",
    ]);
    fireEvent.keyDown(grip("Bench press"), { key: "ArrowDown" });
    expect(names()[1]).toBe("Bench press");
    fireEvent.keyDown(grip("Bench press"), { key: "ArrowUp" });
    expect(names()[0]).toBe("Bench press");
    // Drag Lateral raise onto the first card.
    const cards = () => [
      ...document.querySelectorAll<HTMLElement>(".lib-xcard"),
    ];
    const dataTransfer = { effectAllowed: "" };
    // Only the grip drags: the card isn't draggable until it is held, and a
    // drag that starts in the set editor (say, selecting reps) moves nothing.
    expect(cards()[0]!.getAttribute("draggable")).toBe("false");
    const reps = screen.getByLabelText("Reps from, set 1");
    fireEvent.dragStart(reps, { dataTransfer });
    expect(cards()[0]!.getAttribute("data-dragging")).toBeNull();
    fireEvent.pointerDown(grip("Bench press"));
    expect(cards()[0]!.getAttribute("draggable")).toBe("true");
    fireEvent.pointerUp(grip("Bench press"));
    expect(cards()[0]!.getAttribute("draggable")).toBe("false");
    // Released off the grip (moved away, or a context menu): it still lets
    // go, so a later drag in a reps box can't move the card.
    fireEvent.pointerDown(grip("Bench press"));
    expect(cards()[0]!.getAttribute("draggable")).toBe("true");
    fireEvent.pointerUp(document.body);
    expect(cards()[0]!.getAttribute("draggable")).toBe("false");
    fireEvent.dragStart(reps, { dataTransfer });
    expect(cards()[0]!.getAttribute("data-dragging")).toBeNull();
    fireEvent.pointerDown(grip("Bench press"));
    fireEvent.pointerCancel(grip("Bench press"));
    expect(cards()[0]!.getAttribute("draggable")).toBe("false");
    fireEvent.pointerDown(grip("Lateral raise"));
    fireEvent.dragStart(cards()[3]!, { dataTransfer });
    expect(cards()[3]!.getAttribute("data-dragging")).toBe("true");
    fireEvent.dragOver(cards()[0]!, { dataTransfer });
    expect(cards()[0]!.getAttribute("data-over")).toBe("true");
    fireEvent.drop(cards()[0]!, { dataTransfer });
    expect(names()).toEqual([
      "Lateral raise",
      "Bench press",
      "Barbell row",
      "Lat pulldown",
    ]);
    expect(cards()[0]!.getAttribute("data-over")).toBeNull();
    // Dropping on itself, or ending a drag, changes nothing.
    fireEvent.pointerDown(grip("Bench press"));
    fireEvent.dragStart(cards()[1]!, { dataTransfer });
    fireEvent.drop(cards()[1]!, { dataTransfer });
    fireEvent.pointerDown(grip("Bench press"));
    fireEvent.dragStart(cards()[1]!, { dataTransfer });
    fireEvent.dragEnd(cards()[1]!, { dataTransfer });
    // The drag ended: the card lets go of draggable.
    expect(cards()[1]!.getAttribute("draggable")).toBe("false");
    expect(names()[1]).toBe("Bench press");
    expect(cards()[1]!.getAttribute("data-dragging")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save workout" }));
    await waitFor(() => expect(library.updateWorkout).toHaveBeenCalled());
    const input = library.updateWorkout.mock.calls[0]![1];
    expect(
      input.exercises.map((e: { exerciseId: string }) => e.exerciseId),
    ).toEqual([
      "ex-Lateral raise",
      "ex-Bench press",
      "ex-Barbell row",
      "ex-Lat pulldown",
    ]);
  });

  it("S9: can't save yet — name, exercises, reps 1–100", async () => {
    const library = fakeLibraryApi();
    openBuilder(library);
    fireEvent.click(
      await screen.findByRole("button", { name: "Save workout" }),
    );
    expect(await screen.findByText("Workout name is required")).toBeTruthy();
    expect(screen.getByText("Please add at least one exercise")).toBeTruthy();
    expect(library.createWorkout).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Workout name *"), {
      target: { value: "Upper Body" },
    });
    expect(screen.queryByText("Workout name is required")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add exercise" }));
    fireEvent.click(
      await screen.findByRole("checkbox", { name: /Incline DB press/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.change(screen.getByLabelText("Reps from, set 2"), {
      target: { value: "0" },
    });
    expect(screen.getByText("Reps must be between 1 and 100.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save workout" }));
    expect(library.createWorkout).not.toHaveBeenCalled();
    // Collapsed, the error still shows.
    fireEvent.click(screen.getByRole("button", { name: /^Incline DB press/ }));
    expect(screen.getByText("Reps must be between 1 and 100.")).toBeTruthy();
  });

  it("C12g: Add exercises with search, muscle chips and Superset; creates", async () => {
    const library = fakeLibraryApi({
      createWorkout: vi.fn().mockResolvedValue(workout({ id: "w-new" })),
    });
    openBuilder(library);
    fireEvent.change(await screen.findByLabelText("Workout name *"), {
      target: { value: "Push day" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add exercise" }));
    const dlg = await screen.findByRole("dialog", { name: "Add exercises" });
    expect(await within(dlg).findByText("Chest · Dumbbell")).toBeTruthy();
    expect(within(dlg).getByText("Chest, triceps · Bodyweight")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("radio", { name: "Chest" }));
    await waitFor(() =>
      expect(library.exercises).toHaveBeenLastCalledWith("", ["m-chest"]),
    );
    fireEvent.change(within(dlg).getByPlaceholderText("Search exercises..."), {
      target: { value: "press" },
    });
    await waitFor(() =>
      expect(library.exercises).toHaveBeenLastCalledWith("press", ["m-chest"]),
    );
    expect(
      (
        within(dlg).getByRole("button", {
          name: "Superset",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.click(
      within(dlg).getByRole("checkbox", { name: /Incline DB press/ }),
    );
    fireEvent.click(within(dlg).getByRole("checkbox", { name: /Dips/ }));
    fireEvent.click(within(dlg).getByRole("checkbox", { name: /Dips/ }));
    fireEvent.click(within(dlg).getByRole("checkbox", { name: /Dips/ }));
    expect(within(dlg).getByText("2 selected")).toBeTruthy();
    fireEvent.click(within(dlg).getByRole("button", { name: "Superset" }));
    expect(screen.getAllByText("SUPERSET A")).toHaveLength(2);
    // The one already in the workout can't be picked again.
    fireEvent.click(screen.getByRole("button", { name: "Add exercise" }));
    const again = await screen.findByRole("dialog", { name: "Add exercises" });
    expect(
      (
        (await within(again).findByRole("checkbox", {
          name: /Incline DB press/,
        })) as HTMLInputElement
      ).disabled,
    ).toBe(true);
    expect(
      within(again).getAllByText(/Already in this workout/).length,
    ).toBeGreaterThan(0);
    fireEvent.click(within(again).getByRole("button", { name: "Add" }));
    fireEvent.keyDown(again, { key: "Escape" });
    // Removing one member ends the superset.
    fireEvent.click(screen.getByRole("button", { name: "Remove Dips" }));
    expect(screen.queryByText("SUPERSET A")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save workout" }));
    await waitFor(() => expect(library.createWorkout).toHaveBeenCalled());
    const [input, key] = library.createWorkout.mock.calls[0]!;
    expect(typeof key).toBe("string");
    expect(input).toMatchObject({
      name: "Push day",
      visibility: "private",
      showInOwnerLibrary: false,
    });
    expect(input.exercises).toEqual([
      expect.objectContaining({
        exerciseId: "ex-incline",
        supersetGroup: null,
        setTargets: [
          { reps: 10, repsMax: 10 },
          { reps: 10, repsMax: 10 },
          { reps: 10, repsMax: 10 },
        ],
      }),
    ]);
    await waitFor(() =>
      expect(currentPath()).toBe("/coach/library/workouts?workout=w-new"),
    );
  });

  it("exercise search errors, online and off", async () => {
    const library = fakeLibraryApi({
      exercises: vi.fn().mockRejectedValue(apiError(500, null)),
    });
    openBuilder(library);
    fireEvent.click(
      await screen.findByRole("button", { name: "Add exercise" }),
    );
    expect(
      await screen.findByText("Couldn’t load exercises. Try again."),
    ).toBeTruthy();
    expect(screen.getByText("No exercises match.")).toBeTruthy();
    setOnline(false);
    expect(
      await screen.findByText(
        "You’re offline. Exercises load when you’re back online.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
  });

  it("maps server refusals onto fields; banners for the rest", async () => {
    const library = fakeLibraryApi({
      updateWorkout: vi
        .fn()
        .mockRejectedValueOnce(
          apiError(400, { error: "Workout name cannot be empty" }),
        )
        .mockRejectedValueOnce(
          apiError(422, {
            validation: [{ path: "/exercises/0/setTargets", message: "x" }],
          }),
        )
        .mockRejectedValueOnce(apiError(402, null))
        .mockRejectedValueOnce(apiError(404, null))
        .mockRejectedValueOnce(apiError(0, null, true))
        .mockRejectedValueOnce(apiError(500, null))
        .mockRejectedValueOnce(apiError(400, { error: "Something odd" })),
    });
    openBuilder(library, "w-upper-a");
    const save = await screen.findByRole("button", { name: "Save workout" });
    fireEvent.click(save);
    expect(await screen.findByText("Workout name is required")).toBeTruthy();
    fireEvent.click(save);
    expect(
      await screen.findByText("Reps must be between 1 and 100."),
    ).toBeTruthy();
    fireEvent.click(save);
    expect(await screen.findByText(/workout limit is reached/)).toBeTruthy();
    fireEvent.click(save);
    expect(
      await screen.findByText("This workout isn’t in your library any more."),
    ).toBeTruthy();
    fireEvent.click(save);
    expect(
      await screen.findByText(
        "You’re offline. Your changes stay here; save when you’re back online.",
      ),
    ).toBeTruthy();
    fireEvent.click(save);
    expect(
      await screen.findByText(
        "Couldn’t save. Your changes are still here — try again.",
      ),
    ).toBeTruthy();
    fireEvent.click(save);
    await waitFor(() => expect(library.updateWorkout).toHaveBeenCalledTimes(7));
  });

  it("S7: offline keeps edits and holds Save", async () => {
    openBuilder(fakeLibraryApi(), "w-upper-a");
    await screen.findByDisplayValue("Upper A");
    setOnline(false);
    expect(
      await screen.findByText(
        "You’re offline. Your changes stay here; save when you’re back online.",
      ),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Save workout",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("Cancel: leaves when unchanged, asks when changed", async () => {
    openBuilder(fakeLibraryApi(), "w-upper-a");
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(currentPath()).toBe("/coach/library/workouts?workout=w-upper-a");
    cleanup();
    openBuilder(fakeLibraryApi());
    fireEvent.change(await screen.findByLabelText("Workout name *"), {
      target: { value: "x" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(currentPath()).toBe("/coach/library/workouts");
  });

  it("not found and couldn't load", async () => {
    const w = vi
      .fn()
      .mockRejectedValueOnce(apiError(404, null))
      .mockRejectedValueOnce(apiError(500, null))
      .mockResolvedValue(
        workout({
          exercises: [
            exercise({
              setTargets: undefined,
              targetSets: 25,
              targetRepsMin: 5,
              targetRepsMax: 5,
            }),
          ],
        }),
      );
    openBuilder(fakeLibraryApi({ workout: w }), "w-upper-a");
    expect(
      await screen.findByText("This workout isn’t in your library."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Couldn’t load this workout/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    // An old plan above 20 sets is kept as saved, not cut. Close the open
    // card to see its line.
    fireEvent.click(
      await screen.findByRole("button", { name: /^Bench press/ }),
    );
    expect(
      await screen.findByText("25 sets · 5 reps · Rest 2:30"),
    ).toBeTruthy();
  });
});

describe("Set up · Programme section on the web", () => {
  const SETUP = "/coach/clients/invited/:profileId/setup/:section?";
  const at = (s = "") =>
    `/coach/clients/invited/${PROFILE_ID}/setup${s ? `/${s}` : ""}`;

  it("adds a programme from the Library; one without workouts can't be added", async () => {
    const api = fakeApi({
      replaceSection: vi.fn().mockResolvedValue(
        profile({
          revision: 4,
          setup: {
            programme: [{ refId: "prog-lean", config: {}, sortOrder: 0 }],
          },
        }),
      ),
    });
    renderCoach(<SetupContainer />, {
      route: at("programme"),
      path: SETUP,
      api,
      library: fakeLibraryApi({
        programmes: vi.fn().mockResolvedValue(PROGRAMMES),
      }),
    });
    expect(
      await screen.findByRole("heading", { name: "Programme" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "No programme added. Pick one from your Library, or skip this.",
      ),
    ).toBeTruthy();
    expect(
      (
        (await screen.findByRole("button", {
          name: "Add Hypertrophy PPL",
        })) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      screen.getByText("Add workouts to this programme first"),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Add Lean bulk · Upper / Lower" }),
    );
    expect(screen.getByText("12 wk · 4 a week · 2 workouts")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Meal plan/ }));
    await waitFor(() =>
      expect(api.replaceSection).toHaveBeenCalledWith(
        PROFILE_ID,
        "programme",
        [{ refId: "prog-lean", config: {}, sortOrder: 0 }],
        3,
      ),
    );
    expect(await screen.findByText("Lean bulk · Upper / Lower")).toBeTruthy();
  });

  it("removes one, and says when the Library has none", async () => {
    renderCoach(<SetupContainer />, {
      route: at("programme"),
      path: SETUP,
      api: fakeApi({
        profileDetail: vi.fn().mockResolvedValue(
          profile({
            setup: {
              programme: [
                { refId: "prog-lean", config: {}, sortOrder: 0 },
                { refId: "gone", config: {}, sortOrder: 1 },
              ],
            },
          }),
        ),
      }),
    });
    expect(
      await screen.findByText("No programmes in your Library yet."),
    ).toBeTruthy();
    expect(screen.getAllByText("Programme").length).toBeGreaterThan(0);
    fireEvent.click(
      screen.getAllByRole("button", { name: "Remove Programme" })[0]!,
    );
    expect(
      screen.getAllByRole("button", { name: "Remove Programme" }),
    ).toHaveLength(1);
  });

  it("the invited client's Overview names the programme", async () => {
    renderCoach(<InvitedClientContainer />, {
      route: `/coach/clients/invited/${PROFILE_ID}`,
      path: "/coach/clients/invited/:profileId",
      api: fakeApi({
        profileDetail: vi.fn().mockResolvedValue(
          profile({
            setup: {
              programme: [{ refId: "prog-lean", config: {}, sortOrder: 0 }],
            },
          }),
        ),
      }),
      library: fakeLibraryApi({
        programmes: vi.fn().mockResolvedValue(PROGRAMMES),
        programme: vi.fn().mockResolvedValue(detail()),
      }),
    });
    expect(await screen.findByText("Lean bulk · Upper / Lower")).toBeTruthy();
  });
});
