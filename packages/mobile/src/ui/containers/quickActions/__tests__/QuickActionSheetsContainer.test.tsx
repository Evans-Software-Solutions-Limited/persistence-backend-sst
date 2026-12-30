const mockPush = jest.fn();
let mockPathname = "/";
jest.mock("expo-router", () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
  usePathname: () => mockPathname,
}));
const mockShowScheduled = jest.fn();
jest.mock("@/ui/navigation/showLogged", () => ({
  showScheduledSession: (...a: unknown[]) => mockShowScheduled(...a),
}));
const mockRefreshChat = jest.fn();
jest.mock("@/ui/hooks/useChat", () => ({
  useChatThreads: () => ({
    refresh: mockRefreshChat,
    threads: [
      {
        channelId: "coach-rel-1",
        state: "active",
        otherParty: { id: "c-tom", name: "Tom Hayward", avatarUrl: null },
      },
    ],
  }),
}));
// The sheet itself has its own tests; this is what P hands it.
const mockSchedule = jest.fn();
jest.mock("@/ui/containers/coachCalendar/ScheduleSheetContainer", () => ({
  ScheduleSheetContainer: (p: unknown) => {
    mockSchedule(p);
    return null;
  },
}));

// eslint-disable-next-line import/first
import { act, fireEvent, waitFor } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import { Alert } from "react-native";
// eslint-disable-next-line import/first
import { useQuickActions, type QuickActionSheet } from "@/state/quick-actions";
// eslint-disable-next-line import/first
import { useUserMode } from "@/state/user-mode";
// eslint-disable-next-line import/first
import { makeTrainerClients } from "@/ui/presenters/coach/__tests__/trainerClients.fixture";
// eslint-disable-next-line import/first
import { renderWithTheme } from "../../../../../__tests__/test-utils";
// eslint-disable-next-line import/first
import { QuickActionSheetsContainer } from "../QuickActionSheetsContainer";
// eslint-disable-next-line import/first
import { makeHarness } from "./quickActionsKit";

/** PER-242: the sheets a coach's quick actions open. */

function setup(clients = makeTrainerClients()) {
  const harness = makeHarness();
  harness.api.trainerClients = clients;
  const view = renderWithTheme(harness.wrap(<QuickActionSheetsContainer />));
  return { ...harness, ...view };
}
const open = (sheet: QuickActionSheet) =>
  act(async () => useQuickActions.getState().openSheet(sheet));

beforeEach(() => {
  jest.clearAllMocks();
  mockPathname = "/";
  useUserMode.setState({ mode: "coach", isTrainerEligible: true });
  useQuickActions.setState({ sheet: null });
});

it("asks for the clients only once a sheet needs them", async () => {
  const { api } = setup();
  await act(async () => {});
  expect(api.getTrainerClientsCalls).toBe(0);
  await open("train");
  await waitFor(() => expect(api.getTrainerClientsCalls).toBe(1));
});

it("an athlete never reads clients, whatever is open", async () => {
  useUserMode.setState({ mode: "athlete", isTrainerEligible: false });
  const { api, queryByTestId } = setup();
  await open("train");
  expect(api.getTrainerClientsCalls).toBe(0);
  expect(queryByTestId("quick-actions-client-picker")).toBeNull();
});

it("Train a client now lists active clients, and opens the chosen one's Training", async () => {
  const [tom, marcus] = makeTrainerClients();
  const v = setup([tom!, { ...marcus!, status: "pending" }]);
  await open("train");
  await waitFor(() => expect(v.getByTestId("plan-pick-c-tom")).toBeTruthy());
  expect(v.queryByTestId("plan-pick-c-marcus")).toBeNull();
  fireEvent.press(v.getByTestId("plan-pick-c-tom"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/(app)/clients/[id]",
    params: { id: "c-tom", name: "Tom Hayward", tab: "training" },
  });
  expect(useQuickActions.getState().sheet).toBeNull();
});

it("Log a client's weight opens the weight form for the chosen client", async () => {
  const v = setup();
  await open("weight");
  expect(v.getByText("Log a client's weight")).toBeTruthy();
  await waitFor(() => expect(v.getByTestId("plan-pick-c-tom")).toBeTruthy());
  fireEvent.press(v.getByTestId("plan-pick-c-tom"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/(app)/clients/[id]/log-weight",
    params: { id: "c-tom", name: "Tom Hayward", from: "quickActions" },
  });
});

it("says when the weight is logged from that client's own page (PER-266)", async () => {
  mockPathname = "/clients/c-tom";
  const v = setup();
  await open("weight");
  await waitFor(() => expect(v.getByTestId("plan-pick-c-tom")).toBeTruthy());
  fireEvent.press(v.getByTestId("plan-pick-c-tom"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/(app)/clients/[id]/log-weight",
    params: {
      id: "c-tom",
      name: "Tom Hayward",
      from: "quickActionsOnClient",
    },
  });
});

it("says when there is nobody to pick", async () => {
  const v = setup([]);
  await open("train");
  await waitFor(() =>
    expect(v.getByText("No active clients yet.")).toBeTruthy(),
  );
});

it("says when the clients couldn't load, not that there are none", async () => {
  const harness = makeHarness();
  jest.spyOn(harness.api, "getTrainerClients").mockResolvedValue({
    ok: false,
    // Not a network error: those are retried for a while first.
    error: { kind: "api", code: "unauthorized", message: "no" },
  });
  const v = renderWithTheme(harness.wrap(<QuickActionSheetsContainer />));
  await open("train");
  await waitFor(() =>
    expect(v.getByText("Couldn't load your clients.")).toBeTruthy(),
  );
  expect(v.queryByText("No active clients yet.")).toBeNull();
});

it("Message a client refreshes the threads and opens the chosen one", async () => {
  const v = setup();
  await open("message");
  expect(mockRefreshChat).toHaveBeenCalledTimes(1);
  fireEvent.press(v.getByTestId("chat-new-message-coach-rel-1"));
  expect(JSON.stringify(mockPush.mock.calls[0])).toContain("coach-rel-1");
  expect(v.queryByTestId("chat-new-message")).toBeNull();
});

it("Schedule books with the active clients, then shows the calendar on that day", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const [tom, marcus] = makeTrainerClients();
  setup([tom!, { ...marcus!, status: "pending" }]);
  await open("schedule");
  const last = () => mockSchedule.mock.calls.at(-1)![0];
  await waitFor(() =>
    expect(last()).toMatchObject({
      target: { mode: "create" },
      clients: [{ id: "c-tom", name: "Tom Hayward" }],
    }),
  );
  // Closed before the save landed: nobody is moved.
  const startsAt = "2027-01-04T09:00:00.000Z";
  await act(async () =>
    last().onSaved("Session scheduled", { startsAt, open: false }),
  );
  expect(mockShowScheduled).not.toHaveBeenCalled();
  await act(async () =>
    last().onSaved("Session scheduled", { startsAt, open: true }),
  );
  expect(mockShowScheduled).toHaveBeenCalledWith(startsAt, "Session scheduled");
  // No pop-up that only says it saved.
  expect(alert).not.toHaveBeenCalled();
  // The sheet closes itself.
  await act(async () => last().onClose());
  expect(useQuickActions.getState().sheet).toBeNull();
  alert.mockRestore();
});

it("leaving coach mode closes what was open", async () => {
  setup();
  await open("train");
  await act(async () => useUserMode.setState({ mode: "athlete" }));
  expect(useQuickActions.getState().sheet).toBeNull();
});
