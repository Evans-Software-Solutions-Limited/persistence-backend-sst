let mockSegments: string[] = [];
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockDismiss = jest.fn();
jest.mock("expo-router", () => ({
  __esModule: true,
  router: {
    push: (...a: unknown[]) => mockPush(...a),
    dismiss: () => mockDismiss(),
    setParams: jest.fn(),
    navigate: jest.fn(),
  },
  useRouter: () => ({}),
  useSegments: () => mockSegments,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) =>
    // Once per visit, as focus does.
    jest.requireActual("react").useEffect(() => cb(), []),
  Redirect: () => null,
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual(
    "@react-native-async-storage/async-storage/jest/async-storage-mock",
  ),
);
jest.mock("@gorhom/bottom-sheet", () =>
  jest
    .requireActual("../../../../../__tests__/closing-sheet-mock")
    .closingSheetMock(),
);

// eslint-disable-next-line import/first
import AsyncStorage from "@react-native-async-storage/async-storage";
// eslint-disable-next-line import/first
import { act, fireEvent } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import type { SocialRelationship } from "@/domain/ports/togetherSocial.port";
// eslint-disable-next-line import/first
import { editRow, startOnePhone } from "@/domain/services/onePhoneSession";
// eslint-disable-next-line import/first
import { useActiveWorkout } from "@/state/active-workout";
// eslint-disable-next-line import/first
import { useFuelSheets } from "@/state/fuel-sheets";
// eslint-disable-next-line import/first
import { useHomeSheets } from "@/state/home-sheets";
// eslint-disable-next-line import/first
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
// eslint-disable-next-line import/first
import { usePartnerRequests } from "@/state/partner-requests";
// eslint-disable-next-line import/first
import { useQuickActions } from "@/state/quick-actions";
// eslint-disable-next-line import/first
import { useUserMode } from "@/state/user-mode";
// eslint-disable-next-line import/first
import { IconHome } from "@/ui/components/icons";
// eslint-disable-next-line import/first
import { ActiveSessionContainer } from "@/ui/containers/ActiveSessionContainer";
// eslint-disable-next-line import/first
import { QuickActionsBar } from "@/ui/containers/quickActions/QuickActionsBar";
// eslint-disable-next-line import/first
import {
  makeHarness,
  USER,
} from "@/ui/containers/quickActions/__tests__/quickActionsKit";
// eslint-disable-next-line import/first
import {
  jo,
  mintUuid,
  ok,
  ownSession,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
// eslint-disable-next-line import/first
import { renderWithTheme } from "../../../../../__tests__/test-utils";
// eslint-disable-next-line import/first
import { OnePhoneHost } from "../OnePhoneHost";

/** One-phone partners and P, the tab bar's button (PER-254 with PER-242). */

const TABS = [{ id: "index", icon: IconHome, label: "Home" }];
const request = {
  id: "r1",
  userId: USER,
  friendId: jo.userId,
  initiatedBy: jo.userId,
  status: "pending",
  createdAt: "2026-12-23T10:00:00Z",
  updatedAt: "2026-12-23T10:00:00Z",
  person: { userId: jo.userId, displayName: "Jo Hart", avatarUrl: null },
} as SocialRelationship;

let client: ReturnType<typeof makeHarness>["queryClient"];
function setup() {
  const h = makeHarness();
  let requests: SocialRelationship[] = [];
  Object.assign(h.api, {
    togetherSocial: {
      requests: async () => ok({ data: requests, nextCursor: null }),
    },
  });
  const listeners = new Set<(info?: { type: string | null }) => void>();
  h.notifications.addNotificationReceivedListener = ((
    l: (info?: { type: string | null }) => void,
  ) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }) as never;
  const App = () =>
    h.wrap(
      <>
        {mockSegments[1] === "session" ? (
          <ActiveSessionContainer />
        ) : (
          <QuickActionsBar
            tabs={TABS}
            active="index"
            mode="athlete"
            onChange={jest.fn()}
          />
        )}
        <OnePhoneHost />
      </>,
    );
  client = h.queryClient;
  return {
    ...h,
    App,
    arrives: async () => {
      await act(async () => {
        requests = [request];
        listeners.forEach((l) => l({ type: "friend_request" }));
      });
      // Time for it to be read and offered, so a check that nothing opened
      // isn't just early.
      for (let i = 0; i < 5; i++) await settle();
    },
  };
}
type View = ReturnType<typeof renderWithTheme>;
const settle = () => act(async () => {});
// The open menu hides everything beside it from screen readers, and so from
// queries: count those too, or a sheet over the menu would go unseen.
const asking = (v: View) =>
  v.queryAllByText("Jo Hart wants to be your training partner", {
    includeHiddenElements: true,
  }).length;
const press = (v: View, id: string) =>
  act(async () => void fireEvent.press(v.getByTestId(id)));

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockSegments = ["(app)", "(tabs)"];
  mockParams = {};
  useUserMode.setState({ mode: "athlete", isTrainerEligible: false });
  useQuickActions.setState({ sheet: null, panelOpen: false });
  useFuelSheets.setState({ sheet: null });
  useHomeSheets.setState({ sheet: null });
  usePartnerRequests.setState({ ownQrVisible: false, atQr: null, revision: 0 });
  useActiveWorkout.setState({ active: null, expanded: false });
  useOnePhoneSessionStore.getState().reset();
});
afterEach(async () => {
  await settle();
  // Its clean-up timers would keep Jest open.
  client.clear();
});

