import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { renderWithTheme, settle } from "../../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { clientWorkoutRow } from "@/domain/models/__tests__/clientWorkoutFixtures";
import type { ProgramDetail, ProgramSummary } from "@/domain/models/program";
import type { ApiError, Result } from "@/shared/errors";
import { ClientProgrammesContainer } from "@/ui/containers/coachClients/ClientProgrammesContainer";

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

// Client Detail's focus: captured so a test can fire it (first one = mount).
const mockFocus: { cb: (() => void) | null } = { cb: null };
jest.mock("expo-router", () => {
  const React = jest.requireActual("react") as typeof import("react");
  return {
    useFocusEffect: (cb: () => void) => {
      mockFocus.cb = cb;
      React.useEffect(() => cb(), [cb]);
    },
  };
});

const summary = (id: string, clients: number): ProgramSummary => ({
  id,
  name: id,
  description: null,
  durationWeeks: 12,
  daysPerWeek: 4,
  workoutCount: 2,
  activeClientCount: clients,
  createdAt: null,
  updatedAt: null,
});

const LEAN: ProgramDetail = {
  ...summary("p-lean", 2),
  name: "Lean bulk",
  workouts: [
    {
      id: "pw-1",
      workoutId: "w-ua",
      position: 0,
      name: "Upper A",
      estimatedDurationMinutes: 50,
    },
    {
      id: "pw-2",
      workoutId: "w-la",
      position: 1,
      name: "Lower A",
      estimatedDurationMinutes: 60,
    },
  ],
  assignments: [
    {
      id: "pa-1",
      clientId: "c-sam",
      clientName: "Sam Patel",
      clientInitials: "SP",
      avatarUrl: null,
      startDate: "2026-11-01",
      endDate: null,
      status: "started",
      currentWeek: 4,
      scheduleMode: "sequence",
      nextAssignmentId: "wa-3",
      weekOfProgramme: { week: 2, of: 12 },
      next: { workoutId: "w-la", workoutName: "Lower A", number: 4, of: 48 },
    },
    {
      id: "pa-9",
      clientId: "c-tom",
      clientName: "Tom Reid",
      clientInitials: "TR",
      avatarUrl: null,
      startDate: "2026-11-01",
      endDate: null,
      status: "started",
      currentWeek: 4,
    },
  ],
};

function setup() {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: "coach-1",
    email: "c@x.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const adapters: Adapters = {
    api,
    auth,
    storage: new InMemoryStorageAdapter(),
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(true),
  };
  api.programs = [summary("p-lean", 2), summary("p-draft", 0)];
  const details: Record<string, Result<ProgramDetail, ApiError>> = {
    "p-lean": { ok: true, value: LEAN },
  };
  const getProgram = jest.spyOn(api, "getProgram").mockImplementation(
    async (id: string) =>
      details[id] ?? {
        ok: false,
        error: { kind: "api", code: "not_found", message: "x", status: 404 },
      },
  );
  return { api, adapters, details, getProgram };
}

function renderIt(adapters: Adapters, refreshKey = 0) {
  const handlers = {
    onAssignProgramme: jest.fn(),
    onAssignWorkout: jest.fn(),
    onStartSession: jest.fn(),
    onOpenWorkout: jest.fn(),
  };
  const utils = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <ClientProgrammesContainer
        clientId="c-sam"
        clientName="Sam Patel"
        activeProgramme={null}
        refreshKey={refreshKey}
        {...handlers}
      />
    </AdapterProvider>,
  );
  return { ...utils, ...handlers };
}

