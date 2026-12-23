import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TamaguiProvider, Text } from "@tamagui/core";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { ReactNode } from "react";
import config from "../../../../../tamagui.config";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useAssignProgramSheet } from "@/state/assign-program-sheet";
import { useUserMode } from "@/state/user-mode";
import {
  AssignProgramSheet,
  WAITING_LINE,
  assignErrorCopy,
} from "@/ui/presenters/coach/AssignProgramSheet";
import { makeTrainerClients } from "@/ui/presenters/coach/__tests__/trainerClients.fixture";
import { settle } from "../../../../../__tests__/settle";

const mockFetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: [] }),
}));
(globalThis as Record<string, unknown>).fetch = mockFetch;

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

function makeAdapters(): { adapters: Adapters; api: InMemoryApiAdapter } {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: "u-1",
    email: "x@y.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const adapters: Adapters = {
    api,
    auth,
    storage: new InMemoryStorageAdapter(),
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(),
  };
  return { adapters, api };
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function Wrapper({
  adapters,
  queryClient,
  children,
}: {
  adapters: Adapters;
  queryClient: QueryClient;
  children: ReactNode;
}) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, left: 0, right: 0, bottom: 34 },
      }}
    >
      <TamaguiProvider config={config} defaultTheme="dark">
        <QueryClientProvider client={queryClient}>
          <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
        </QueryClientProvider>
      </TamaguiProvider>
    </SafeAreaProvider>
  );
}

const okFetch = async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: [] }),
});

beforeEach(() => {
  mockFetch.mockClear();
  mockFetch.mockImplementation(okFetch);
  useAssignProgramSheet.setState({
    open: false,
    programId: null,
    onAssigned: null,
  });
  // Every existing test below exercises the sheet as a trainer would (it's a
  // coach-only surface) — the role gate added for launch fan-out reduction
  // (see the "role gating" describe block) means the data fetches would
  // otherwise never fire without this.
  useUserMode.setState({ mode: "coach", isTrainerEligible: true });
});