describe("a partner request and P's menu", () => {
  it("waits while the menu is open, and shows once when it closes", async () => {
    const { App, arrives } = setup();
    const v = renderWithTheme(<App />);
    await settle();
    await press(v, "p-button");
    await arrives();
    expect(v.getByTestId("quick-actions-panel")).toBeTruthy();
    expect(asking(v)).toBe(0);
    await press(v, "p-button");
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
    expect(asking(v)).toBe(1);
  });

  it.each([
    ["Weigh in", "weigh-in", () => useHomeSheets.getState().close()],
    ["Log food", "log-food", () => useFuelSheets.getState().close()],
  ])("waits for %s, opened from the menu, too", async (_name, id, close) => {
    const { App, arrives } = setup();
    const v = renderWithTheme(<App />);
    await settle();
    await press(v, "p-button");
    await arrives();
    await press(v, `quick-action-${id}`);
    expect(v.queryByTestId("quick-actions-panel")).toBeNull();
    expect(asking(v)).toBe(0);
    await act(async () => close());
    expect(asking(v)).toBe(1);
  });

  it("waits for a coach's sheet from the menu", async () => {
    const { App, arrives } = setup();
    const v = renderWithTheme(<App />);
    await settle();
    await act(async () => useQuickActions.getState().openSheet("schedule"));
    await arrives();
    expect(asking(v)).toBe(0);
    await act(async () => useQuickActions.getState().closeSheet());
    expect(asking(v)).toBe(1);
  });

  it("isn't held once a tab bar with its menu open has gone", async () => {
    const { App, arrives } = setup();
    const v = renderWithTheme(<App />);
    await settle();
    await press(v, "p-button");
    expect(useQuickActions.getState().panelOpen).toBe(true);
    v.unmount();
    expect(useQuickActions.getState().panelOpen).toBe(false);
    const again = renderWithTheme(<App />);
    await arrives();
    expect(asking(again)).toBe(1);
  });
});

it("P returns to a one-phone workout with its partners and their sets, after a restart too", async () => {
  const { App, storage, arrives } = setup();
  const own = ownSession({ userId: USER });
  storage.cacheActiveSession(USER, own);
  const live = startOnePhone(own, [jo], mintUuid);
  const [row] = Object.values(live.partners[0]!.rows)[0]!;
  const store = useOnePhoneSessionStore.getState();
  await store.load(USER);
  await store.begin(
    USER,
    editRow(live, jo.userId, row!.setId, { reps: 8, weightKg: 72.5 }),
  );
  store.reset();
  const v = renderWithTheme(<App />);
  await settle();
  await press(v, "p-button");
  await arrives();
  await press(v, "quick-actions-open-running");
  expect(mockPush).toHaveBeenCalledTimes(1);
  const [path, query] = (mockPush.mock.calls[0]![0] as string).split("?");
  expect(path).toBe("/(app)/session");
  mockSegments = ["(app)", "session"];
  mockParams = Object.fromEntries(new URLSearchParams(query));
  v.rerender(<App />);
  await settle();
  expect(v.getByText("One phone · 2 people")).toBeTruthy();
  fireEvent.press(v.getByRole("tab", { name: "Show Jo Hart’s workout" }));
  await settle();
  expect(v.getByTestId("active-session-partner-list")).toBeTruthy();
  expect(v.getByDisplayValue("72.5")).toBeTruthy();
  // The request that came while the menu was open waits for the workout.
  expect(asking(v)).toBe(0);
});
