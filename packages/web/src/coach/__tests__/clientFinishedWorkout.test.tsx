import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  finishedWorkoutLink,
  openedWith,
  type OpenFinishedWorkout,
} from "../clients/workout/openClientWorkout";
import {
  CLIENT_ROUTES,
  TRAINING,
  UPPER_B,
  fakeClientWorkoutApi,
  finished,
  opened,
  row,
  type FakeClientWorkoutApi,
} from "./clientWorkoutFixtures";
import {
  RESPONSES,
  apiError,
  currentPath,
  currentState,
  fakeApi,
  fakeSectionsApi,
  renderCoach,
  response,
} from "./helpers";
import { SAM, detail, fakeLibraryApi, summary } from "./libraryFixtures";

/** PER-262: the Training tab (C13a), a finished workout (C13h), a check-in (C13i). */

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const CHECK_IN = `/coach/clients/${SAM}/check-ins/resp-1`;

function visit(
  route: string,
  over: Partial<Parameters<typeof renderCoach>[1]> = {},
) {
  return renderCoach(CLIENT_ROUTES, {
    route,
    path: "/coach/*",
    api: fakeApi(),
    ...over,
  });
}

describe("C13a the Training tab", () => {
  const library = (over = {}) =>
    fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue([summary()]),
      programme: vi.fn().mockResolvedValue(detail()),
      clientSingleWorkouts: vi.fn().mockResolvedValue([
        {
          assignmentId: "wa-single",
          workoutId: "w-mobility",
          name: "Mobility reset",
          estimatedDurationMinutes: null,
          dueDate: null,
          status: "assigned",
          isProgrammeOccurrence: false,
          occurrenceIndex: null,
          isSwapped: false,
        },
      ]),
      ...over,
    });
  const rows = [
    // Sam's own Upper A: the programme still names the Library copy.
    row({
      workoutId: "w-sam-a",
      libraryWorkoutId: "w-upper-a",
      version: "ongoing",
    }),
    row({
      workoutId: "w-lower-a",
      libraryWorkoutId: "w-lower-a",
      isNext: true,
    }),
  ];
  const lists = (list: FakeClientWorkoutApi["list"]) =>
    fakeClientWorkoutApi({ list });

  it("every workout opens, and Sam's own is marked", async () => {
    visit(TRAINING, {
      library: library(),
      clientWorkouts: lists(
        vi
          .fn()
          .mockResolvedValue({ workouts: rows, sharing: { workouts: true } }),
      ),
    });
    await screen.findByText("Sam’s version");
    const own = screen.getByRole("link", { name: /^Upper ASam’s version/ });
    expect(own.getAttribute("href")).toBe(`${TRAINING}/workouts/w-sam-a`);
    expect(own.textContent).toContain("6 exercises · Done");
    const next = screen.getByRole("link", { name: /^Lower A/ });
    expect(next.closest("li")!.dataset.next).toBe("true");
    expect(
      screen
        .getByRole("link", { name: /^Mobility reset/ })
        .getAttribute("href"),
    ).toBe(`${TRAINING}/workouts/w-mobility`);
  });

  it("the rows open before that list is read, but not when it's refused", async () => {
    visit(TRAINING, {
      library: library(),
      clientWorkouts: lists(vi.fn().mockRejectedValue(apiError(500, null))),
    });
    expect(
      (await screen.findByRole("link", { name: /^Upper A/ })).getAttribute(
        "href",
      ),
    ).toBe(`${TRAINING}/workouts/w-upper-a`);
    cleanup();
    visit(TRAINING, {
      library: library(),
      clientWorkouts: lists(
        vi.fn().mockRejectedValue(apiError(403, { code: "training_plan_off" })),
      ),
    });
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: /^Upper A/ })).toBeNull(),
    );
    expect(await screen.findByText("Upper A")).toBeTruthy();
  });

  it("finished workouts open, and a change says what and where", async () => {
    visit(TRAINING, {
      sections: fakeSectionsApi({
        trainingWeek: vi.fn().mockResolvedValue({
          timezone: "Europe/London",
          from: "2026-10-22",
          to: "2026-10-28",
          days: [],
          sessions: [
            {
              id: "s-1",
              name: "Upper B",
              date: "2026-10-23",
              startedAt: "2026-10-23T17:00:00.000Z",
              durationSeconds: 3120,
              volumeKg: 8900,
              sets: 18,
              record: true,
            },
          ],
          totals: {
            workouts: 1,
            durationSeconds: 3120,
            volumeKg: 8900,
            sets: 18,
          },
          prs: 1,
          sessionsTarget: 4,
          asOf: "2026-10-28T12:00:00.000Z",
        }),
        coachChanges: vi.fn().mockResolvedValue({
          asOf: "2026-10-28T12:00:00.000Z",
          changes: [
            {
              id: "c-1",
              kind: "workout_swapped",
              at: "2026-10-27T09:00:00.000Z",
              name: "Upper B",
              fromName: "Upper B",
              workoutName: "Upper B",
              changes: [
                {
                  kind: "swapped",
                  fromExerciseId: "a",
                  fromName: "Cable curl",
                  toExerciseId: "b",
                  toName: "Incline DB curl",
                },
                { kind: "removed", exerciseId: "c", name: "Dips" },
              ],
            },
          ],
        }),
      }),
    });
    expect(
      await screen.findByText(/Upper B: Cable curl → Incline DB curl, /),
    ).toBeTruthy();
    const link = await screen.findByRole("link", { name: /Upper B.*52 min/ });
    fireEvent.click(link);
    expect(currentPath()).toBe(`${TRAINING}/sessions/s-1`);
    expect(openedWith(currentState()).workoutName).toBe("Upper B");
  });
});

