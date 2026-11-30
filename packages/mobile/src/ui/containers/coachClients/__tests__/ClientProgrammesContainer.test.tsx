import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { ProgramDetail, ProgramSummary } from "@/domain/models/program";
import type { ApiError, Result } from "@/shared/errors";
import { ClientProgrammesContainer } from "@/ui/containers/coachClients/ClientProgrammesContainer";

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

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
  };
  const utils = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <ClientProgrammesContainer
        clientId="c-sam"
        activeProgramme={null}
        assignments={[]}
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
      await findByText("Week 2 of 12 · 4 a week · workout 4 of 48"),
    ).toBeTruthy();
    expect(getProgram.mock.calls.map((c) => c[0])).toEqual(["p-lean"]);
    expect(getByText("about 50 min · Done")).toBeTruthy();
    expect(getByText("about 60 min · Next")).toBeTruthy();
  });

  it("a programme deleted meanwhile is skipped; other failures show the error", async () => {
    const { adapters, api, details } = setup();
    api.programs = [summary("p-lean", 2), summary("p-gone", 1)];
    const first = renderIt(adapters);
    expect(
      await first.findByText("Week 2 of 12 · 4 a week · workout 4 of 48"),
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
        second.getByText("Week 2 of 12 · 4 a week · workout 4 of 48"),
      ).toBeTruthy(),
    );
  });

  it("re-reads when the screen refreshes", async () => {
    const { adapters, getProgram } = setup();
    const view = renderIt(adapters);
    await view.findByText("Week 2 of 12 · 4 a week · workout 4 of 48");
    const before = getProgram.mock.calls.length;
    view.rerender(
      <AdapterProvider adapters={adapters}>
        <ClientProgrammesContainer
          clientId="c-sam"
          activeProgramme={null}
          assignments={[]}
          refreshKey={1}
          onAssignProgramme={jest.fn()}
          onAssignWorkout={jest.fn()}
          onStartSession={jest.fn()}
        />
      </AdapterProvider>,
    );
    await waitFor(() =>
      expect(getProgram.mock.calls.length).toBeGreaterThan(before),
    );
  });
});
