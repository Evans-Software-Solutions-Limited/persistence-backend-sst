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
import config from "../../../../../tamagui.config";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { TrainerClient } from "@/domain/models/trainerClient";
import type { ProgramAssignmentRow } from "@/domain/models/program";
import type { Result } from "@/shared/errors";
import type { ProgramApiError } from "@/domain/ports/api.port";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useAssignProgramSheet } from "@/state/assign-program-sheet";
import { useUserMode } from "@/state/user-mode";
import { AssignProgramSheet } from "@/ui/presenters/coach/AssignProgramSheet";
import { makeTrainerClients } from "@/ui/presenters/coach/__tests__/trainerClients.fixture";

/**
 * PER-196 review leads: a roster that changes under the sheet, and a run that
 * returns after the sheet closed. The roster hook is swapped for one these
 * tests drive, so the active list can change while clients are ticked.
 */

let mockRoster: TrainerClient[] = [];
jest.mock("@/ui/hooks/useGetTrainerClients", () => ({
  useGetTrainerClients: () => ({ data: mockRoster }),
}));

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: [] }),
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
  return {
    api,
    adapters: {
      api,
      auth,
      storage: new InMemoryStorageAdapter(),
      health: new StubHealthAdapter(),
      notifications: new StubNotificationsAdapter(),
      netInfo: new InMemoryNetInfoAdapter(),
    },
  };
}

function Sheet({ adapters }: { adapters: Adapters }) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, left: 0, right: 0, bottom: 34 },
      }}
    >
      <TamaguiProvider config={config} defaultTheme="dark">
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <AdapterProvider adapters={adapters}>
            <AssignProgramSheet />
          </AdapterProvider>
        </QueryClientProvider>
      </TamaguiProvider>
    </SafeAreaProvider>
  );
}

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const label = () =>
  screen.getByTestId("assign-submit").findByType(Text).props.children;
const line = (id: string) =>
  screen.getByTestId(`assign-line-${id}`).props.children as string;

beforeEach(() => {
  mockRoster = makeTrainerClients();
  useAssignProgramSheet.setState({
    open: false,
    programId: null,
    clientId: null,
    onAssigned: null,
  });
  useUserMode.setState({ mode: "coach", isTrainerEligible: true });
});

describe("AssignProgramSheet runs (PER-196 review)", () => {
  it("unticks a client who dropped off the active roster, and names them in the summary", async () => {
    const { adapters, api } = makeAdapters();
    const view = render(<Sheet adapters={adapters} />);
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1");
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-tom")).toBeTruthy(),
    );
    press("assign-client-c-tom");
    press("assign-client-c-priya");
    await waitFor(() => expect(label()).toBe("Assign to Tom and Priya"));

    // Tom's coaching ends while the sheet is open: the roster drops him.
    mockRoster = mockRoster.filter((c) => c.id !== "c-tom");
    view.rerender(<Sheet adapters={adapters} />);
    await waitFor(() =>
      expect(screen.queryByTestId("assign-client-c-tom")).toBeNull(),
    );

    await act(async () => press("assign-submit"));
    // Only Priya was sent; Tom was held back and the summary says so.
    expect(api.assignProgramCalls.map((c) => c.input.clientId)).toEqual([
      "c-priya",
    ]);
    await waitFor(() =>
      expect(screen.getByTestId("assign-summary").props.children).toBe(
        "Assigned to Priya. Couldn't assign to your client.",
      ),
    );
    // Tom has no row to untick, so he isn't left ticked: nothing remains
    // to send and the button closes the sheet.
    expect(label()).toBe("Done");
    press("assign-submit");
    expect(useAssignProgramSheet.getState().open).toBe(false);
  });

  it("drops a run that returns after the sheet closed and reopened for another programme", async () => {
    const { adapters, api } = makeAdapters();
    let release: () => void = () => {};
    const real = api.assignProgram.bind(api);
    jest.spyOn(api, "assignProgram").mockImplementation(
      (programId, input) =>
        new Promise<Result<ProgramAssignmentRow, ProgramApiError>>(
          (resolve) => {
            release = () => void real(programId, input).then(resolve);
          },
        ),
    );
    const firstOpener = jest.fn();
    render(<Sheet adapters={adapters} />);
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-1", firstOpener);
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-tom")).toBeTruthy(),
    );
    press("assign-client-c-tom");
    await act(async () => press("assign-submit"));

    // While Tom's send is still out, the coach closes the sheet and opens
    // Assign for another programme.
    const secondOpener = jest.fn();
    act(() => {
      useAssignProgramSheet.getState().closeSheet();
    });
    act(() => {
      useAssignProgramSheet.getState().openSheet("program-2", secondOpener);
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-tom")).toBeTruthy(),
    );
    press("assign-client-c-priya");

    // The old run returns.
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });

    // The new sheet is untouched: still open, Tom not marked "Assigned",
    // Priya still ticked, no summary. Only the first opener refreshes.
    expect(useAssignProgramSheet.getState().open).toBe(true);
    expect(useAssignProgramSheet.getState().programId).toBe("program-2");
    expect(line("c-tom")).toBe("No programme");
    expect(screen.queryByTestId("assign-summary")).toBeNull();
    expect(label()).toBe("Assign to Priya");
    expect(firstOpener).toHaveBeenCalledTimes(1);
    expect(secondOpener).not.toHaveBeenCalled();
  });
  it("client-anchored: a run for one programme doesn't land on a programme picked while it ran", async () => {
    const { adapters, api } = makeAdapters();
    const programme = (id: string, name: string) => ({
      id,
      name,
      description: null,
      durationWeeks: 8,
      daysPerWeek: 4,
      workoutCount: 4,
      activeClientCount: 0,
      createdAt: null,
      updatedAt: null,
    });
    api.programs = [
      programme("prog-a", "Strength A"),
      programme("prog-b", "Strength B"),
    ];
    let release: () => void = () => {};
    const real = api.assignProgram.bind(api);
    jest.spyOn(api, "assignProgram").mockImplementation(
      (programId, input) =>
        new Promise<Result<ProgramAssignmentRow, ProgramApiError>>(
          (resolve) => {
            release = () => void real(programId, input).then(resolve);
          },
        ),
    );
    const onAssigned = jest.fn();
    render(<Sheet adapters={adapters} />);
    act(() => {
      useAssignProgramSheet.getState().openForClient("c-tom", onAssigned);
    });
    await waitFor(() =>
      expect(screen.getByTestId("assign-program-prog-a")).toBeTruthy(),
    );
    press("assign-program-prog-a");
    await act(async () => press("assign-submit"));

    // While A's send is out, the coach picks B instead.
    press("assign-program-prog-b");

    // A's run returns assigned: the opener refreshes, but the sheet isn't
    // closed and nothing is written under B, which was never sent.
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(api.assignProgramCalls.map((c) => c.programId)).toEqual(["prog-a"]);
    expect(onAssigned).toHaveBeenCalledTimes(1);
    expect(useAssignProgramSheet.getState().open).toBe(true);
    expect(screen.queryByTestId("assign-summary")).toBeNull();
    expect(
      screen.getByTestId("assign-program-prog-b").props.accessibilityState,
    ).toMatchObject({ selected: true });
  });
});