describe("ClientProgrammesContainer (PER-140)", () => {
  it("reads only programmes with clients, and shows this client's order", async () => {
    const { adapters, getProgram } = setup();
    const { findByText, getByText } = renderIt(adapters);
    expect(
      await findByText("Week 2 of 12 · 4 a week · 2 workouts"),
    ).toBeTruthy();
    expect(getProgram.mock.calls.map((c) => c[0])).toEqual(["p-lean"]);
    expect(getByText("Done")).toBeTruthy();
    expect(getByText("Next")).toBeTruthy();
  });

  it("PER-262: marks the client's own version and opens it", async () => {
    const { adapters, api } = setup();
    api.clientWorkouts.set("c-sam", {
      workouts: [
        clientWorkoutRow({
          workoutId: "w-la-sam",
          libraryWorkoutId: "w-la",
          name: "Lower A",
          version: "ongoing",
        }),
      ],
      sharing: { workouts: true },
    });
    const view = renderIt(adapters);
    expect(await view.findByText("Sam’s version")).toBeTruthy();
    fireEvent.press(view.getByLabelText(/^Lower A, Sam’s version/));
    expect(view.onOpenWorkout.mock.calls[0]![0]).toMatchObject({
      workoutId: "w-la-sam",
      name: "Lower A",
    });
  });

  it("PER-262: the rows still open when that read fails", async () => {
    const { adapters, api } = setup();
    api.clientWorkoutFailures = [
      { kind: "api", code: "server", message: "", status: 500 } as never,
    ];
    const view = renderIt(adapters);
    fireEvent.press(await view.findByLabelText(/^Lower A/));
    expect(view.onOpenWorkout.mock.calls[0]![0]).toMatchObject({
      workoutId: "w-la",
    });
  });

  it("PER-191: Done · record follows the session that completed this round's slot", async () => {
    const { adapters, api } = setup();
    const session = (sequenceIndex: number, record: boolean) => ({
      id: `s-${sequenceIndex}`,
      workoutId: "w-ua",
      programmeSlot: { assignmentId: "pa-1", sequenceIndex },
      name: "Upper A",
      date: "2026-11-25",
      startedAt: "2026-11-25T07:00:00.000Z",
      durationSeconds: 3000,
      volumeKg: 1000,
      sets: 10,
      record,
    });
    const week = (sessions: ReturnType<typeof session>[]) => ({
      timezone: "Europe/London",
      from: "2026-11-21",
      to: "2026-11-27",
      days: [],
      sessions,
      totals: { workouts: 0, durationSeconds: 0, volumeKg: 0, sets: 0 },
      prs: 0,
      sessionsTarget: null,
      asOf: "2026-11-27T10:00:00.000Z",
    });
    // Next is workout 4, so this round is slots 2 and 3. Upper A's record
    // was set last round (slot 0); this round's Upper A (slot 2) had none.
    api.coachTrainingWeeks.set(
      "c-sam",
      week([session(2, false), session(0, true)]),
    );
    const first = renderIt(adapters);
    expect(await first.findByText("Done")).toBeTruthy();
    await waitFor(() => expect(api.coachTrainingWeekCalls).toContain("c-sam"));
    await act(async () => {});
    expect(first.queryByText("Done · record")).toBeNull();
    first.unmount();

    api.coachTrainingWeeks.set("c-sam", week([session(2, true)]));
    const second = renderIt(adapters);
    expect(await second.findByText("Done · record")).toBeTruthy();
  });

  it("a programme deleted meanwhile is skipped; other failures show the error", async () => {
    const { adapters, api, details } = setup();
    api.programs = [summary("p-lean", 2), summary("p-gone", 1)];
    const first = renderIt(adapters);
    expect(
      await first.findByText("Week 2 of 12 · 4 a week · 2 workouts"),
    ).toBeTruthy();
    first.unmount();

    details["p-lean"] = {
      ok: false,
      error: { kind: "api", code: "network", message: "offline" },
    };
    const second = renderIt(adapters);
    expect(await second.findByTestId("client-programmes-error")).toBeTruthy();
    expect(second.getByText("No programme")).toBeTruthy();

    details["p-lean"] = { ok: true, value: LEAN };
    await act(async () => {
      fireEvent.press(second.getByTestId("client-programmes-retry"));
    });
    await waitFor(() =>
      expect(
        second.getByText("Week 2 of 12 · 4 a week · 2 workouts"),
      ).toBeTruthy(),
    );
  });

  it("re-reads when the screen refreshes", async () => {
    const { adapters, getProgram } = setup();
    const view = renderIt(adapters);
    await view.findByText("Week 2 of 12 · 4 a week · 2 workouts");
    const before = getProgram.mock.calls.length;
    view.rerender(
      <AdapterProvider adapters={adapters}>
        <ClientProgrammesContainer
          clientId="c-sam"
          clientName="Sam Patel"
          activeProgramme={null}
          refreshKey={1}
          onAssignProgramme={jest.fn()}
          onAssignWorkout={jest.fn()}
          onStartSession={jest.fn()}
          onOpenWorkout={jest.fn()}
        />
      </AdapterProvider>,
    );
    await waitFor(() =>
      expect(getProgram.mock.calls.length).toBeGreaterThan(before),
    );
    await settle();
  });

  it("a long sequence programme doesn't hide single workouts: they're their own read", async () => {
    const { adapters, api } = setup();
    // Client Detail's list would stop at these 20 sequence rows; the single
    // after them must still show.
    api.clientWorkoutAssignments["c-sam"] = [
      ...Array.from({ length: 20 }, (_, i) => ({
        assignmentId: `wa-seq-${i}`,
        workoutId: i % 2 ? "w-la" : "w-ua",
        name: i % 2 ? "Lower A" : "Upper A",
        estimatedDurationMinutes: 50,
        dueDate: null,
        status: "assigned" as const,
        isProgrammeOccurrence: true,
        occurrenceIndex: i,
        isSwapped: false,
        sequenceIndex: i,
      })),
      {
        assignmentId: "wa-core",
        workoutId: "w-core",
        name: "Core finisher",
        estimatedDurationMinutes: 12,
        dueDate: null,
        status: "assigned",
        isProgrammeOccurrence: false,
        occurrenceIndex: null,
        isSwapped: false,
      },
    ];
    const { findByText } = renderIt(adapters);
    expect(await findByText("Core finisher")).toBeTruthy();
    expect(api.getClientSingleWorkoutsCalls).toEqual(["c-sam"]);
  });

  it("can't read the single workouts: the error, then Try again", async () => {
    const { adapters, api } = setup();
    const singles = jest
      .spyOn(api, "getClientSingleWorkouts")
      .mockResolvedValueOnce({
        ok: false,
        error: { kind: "api", code: "network", message: "offline" },
      });
    const view = renderIt(adapters);
    expect(await view.findByTestId("client-programmes-error")).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByTestId("client-programmes-retry"));
    });
    await waitFor(() =>
      expect(
        view.getByText("Week 2 of 12 · 4 a week · 2 workouts"),
      ).toBeTruthy(),
    );
    expect(singles).toHaveBeenCalledTimes(2);
  });

  it("re-reads single workouts and Next when Client Detail regains focus (Inspector Brad, #598)", async () => {
    const { adapters, api, getProgram } = setup();
    const single = {
      assignmentId: "wa-core",
      workoutId: "w-core",
      name: "Core finisher",
      estimatedDurationMinutes: 12,
      dueDate: null,
      status: "assigned" as const,
      isProgrammeOccurrence: false,
      occurrenceIndex: null,
      isSwapped: false,
    };
    api.clientWorkoutAssignments["c-sam"] = [single];
    const view = renderIt(adapters);
    expect(await view.findByText("Core finisher")).toBeTruthy();
    const programReads = getProgram.mock.calls.length;

    // The coach starts Core finisher from here, finishes it, comes back.
    api.clientWorkoutAssignments["c-sam"] = [];
    await act(async () => {
      mockFocus.cb?.();
    });
    await waitFor(() => expect(view.queryByText("Core finisher")).toBeNull());
    expect(getProgram.mock.calls.length).toBeGreaterThan(programReads);
  });

  it("a failed re-read on focus keeps the loaded programmes and singles (Inspector Brad, #598)", async () => {
    const { adapters, api, details } = setup();
    api.clientWorkoutAssignments["c-sam"] = [
      {
        assignmentId: "wa-core",
        workoutId: "w-core",
        name: "Core finisher",
        estimatedDurationMinutes: 12,
        dueDate: null,
        status: "assigned",
        isProgrammeOccurrence: false,
        occurrenceIndex: null,
        isSwapped: false,
      },
    ];
    const view = renderIt(adapters);
    expect(await view.findByText("Core finisher")).toBeTruthy();
    expect(view.getByText("Week 2 of 12 · 4 a week · 2 workouts")).toBeTruthy();

    // Offline in the gym after a session: every re-read fails.
    const offline = {
      kind: "api" as const,
      code: "network" as const,
      message: "x",
    };
    details["p-lean"] = { ok: false, error: offline };
    const singles = jest
      .spyOn(api, "getClientSingleWorkouts")
      .mockResolvedValue({ ok: false, error: offline });
    await act(async () => {
      mockFocus.cb?.();
    });
    await waitFor(() => expect(singles).toHaveBeenCalled());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.queryByTestId("client-programmes-error")).toBeNull();
    expect(view.getByText("Core finisher")).toBeTruthy();
    expect(view.getByText("Week 2 of 12 · 4 a week · 2 workouts")).toBeTruthy();
  });
});