describe("C13h a finished workout", () => {
  const open = (
    api: FakeClientWorkoutApi = fakeClientWorkoutApi(),
    context: Partial<OpenFinishedWorkout> = {},
  ) => {
    const { to, state } = finishedWorkoutLink({
      clientId: SAM,
      sessionId: "s-1",
      ...context,
    });
    visit(to, { clientWorkouts: api, state });
    return api;
  };

  it("planned against done: gold for a record, orange for fewer reps", async () => {
    open();
    expect(
      await screen.findByText("Done Friday 23 October · logged by Sam"),
    ).toBeTruthy();
    for (const [figure, label] of [
      ["62min", "Time"],
      ["9", "Sets"],
      ["8.4t", "Lifted"],
      ["8/10", "Effort"],
    ])
      expect(
        screen
          .getByText(label!)
          .previousElementSibling!.textContent!.replace(/\s/g, ""),
      ).toBe(figure);
    const bench = screen.getByText("Bench press").closest("li")!;
    expect(within(bench).getByText("Planned 8, 6, 6")).toBeTruthy();
    const sets = within(bench).getAllByRole("listitem");
    expect(sets.map((s) => s.textContent)).toEqual([
      "92.5 × 8",
      expect.stringMatching(/^95 × 6 /),
      "92.5 × 5, fewer reps than planned",
    ]);
    expect(sets[0]!.className).toBe("mono");
    expect(sets[1]!.className).toBe("mono gold");
    expect(sets[2]!.className).toBe("mono cw-short");
    const curl = screen.getByText("Cable curl").closest("li")!;
    expect(within(curl).getByText("Was Barbell curl")).toBeTruthy();
    expect(within(curl).getByText("Sam: “Elbow sore”")).toBeTruthy();
    // Planned and not done: the plan, and no sets.
    const plank = screen.getByText("Plank").closest("li")!;
    expect(within(plank).queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.getByText("Orange")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Message Sam" }).getAttribute("href"),
    ).toBe(`/coach/clients/${SAM}/messages`);
  });

  it("carries what the client asked on to the editor", async () => {
    const ask = {
      from: "message",
      text: "Elbow is sore",
      at: "2026-10-23T10:40:00.000Z",
    } as const;
    const api = open(fakeClientWorkoutApi(), {
      ask,
      returnTo: "/coach/messages",
    });
    const change = await screen.findByRole("link", {
      name: "Change this workout",
    });
    expect(screen.getByText("“Elbow is sore”")).toBeTruthy();
    fireEvent.click(change);
    expect(currentPath()).toBe(UPPER_B);
    expect(openedWith(currentState())).toEqual({
      ask,
      returnTo: "/coach/messages",
      workoutName: "Upper B",
    });
    await waitFor(() =>
      expect(api.open).toHaveBeenCalledWith(SAM, "w-upper-b"),
    );
  });

  it("a check-in's answers show here too, with the way back", async () => {
    open(fakeClientWorkoutApi(), {
      ask: { from: "check-in", responseId: "resp-1" },
    });
    const back = await screen.findByRole("link", { name: "Back to check-in" });
    fireEvent.click(back);
    expect(currentPath()).toBe(CHECK_IN);
  });

  it("no plan, no effort, logged by a coach, and gone from the plan", async () => {
    open(
      fakeClientWorkoutApi({
        finished: vi.fn().mockResolvedValue(
          finished({
            loggedBy: "coach",
            effort: null,
            currentWorkoutId: null,
            notes: "Felt strong",
            exercises: [finished().exercises[1]!],
          }),
        ),
      }),
    );
    expect(await screen.findByText(/logged by a coach$/)).toBeTruthy();
    expect(screen.queryByText("Effort")).toBeNull();
    expect(screen.queryByText("Orange")).toBeNull();
    expect(screen.getByText("Weights are in kg.")).toBeTruthy();
    // A coach's own notes aren't put in the client's mouth.
    expect(screen.getByText("“Felt strong”")).toBeTruthy();
    expect(screen.getByText("“Elbow sore”")).toBeTruthy();
    expect(screen.queryByText(/^Planned/)).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Change this workout" }),
    ).toBeNull();
  });

  it.each([
    [
      apiError(404, { code: "workout_session_not_found" }),
      "This finished workout can’t be found.",
    ],
    [
      apiError(403, { code: "workout_logging_off" }),
      "Workout logging is switched off for Sam.",
    ],
    [apiError(0, null, true), /^Couldn’t load this finished workout\./],
  ])("couldn't load it", async (error, words) => {
    const api = open(
      fakeClientWorkoutApi({
        finished: vi
          .fn()
          .mockRejectedValueOnce(error)
          .mockResolvedValue(finished()),
      }),
      { workoutName: "Upper B" },
    );
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Upper B",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Bench press");
    expect(api.finished).toHaveBeenCalledTimes(2);
  });
});