describe("assignErrorCopy", () => {
  it("maps every known programCode to friendly copy", () => {
    expect(assignErrorCopy("already_assigned")).toMatch(/already has/i);
    expect(assignErrorCopy("PROGRAM_EMPTY")).toMatch(/add workouts/i);
    expect(assignErrorCopy("not_your_client")).toMatch(/active clients/i);
    expect(assignErrorCopy("not_found")).toMatch(/no longer exists/i);
    expect(assignErrorCopy(undefined)).toMatch(/couldn't assign/i);
    expect(assignErrorCopy("already_assigned", true)).toBe(
      "You already have this programme live.",
    );
    expect(assignErrorCopy("planning_not_available")).toMatch(/coach account/);
    expect(assignErrorCopy("coach_subscription_required")).toMatch(
      /active coach plan/,
    );
  });
});

describe("AssignProgramSheet", () => {
  it("renders nothing (sheet hidden) when the store is closed", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    expect(screen.queryByTestId("assign-program-sheet")).toBeNull();
    await settle();
  });

  it("lists only active clients from the roster", async () => {
    const { adapters, api } = makeAdapters();
    api.trainerClients = makeTrainerClients();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1");
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
    );
    // c-noah is "pending" in the fixture — must not appear.
    expect(screen.queryByTestId("assign-client-c-noah")).toBeNull();
  });

  it("has no start date (PER-140): it says the programme runs in order with Next", async () => {
    const { adapters, api } = makeAdapters();
    api.trainerClients = makeTrainerClients();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1");
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-in-order")).toBeTruthy(),
    );
    expect(screen.queryByTestId("assign-start-date")).toBeNull();
    expect(screen.queryByText(/^start date$/i)).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("assign-client-c-priya"));
    await waitFor(() =>
      expect(screen.getByTestId("assign-in-order").props.children).toMatch(
        /^Priya starts at workout 1 and does them in order\. .*No start date\.$/,
      ),
    );
  });

  it("lists Me first and assigns to Me through the owner route", async () => {
    const { adapters, api } = makeAdapters();
    api.trainerClients = makeTrainerClients();
    const onAssigned = jest.fn();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1", onAssigned);
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
    );
    const rows = screen
      .getAllByRole("checkbox")
      .map((b) => b.props.testID as string | undefined)
      .filter((id) => id?.startsWith("assign-client-"));
    expect(rows[0]).toBe("assign-client-me");

    fireEvent.press(screen.getByTestId("assign-client-me"));
    await waitFor(() =>
      expect(screen.getByTestId("assign-in-order").props.children).toMatch(
        /^You start at workout 1/,
      ),
    );
    fireEvent(screen.getByTestId("assign-toggle-plan"), "valueChange", false);
    await act(async () => {
      fireEvent.press(screen.getByTestId("assign-submit"));
    });
    await waitFor(() => expect(onAssigned).toHaveBeenCalledTimes(1));
    expect(api.assignProgramToMeCalls).toEqual([
      { programId: "program-1", showInPlan: false, showInLibrary: true },
    ]);
    expect(api.assignProgramCalls).toHaveLength(0);
    expect(useAssignProgramSheet.getState().open).toBe(false);
  });

  it("shows the Me refusal copy when the coach plan has lapsed", async () => {
    const { adapters, api } = makeAdapters();
    api.trainerClients = makeTrainerClients();
    api.nextProgramError = {
      code: "coach_subscription_required",
      message: "boom",
    };
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1");
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-me")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("assign-client-me"));
    await act(async () => {
      fireEvent.press(screen.getByTestId("assign-submit"));
    });
    await waitFor(() =>
      expect(screen.getByText(/active coach plan/i)).toBeTruthy(),
    );
    expect(useAssignProgramSheet.getState().open).toBe(true);
  });

  it("submits assignProgram with the selected client + toggles, then closes and calls onAssigned", async () => {
    const { adapters, api } = makeAdapters();
    api.trainerClients = makeTrainerClients();
    const onAssigned = jest.fn();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1", onAssigned);
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("assign-client-c-priya"));
    fireEvent(
      screen.getByTestId("assign-toggle-library"),
      "valueChange",
      false,
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId("assign-submit"));
    });

    await waitFor(() => expect(onAssigned).toHaveBeenCalledTimes(1));
    expect(api.assignProgramCalls).toHaveLength(1);
    expect(api.assignProgramCalls[0]).toMatchObject({
      programId: "program-1",
      input: {
        clientId: "c-priya",
        showInPlan: true,
        showInLibrary: false,
      },
    });
    // Sequence mode: no start date is ever sent (PER-140).
    expect(api.assignProgramCalls[0]!.input).not.toHaveProperty("startDate");
    expect(useAssignProgramSheet.getState().open).toBe(false);
  });

  it("disables Assign until a client is selected", async () => {
    const { adapters, api } = makeAdapters();
    api.trainerClients = makeTrainerClients();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1");
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-submit")).toBeTruthy(),
    );
    expect(
      screen.getByTestId("assign-submit").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    await settle();
  });

  it("maps a 409 already_assigned failure to friendly inline copy without closing", async () => {
    const { adapters, api } = makeAdapters();
    api.trainerClients = makeTrainerClients();
    api.nextProgramError = {
      code: "already_assigned",
      message: "boom",
    };
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1");
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("assign-client-c-priya"));

    await act(async () => {
      fireEvent.press(screen.getByTestId("assign-submit"));
    });

    await waitFor(() =>
      expect(screen.getByTestId("assign-line-c-priya").props.children).toBe(
        "This client already has this programme active.",
      ),
    );
    expect(useAssignProgramSheet.getState().open).toBe(true);
  });

  it("maps a 422 PROGRAM_EMPTY failure to friendly inline copy", async () => {
    const { adapters, api } = makeAdapters();
    api.trainerClients = makeTrainerClients();
    api.nextProgramError = { code: "PROGRAM_EMPTY", message: "boom" };
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1");
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("assign-client-c-priya"));
    await act(async () => {
      fireEvent.press(screen.getByTestId("assign-submit"));
    });
    await waitFor(() => expect(screen.getByText(/add workouts/i)).toBeTruthy());
  });

  it("maps a 403 not_your_client failure to friendly inline copy", async () => {
    const { adapters, api } = makeAdapters();
    api.trainerClients = makeTrainerClients();
    api.nextProgramError = { code: "not_your_client", message: "boom" };
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1");
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("assign-client-c-priya"));
    await act(async () => {
      fireEvent.press(screen.getByTestId("assign-submit"));
    });
    await waitFor(() =>
      expect(screen.getByText(/your active clients/i)).toBeTruthy(),
    );
  });

  it("resets the form when the sheet closes", async () => {
    const { adapters, api } = makeAdapters();
    api.trainerClients = makeTrainerClients();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1");
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("assign-client-c-priya"));

    act(() => {
      useAssignProgramSheet.getState().closeSheet();
    });
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-2");
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
    );
    expect(
      screen.getByTestId("assign-client-c-priya").props.accessibilityState,
    ).toMatchObject({ checked: false });
  });

  // -- client-anchored mode (openForClient, from Client Detail) --

  const PROGRAMME = {
    id: "prog-9",
    name: "Hypertrophy 8wk",
    description: null,
    durationWeeks: 8,
    daysPerWeek: 5,
    workoutCount: 5,
    activeClientCount: 0,
    createdAt: null,
    updatedAt: null,
  };

  it("client-anchored: picks a PROGRAMME and assigns it to the fixed client", async () => {
    const { adapters, api } = makeAdapters();
    api.programs = [PROGRAMME];
    const onAssigned = jest.fn();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openForClient("client-42", onAssigned);
    });
    // Program picker (not the client picker) is shown.
    await waitFor(() =>
      expect(screen.getByTestId("assign-program-prog-9")).toBeTruthy(),
    );
    expect(screen.queryByTestId("assign-client-c-priya")).toBeNull();

    fireEvent.press(screen.getByTestId("assign-program-prog-9"));
    await act(async () => {
      fireEvent.press(screen.getByTestId("assign-submit"));
    });

    await waitFor(() => expect(onAssigned).toHaveBeenCalledTimes(1));
    expect(api.assignProgramCalls[0]).toMatchObject({
      programId: "prog-9",
      input: { clientId: "client-42" },
    });
    expect(useAssignProgramSheet.getState().open).toBe(false);
  });

  it("client-anchored: disables Assign until a programme is picked", async () => {
    const { adapters, api } = makeAdapters();
    api.programs = [PROGRAMME];
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <AssignProgramSheet />
      </Wrapper>,
    );
    act(() => {
      useAssignProgramSheet.getState().openForClient("client-42");
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-submit")).toBeTruthy(),
    );
    expect(
      screen.getByTestId("assign-submit").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    await settle();
  });

  // Role gating (launch fan-out reduction): this sheet is root-mounted always
  // (feedback_sheets_mount_at_root) and coach-only. Without the eligibility
  // check every athlete's cold launch fired `/trainers/me/clients` +
  // `/trainers/me/programs`, both of which can only ever 403 for a
  // non-trainer.
  describe("role gating (isTrainerEligible)", () => {
    it("a non-trainer, even with the sheet open, fires no client/programme requests", async () => {
      const { adapters, api } = makeAdapters();
      api.trainerClients = makeTrainerClients();
      api.programs = [PROGRAMME];
      useUserMode.setState({ mode: "athlete", isTrainerEligible: false });
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <AssignProgramSheet />
        </Wrapper>,
      );
      act(() => {
        useAssignProgramSheet.getState().openSheet("program-1");
      });
      await waitFor(() =>
        expect(screen.getByTestId("assign-program-sheet")).toBeTruthy(),
      );
      // Give any (incorrectly) in-flight fetch a chance to land.
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(api.getTrainerClientsCalls).toBe(0);
      expect(api.listProgramsCalls).toBe(0);
      // No roster fixture ever arrives — the picker shows the empty state.
      expect(screen.getByText(/no active clients yet/i)).toBeTruthy();
    });

    it("a trainer with the sheet open fires the client/programme requests", async () => {
      const { adapters, api } = makeAdapters();
      api.trainerClients = makeTrainerClients();
      api.programs = [PROGRAMME];
      useUserMode.setState({ mode: "coach", isTrainerEligible: true });
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <AssignProgramSheet />
        </Wrapper>,
      );
      act(() => {
        useAssignProgramSheet.getState().openSheet("program-1");
      });
      await waitFor(() =>
        expect(api.getTrainerClientsCalls).toBeGreaterThan(0),
      );
      expect(api.listProgramsCalls).toBeGreaterThan(0);
    });

    it("a never-opened sheet fires nothing even for an eligible trainer", async () => {
      const { adapters, api } = makeAdapters();
      api.trainerClients = makeTrainerClients();
      useUserMode.setState({ mode: "coach", isTrainerEligible: true });
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <AssignProgramSheet />
        </Wrapper>,
      );
      // Sheet starts closed (beforeEach) — trainer-eligible alone must not fetch.
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(api.getTrainerClientsCalls).toBe(0);
      expect(api.listProgramsCalls).toBe(0);
    });

    // The sheet is root-mounted, so CLOSING it is not an unmount — the tree
    // stays alive with `enabled` flipped back to false. This exercises that
    // transition rather than only the never-opened case: the pre-existing
    // version of this test asserted a sheet that was never opened, which is
    // structurally incapable of catching a close-transition regression
    // (Inspector Brad).
    it("closing an opened sheet stops further requests, and reopening does not re-spam", async () => {
      const { adapters, api } = makeAdapters();
      api.trainerClients = makeTrainerClients();
      api.programs = [PROGRAMME];
      useUserMode.setState({ mode: "coach", isTrainerEligible: true });
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <AssignProgramSheet />
        </Wrapper>,
      );

      act(() => {
        useAssignProgramSheet.getState().openSheet("program-1");
      });
      await waitFor(() =>
        expect(api.getTrainerClientsCalls).toBeGreaterThan(0),
      );
      const clientsAfterOpen = api.getTrainerClientsCalls;
      const programsAfterOpen = api.listProgramsCalls;

      act(() => {
        useAssignProgramSheet.getState().closeSheet();
      });
      // Let any chain that failed to stop itself schedule and fire.
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(api.getTrainerClientsCalls).toBe(clientsAfterOpen);
      expect(api.listProgramsCalls).toBe(programsAfterOpen);

      // Reopening reads the now-fresh cache rather than refetching — the
      // one-shot latch is armed for this user and the data is no longer stale.
      act(() => {
        useAssignProgramSheet.getState().openSheet("program-1");
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(api.getTrainerClientsCalls).toBe(clientsAfterOpen);
      expect(api.listProgramsCalls).toBe(programsAfterOpen);
    });
  });

  // -- PER-196 (C2d): several people at once, with search and filters --

  describe("several at once (PER-196)", () => {
    const PROG_1 = {
      id: "program-1",
      name: "Strength block",
      description: null,
      durationWeeks: 8,
      daysPerWeek: 4,
      workoutCount: 24,
      activeClientCount: 0,
      createdAt: null,
      updatedAt: null,
    };

    function renderOpen(adapters: Adapters, onAssigned?: () => void): void {
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <AssignProgramSheet />
        </Wrapper>,
      );
      act(() => {
        useAssignProgramSheet.getState().openSheet("program-1", onAssigned);
      });
    }

    const press = (id: string) => fireEvent.press(screen.getByTestId(id));
    const label = () =>
      screen.getByTestId("assign-submit").findByType(Text).props.children;
    const line = (id: string) =>
      screen.getByTestId(`assign-line-${id}`).props.children as string;
    const checked = (id: string) =>
      screen.getByTestId(`assign-client-${id}`).props.accessibilityState;

    it("titles the sheet with the programme and names who it goes to", async () => {
      const { adapters, api } = makeAdapters();
      api.trainerClients = makeTrainerClients();
      api.programs = [PROG_1];
      renderOpen(adapters);
      await waitFor(() =>
        expect(screen.getByText("Assign Strength block")).toBeTruthy(),
      );
      await waitFor(() =>
        expect(screen.getByTestId("assign-client-c-tom")).toBeTruthy(),
      );
      expect(screen.getByText("Pick yourself, clients, or both.")).toBeTruthy();
      expect(line("me")).toBe("Your own training · in athlete mode");
      expect(line("c-tom")).toBe("No programme");
      expect(label()).toBe("Assign programme");
      press("assign-client-me");
      press("assign-client-c-tom");
      await waitFor(() => expect(label()).toBe("Assign to you and Tom"));
      expect(checked("me")).toMatchObject({ checked: true });
      expect(checked("c-tom")).toMatchObject({ checked: true });
      // Ticking again unticks.
      press("assign-client-c-tom");
      await waitFor(() => expect(label()).toBe("Assign to you"));
      expect(checked("c-tom")).toMatchObject({ checked: false });
      // Several people: the in-order line speaks of "they".
      press("assign-client-c-priya");
      await waitFor(() =>
        expect(screen.getByTestId("assign-in-order").props.children).toMatch(
          /^They start at workout 1/,
        ),
      );
      // No dates anywhere: no "Starts" row, no "Ending soon" chip.
      expect(screen.queryByText(/^Starts$/)).toBeNull();
      expect(screen.queryByText(/Ending soon/)).toBeNull();
    });

    it("searches clients and filters to those with no programme, keeping what's ticked", async () => {
      const { adapters, api } = makeAdapters();
      api.trainerClients = makeTrainerClients([
        { programLabel: "Lean bulk · Wk 6 / 12" },
      ]);
      renderOpen(adapters);
      await waitFor(() =>
        expect(screen.getByTestId("assign-client-c-tom")).toBeTruthy(),
      );
      // 5 active clients in the fixture (the pending one isn't counted).
      expect(screen.getByTestId("assign-search-input").props.placeholder).toBe(
        "Search 5 clients",
      );
      expect(line("c-tom")).toBe("On Lean bulk · Wk 6 / 12");
      expect(
        screen.getByTestId("assign-filter-all").props.accessibilityLabel,
      ).toBe("All, 5");
      expect(
        screen.getByTestId("assign-filter-noProgramme").props
          .accessibilityLabel,
      ).toBe("No programme, 4");

      press("assign-client-c-tom");
      press("assign-filter-noProgramme");
      await waitFor(() =>
        expect(screen.queryByTestId("assign-client-c-tom")).toBeNull(),
      );
      // Me is always listed first, whatever the filter.
      expect(screen.getByTestId("assign-client-me")).toBeTruthy();
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy();
      // Tom stays ticked while hidden.
      expect(label()).toBe("Assign to Tom");

      press("assign-filter-all");
      fireEvent.changeText(screen.getByTestId("assign-search-input"), "pri");
      await waitFor(() =>
        expect(screen.queryByTestId("assign-client-c-tom")).toBeNull(),
      );
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy();
      fireEvent.changeText(screen.getByTestId("assign-search-input"), "zzz");
      await waitFor(() =>
        expect(screen.getByTestId("assign-no-match")).toBeTruthy(),
      );
      fireEvent.changeText(screen.getByTestId("assign-search-input"), "");
      await waitFor(() =>
        expect(checked("c-tom")).toMatchObject({ checked: true }),
      );
    });

    it("assigns to Me and each client in turn, then closes", async () => {
      const { adapters, api } = makeAdapters();
      api.trainerClients = makeTrainerClients();
      const onAssigned = jest.fn();
      renderOpen(adapters, onAssigned);
      await waitFor(() =>
        expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
      );
      press("assign-client-c-priya");
      press("assign-client-me");
      press("assign-client-c-tom");
      await waitFor(() => expect(label()).toBe("Assign to you, Priya and Tom"));
      await act(async () => press("assign-submit"));
      await waitFor(() => expect(onAssigned).toHaveBeenCalledTimes(1));
      // Ticking order is sending order.
      expect(api.assignProgramToMeCalls).toEqual([
        { programId: "program-1", showInPlan: true, showInLibrary: true },
      ]);
      expect(api.assignProgramCalls.map((c) => c.input.clientId)).toEqual([
        "c-priya",
        "c-tom",
      ]);
      for (const c of api.assignProgramCalls) {
        expect(c.input).not.toHaveProperty("startDate");
      }
      expect(useAssignProgramSheet.getState().open).toBe(false);
    });

    it("reports a partial failure per client and keeps only the refused ticked", async () => {
      const { adapters, api } = makeAdapters();
      api.trainerClients = makeTrainerClients();
      const real = api.assignProgram.bind(api);
      const spy = jest
        .spyOn(api, "assignProgram")
        .mockImplementation(async (programId, input) => {
          if (input.clientId === "c-tom" && spy.mock.calls.length === 1) {
            return {
              ok: false,
              error: {
                kind: "api",
                code: "server",
                message: "live",
                status: 409,
                programCode: "already_assigned",
              },
            };
          }
          return real(programId, input);
        });
      const onAssigned = jest.fn();
      renderOpen(adapters, onAssigned);
      await waitFor(() =>
        expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
      );
      press("assign-client-c-tom");
      press("assign-client-c-priya");
      await act(async () => press("assign-submit"));

      await waitFor(() =>
        expect(screen.getByTestId("assign-summary").props.children).toBe(
          "Assigned to Priya. Couldn't assign to Tom.",
        ),
      );
      // Priya's was saved (the opener refreshes); the sheet stays open.
      expect(onAssigned).toHaveBeenCalledTimes(1);
      expect(useAssignProgramSheet.getState().open).toBe(true);
      expect(line("c-priya")).toBe("Assigned");
      expect(checked("c-priya")).toMatchObject({
        checked: true,
        disabled: true,
      });
      expect(line("c-tom")).toBe(
        "This client already has this programme active.",
      );
      expect(checked("c-tom")).toMatchObject({ checked: true });
      expect(label()).toBe("Assign to Tom");
      // Priya can't be sent twice.
      press("assign-client-c-priya");
      expect(label()).toBe("Assign to Tom");

      // Try again: only Tom is sent, and with nothing left the sheet closes.
      await act(async () => press("assign-submit"));
      await waitFor(() =>
        expect(useAssignProgramSheet.getState().open).toBe(false),
      );
      expect(spy.mock.calls.map(([, i]) => i.clientId)).toEqual([
        "c-tom",
        "c-priya",
        "c-tom",
      ]);
      expect(onAssigned).toHaveBeenCalledTimes(2);
    });

    it("offline: queues each person as its own row and says they're waiting", async () => {
      const { adapters, api } = makeAdapters();
      (adapters.netInfo as InMemoryNetInfoAdapter).setConnected(false);
      api.trainerClients = makeTrainerClients();
      const onAssigned = jest.fn();
      renderOpen(adapters, onAssigned);
      await waitFor(() =>
        expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
      );
      // Let the connection probe land.
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      press("assign-client-me");
      press("assign-client-c-priya");
      // Truly offline: the queue's own send can't get through either.
      mockFetch.mockImplementation(async () => {
        throw new TypeError("Network request failed");
      });
      await act(async () => press("assign-submit"));

      await waitFor(() =>
        expect(screen.getByTestId("assign-summary").props.children).toBe(
          "Waiting to send to you and Priya: it assigns when you're back online.",
        ),
      );
      expect(api.assignProgramCalls).toHaveLength(0);
      expect(api.assignProgramToMeCalls).toHaveLength(0);
      expect(onAssigned).not.toHaveBeenCalled();
      const rows = adapters.storage
        .getUncompletedMutations()
        .filter((e) => e.entityType === "coach_program_assign");
      expect(rows.map((r) => r.endpoint)).toEqual([
        "/users/me/program-assignments",
        "/trainers/me/programs/program-1/assign",
      ]);
      expect(new Set(rows.map((r) => r.idempotencyKey)).size).toBe(2);
      expect(line("me")).toBe(WAITING_LINE);
      expect(line("c-priya")).toBe(WAITING_LINE);
      expect(checked("c-priya")).toMatchObject({ disabled: true });
      expect(label()).toBe("Done");

      // Reopened later, the queued ones still say they're waiting.
      act(() => {
        useAssignProgramSheet.getState().closeSheet();
      });
      act(() => {
        useAssignProgramSheet.getState().openSheet("program-1");
      });
      await waitFor(() => expect(line("c-priya")).toBe(WAITING_LINE));
      expect(line("c-tom")).toBe("No programme");
      expect(screen.queryByTestId("assign-summary")).toBeNull();
    });

    it("queues a client whose request got no answer, alongside the others", async () => {
      const { adapters, api } = makeAdapters();
      api.trainerClients = makeTrainerClients();
      const real = api.assignProgram.bind(api);
      jest
        .spyOn(api, "assignProgram")
        .mockImplementation(async (programId, input) =>
          input.clientId === "c-tom"
            ? {
                ok: false,
                error: { kind: "api", code: "timeout", message: "slow" },
              }
            : real(programId, input),
        );
      renderOpen(adapters);
      await waitFor(() =>
        expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
      );
      press("assign-client-c-tom");
      press("assign-client-c-priya");
      mockFetch.mockImplementation(async () => {
        throw new TypeError("Network request failed");
      });
      await act(async () => press("assign-submit"));
      await waitFor(() =>
        expect(screen.getByTestId("assign-summary").props.children).toBe(
          "Assigned to Priya. Waiting to send to Tom: it assigns when you're back online.",
        ),
      );
      expect(
        adapters.storage
          .getUncompletedMutations()
          .map((e) => e.entityId?.split(":").slice(1).join(":")),
      ).toContain("program-1:c-tom");
    });
  });
});