describe("ClientProgrammesContainer — Next hero (PER-214, K3b)", () => {
  const lowerA = (exercises: number) => ({
    id: "w-la",
    name: "Lower A",
    description: null,
    createdBy: "coach-1",
    visibility: "private" as const,
    estimatedDurationMinutes: 60,
    showInOwnerLibrary: true,
    exercises: Array.from({ length: exercises }, (_, i) => ({
      id: `we-${i}`,
      exerciseId: `ex-${i}`,
      sortOrder: i,
      supersetGroup: null,
      targetSets: 3,
      targetRepsMin: 10,
      targetRepsMax: 10,
      targetDurationSeconds: null,
      restSeconds: 90,
      notes: null,
      exercise: null,
    })),
    createdAt: "",
    updatedAt: "",
  });

  function renderHero(adapters: Adapters) {
    const onQuickEdit = jest.fn();
    const onStartSession = jest.fn();
    const utils = renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <ClientProgrammesContainer
          clientId="c-sam"
          clientName="Sam Patel"
          activeProgramme={null}
          refreshKey={0}
          onAssignProgramme={jest.fn()}
          onAssignWorkout={jest.fn()}
          onStartSession={onStartSession}
          onOpenWorkout={jest.fn()}
          onQuickEdit={onQuickEdit}
        />
      </AdapterProvider>,
    );
    return { ...utils, onQuickEdit, onStartSession };
  }

  it("shows Next (no date) with the exercise count, over its open programme", async () => {
    const { adapters, api } = setup();
    api.workouts = [lowerA(7)];
    const view = renderHero(adapters);
    expect(await view.findByTestId("client-next-session")).toBeTruthy();
    expect(view.getByTestId("client-next-session-eyebrow").props.children).toBe(
      "Next",
    );
    expect(view.getByTestId("client-next-session-name").props.children).toBe(
      "Lower A",
    );
    expect(
      await view.findByText("Lean bulk · week 2 · 7 exercises"),
    ).toBeTruthy();
    // C14a draws the programme open under the hero, which starts its Next.
    expect(view.getByTestId("client-programme-workout-pw-1")).toBeTruthy();
    expect(view.queryByText("Start session")).toBeTruthy();
    expect(
      view.queryByTestId("client-programme-workout-pw-1-start"),
    ).toBeNull();
  });

  it("Start session runs Next's own workout; Quick edit passes Next on", async () => {
    const { adapters } = setup();
    const view = renderHero(adapters);
    await view.findByTestId("client-next-session");
    // No workout read yet (not in the fake): the hero shows without a count.
    expect(view.getByText("Lean bulk · week 2")).toBeTruthy();
    fireEvent.press(view.getByTestId("client-next-session-start"));
    expect(view.onStartSession).toHaveBeenCalledWith("w-la");
    fireEvent.press(view.getByTestId("client-next-session-quick-edit"));
    expect(view.onQuickEdit).toHaveBeenCalledWith(
      expect.objectContaining({
        programmeId: "p-lean",
        programmeAssignmentId: "pa-1",
        nextAssignmentId: "wa-3",
        workoutId: "w-la",
      }),
    );
  });

  it("no hero without a Quick edit handler, or without a Next", async () => {
    const { adapters, details } = setup();
    const plain = renderIt(adapters);
    await plain.findByText("Week 2 of 12 · 4 a week · 2 workouts");
    expect(plain.queryByTestId("client-next-session")).toBeNull();
    plain.unmount();

    details["p-lean"] = {
      ok: true,
      value: {
        ...LEAN,
        assignments: LEAN.assignments.map((a) => ({ ...a, next: null })),
      },
    };
    const done = renderHero(adapters);
    // PER-191: the line no longer carries "all workouts done"; no Next shows instead.
    await done.findByText("Week 2 of 12 · 4 a week · 2 workouts");
    expect(done.queryByText(/· Next/)).toBeNull();
    expect(done.queryByTestId("client-next-session")).toBeNull();
  });
});