describe("C13i a check-in, with the client's training beside it", () => {
  const list = [
    row(),
    row({ workoutId: "w-lower-a", name: "Lower A", isNext: true }),
    row({ workoutId: "w-single", name: "Mobility", programme: null }),
  ];
  const withRows = (workouts = list, over = {}) =>
    fakeClientWorkoutApi({
      list: vi
        .fn()
        .mockResolvedValue({ workouts, sharing: { workouts: true } }),
      ...over,
    });

  it("compares the answers and lists the workouts from Next on", async () => {
    visit(CHECK_IN, { clientWorkouts: withRows() });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Sam’s weekly check-in",
      }),
    ).toBeTruthy();
    // Weeks ago now, so the columns are dated.
    expect(screen.getByText("Sun 22 Nov")).toBeTruthy();
    expect(screen.getByText("Sun 15 Nov")).toBeTruthy();
    const side = screen.getByRole("heading", {
      name: "Change Sam’s training",
    }).parentElement!;
    const links = await within(side).findAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Lower ANext",
      "Upper A",
      "Mobility",
    ]);
    fireEvent.click(links[0]!);
    expect(currentPath()).toBe(`${TRAINING}/workouts/w-lower-a`);
    expect(openedWith(currentState())).toEqual({
      ask: { from: "check-in", responseId: "resp-1" },
      returnTo: CHECK_IN,
      workoutName: "Lower A",
    });
  });

  it("this week and last week, while that's what they are", async () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-11-23T09:00:00Z"),
    });
    visit(CHECK_IN, { clientWorkouts: withRows() });
    expect(await screen.findByText("This week")).toBeTruthy();
    expect(screen.getByText("Last week")).toBeTruthy();
    expect(screen.getByText(/^Sent Sunday \d\d:\d\d$/)).toBeTruthy();
  });

  it("a reply being written is still there after changing a workout", async () => {
    const api = withRows(list, {
      open: vi.fn().mockResolvedValue(opened({ revision: "r1" })),
    });
    const reviewResponse = vi.fn().mockResolvedValue(
      response({
        reviewedAt: "2026-11-23T08:00:00Z",
        replyText: "Swapped it",
      }),
    );
    visit(CHECK_IN, {
      api: fakeApi({ reviewResponse }),
      clientWorkouts: api,
    });
    const reply = () =>
      screen.getByLabelText<HTMLTextAreaElement>("Your reply");
    await screen.findByLabelText("Your reply");
    const send = screen.getByRole("button", {
      name: "Send and mark reviewed",
    }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(reply(), { target: { value: "  Swapped it  " } });
    fireEvent.click(await screen.findByRole("link", { name: /^Upper A/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Remove Lateral raise" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Save for Sam" }),
    );
    // Back on the check-in, with the reply as it was.
    expect(await screen.findByText(/^Saved as Sam’s version/)).toBeTruthy();
    expect(currentPath()).toBe(CHECK_IN);
    expect(reply().value).toBe("  Swapped it  ");
    fireEvent.click(
      screen.getByRole("button", { name: "Send and mark reviewed" }),
    );
    await waitFor(() =>
      expect(reviewResponse).toHaveBeenCalledWith(SAM, "resp-1", "Swapped it"),
    );
    await waitFor(() =>
      expect(currentPath()).toBe(`/coach/clients/${SAM}/check-ins`),
    );
  });

  it("a workout opened while the reply sends stays open", async () => {
    let sent!: (r: unknown) => void;
    const reviewResponse = vi.fn(
      () => new Promise((resolve) => (sent = resolve)),
    );
    visit(CHECK_IN, {
      api: fakeApi({ reviewResponse }),
      clientWorkouts: withRows(),
    });
    fireEvent.change(await screen.findByLabelText("Your reply"), {
      target: { value: "Hi" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Send and mark reviewed" }),
    );
    await waitFor(() => expect(reviewResponse).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole("link", { name: /^Upper A/ }));
    await act(async () => sent(response({ replyText: "Hi" })));
    expect(currentPath()).toBe(`${TRAINING}/workouts/w-upper-a`);
  });

  it("the reply stays when it can't be sent, and says why", async () => {
    const reviewResponse = vi
      .fn()
      .mockRejectedValueOnce(
        apiError(422, {
          code: "VALIDATION",
          validation: [{ path: "/replyText", message: "too long" }],
        }),
      )
      .mockRejectedValueOnce(apiError(0, null, true))
      .mockRejectedValueOnce(apiError(404, { message: "Response not found" }))
      .mockRejectedValue(new Error("x"));
    visit(CHECK_IN, {
      api: fakeApi({ reviewResponse }),
      clientWorkouts: withRows([]),
    });
    const reply =
      await screen.findByLabelText<HTMLTextAreaElement>("Your reply");
    fireEvent.change(reply, { target: { value: "Well done" } });
    for (const words of [
      "Keep the reply under 2,000 characters.",
      /Reviewing needs a connection; your reply is still here/,
      "Response not found",
      /./,
    ]) {
      await act(async () =>
        fireEvent.click(
          screen.getByRole("button", { name: "Send and mark reviewed" }),
        ),
      );
      expect((await screen.findByRole("alert")).textContent).toMatch(words);
      expect(reply.value).toBe("Well done");
    }
    expect(reviewResponse).toHaveBeenCalledTimes(4);
  });

  it("nothing assigned, not allowed, and couldn't load", async () => {
    visit(CHECK_IN, { clientWorkouts: withRows([]) });
    const side = async () =>
      (await screen.findByRole("heading", { name: "Change Sam’s training" }))
        .parentElement!;
    await waitFor(async () =>
      expect((await side()).querySelector(".hint")).toBeTruthy(),
    );
    expect(
      screen.queryByText("This check-in stays in view while you edit."),
    ).toBeNull();
    cleanup();
    visit(CHECK_IN, {
      clientWorkouts: fakeClientWorkoutApi({
        list: vi
          .fn()
          .mockRejectedValue(apiError(403, { code: "training_plan_off" })),
      }),
    });
    expect(
      await screen.findByText("The training plan is switched off for Sam."),
    ).toBeTruthy();
    cleanup();
    const failing = fakeClientWorkoutApi({
      list: vi
        .fn()
        .mockRejectedValueOnce(apiError(0, null, true))
        .mockRejectedValueOnce(apiError(400, null))
        .mockResolvedValue({ workouts: list, sharing: { workouts: true } }),
    });
    visit(CHECK_IN, { clientWorkouts: failing });
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(failing.list).toHaveBeenCalledTimes(2));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: /^Lower A/ })).toBeTruthy();
  });

  it("a check-in that isn't in the list: says so, with only the way back", async () => {
    const responses = vi.fn().mockResolvedValue({ data: [], nextCursor: "c" });
    visit(CHECK_IN, { api: fakeApi({ responses }) });
    expect(
      await screen.findByText("This check-in isn’t available."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(
      screen.getByRole("link", { name: /Check-ins/ }).getAttribute("href"),
    ).toBe(`/coach/clients/${SAM}/check-ins`);
  });

  it("a list that won't load can be tried again", async () => {
    const responses = vi
      .fn()
      .mockRejectedValueOnce(apiError(400, null))
      .mockResolvedValue({ data: RESPONSES, nextCursor: null });
    visit(CHECK_IN, { api: fakeApi({ responses }) });
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Sam’s weekly check-in",
      }),
    ).toBeTruthy();
    expect(screen.queryByText("This check-in isn’t available.")).toBeNull();
  });

  it("a list from before it was sent is checked again before saying so", async () => {
    let read!: (r: unknown) => void;
    const responses = vi
      .fn()
      .mockResolvedValueOnce({ data: [], nextCursor: null })
      .mockReturnValue(new Promise((resolve) => (read = resolve)));
    visit(CHECK_IN, { api: fakeApi({ responses }) });
    await screen.findByText("This check-in isn’t available.");
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    focusManager.setFocused(undefined);
    await waitFor(() => expect(responses).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("This check-in isn’t available.")).toBeNull();
    await act(async () => read({ data: RESPONSES, nextCursor: null }));
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Sam’s weekly check-in",
      }),
    ).toBeTruthy();
  });

  it("the first one has nothing to compare with", async () => {
    visit(CHECK_IN, {
      api: fakeApi({
        responses: vi
          .fn()
          .mockResolvedValue({ data: [RESPONSES[0]], nextCursor: null }),
      }),
    });
    expect(await screen.findByText("No earlier one")).toBeTruthy();
  });
});
