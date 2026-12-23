import { fireEvent, within } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
jest.mock("@/ui/containers/TogetherHubContainer", () => ({
  TogetherHubContainer: () => {
    const { View } = jest.requireActual("react-native");
    return <View testID="together-body" />;
  },
}));
const mockTogetherGate = {
  allowed: true,
  state: "allowed" as "allowed" | "locked" | "pending" | "unavailable",
  onUpgrade: jest.fn(),
  retry: jest.fn(),
};
jest.mock("@/ui/hooks/useTogetherGate", () => ({
  useTogetherGate: () => mockTogetherGate,
}));
beforeEach(() => {
  mockTogetherGate.allowed = true;
  mockTogetherGate.state = "allowed";
  mockTogetherGate.onUpgrade.mockClear();
  mockTogetherGate.retry.mockClear();
});

/**
 * TrainHubContainer tests.
 *
 * Spec: specs/14-navigation/design.md § <TrainHubContainer>
 *       specs/14-navigation/requirements.md STORY-005 (AC 5.1–5.6)
 * Closes: specs/14-navigation/tasks.md T-14.1.4 (Train hub integration half),
 *         STORY-009 AC 9.4.
 *
 * The list bodies (owned by 04-workout-management) are mocked to lightweight
 * markers — this suite asserts the hub's own behaviour: which tabs show, what
 * each opens, their counts, the Messages button, and what's saved.
 */

const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => {
  const React = jest.requireActual("react");
  return {
    router: { push: (...args: unknown[]) => mockPush(...args) },
    useRouter: () => ({ push: mockPush }),
    useLocalSearchParams: () => mockParams,
    // Run the focus callback on mount (and whenever it changes), mirroring a
    // screen gaining focus. Honour any returned cleanup like the real hook.
    useFocusEffect: (cb: () => undefined | (() => void)) =>
      React.useEffect(cb, [cb]),
  };
});

jest.mock("@/ui/containers/WorkoutsListContainer", () => {
  const { Text } = jest.requireActual("react-native");

  const React = jest.requireActual("react");
  return {
    WorkoutsListContainer: () =>
      React.createElement(Text, { testID: "workouts-body" }, "Workouts body"),
  };
});

jest.mock("@/ui/containers/ExerciseListContainer", () => {
  const { Text } = jest.requireActual("react-native");

  const React = jest.requireActual("react");
  return {
    ExerciseListContainer: () =>
      React.createElement(Text, { testID: "exercises-body" }, "Exercises body"),
  };
});

jest.mock("@/ui/containers/TrainOverviewContainer", () => {
  const { Text } = jest.requireActual("react-native");

  const React = jest.requireActual("react");
  return {
    TrainOverviewContainer: () =>
      React.createElement(Text, { testID: "overview-body" }, "Overview body"),
  };
});

jest.mock("@/ui/containers/GymsSegmentContainer", () => {
  const { Text } = jest.requireActual("react-native");

  const React = jest.requireActual("react");
  return {
    GymsSegmentContainer: () =>
      React.createElement(Text, { testID: "gyms-body" }, "Gyms body"),
  };
});

// Plan's body while coached; it has its own test.
jest.mock("@/ui/containers/CoachTabContainer", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    CoachTabContainer: (p: {
      planCoach: { selected: { name: string }; select: (id: string) => void };
    }) => (
      <Text
        testID="coach-body"
        onPress={() => p.planCoach.select("rel-marcus")}
      >
        {p.planCoach.selected.name}
      </Text>
    ),
  };
});

// The cached coach list, and their threads.
const mockCoaches: { list: MyCoach[] } = { list: [] };
jest.mock("@/ui/hooks/useMyCoaches", () => ({
  useMyCoaches: () => ({ data: {}, coaches: mockCoaches.list }),
}));
const mockSessions: { list: { id: string; coach: { id: string } }[] } = {
  list: [],
};
jest.mock("@/ui/hooks/useCoachCalendar", () => ({
  useMyCoachSessions: () => ({ data: { sessions: mockSessions.list } }),
}));
const mockThreads: { list: unknown[] } = { list: [] };
jest.mock("@/ui/hooks/useChat", () => ({
  useChatThreads: () => ({ threads: mockThreads.list }),
}));

// PER-130: the forms a coach has sent (counted on Train).
const mockForms: { requests: { id: string; coach: { id: string } }[] | null } =
  { requests: null };
const mockUseAthleteForms = jest.fn((_opts?: { enabled?: boolean }) => ({
  data: mockForms.requests ? {} : null,
  requests: mockForms.requests ?? [],
  locals: [],
}));
jest.mock("@/ui/hooks/useAthleteForms", () => ({
  useAthleteForms: (opts?: { enabled?: boolean }) => mockUseAthleteForms(opts),
}));

// Workouts a partner logged, waiting to be saved (PER-254).
const mockWaiting = { count: 0 };
jest.mock("@/ui/hooks/useOnePhoneWaiting", () => ({
  useOnePhoneWaitingCount: () => mockWaiting.count,
}));

// Athlete "has an active coach" signal — drives the Training-segment gate.
// Default: one active coach, resolved (so the Training-tab tests below hold);
// the gate tests flip `current`/`loading`.
const activeCoaches: {
  current: { relationshipId: string }[];
  loading: boolean;
} = {
  current: [{ relationshipId: "rel-1" }],
  loading: false,
};
jest.mock("@/ui/hooks/useClientRelationships", () => ({
  useClientRelationships: () => ({
    data: activeCoaches.current,
    isLoading: activeCoaches.loading,
    isRefreshing: false,
    error: null,
    refresh: jest.fn(),
    respond: jest.fn(),
    pendingIds: new Set<string>(),
  }),
}));

// PER-140: a live programme on the cached Home payload ("Me") also shows
// Training. Default: none.
const homeProgramme: { current: { programId: string } | null } = {
  current: null,
};
jest.mock("@/ui/hooks/useGetHome", () => ({
  useGetHome: () => ({
    data: { activeProgramme: homeProgramme.current },
  }),
}));

// eslint-disable-next-line import/first
import type { MyCoach } from "@/domain/models/myCoaching";
// eslint-disable-next-line import/first
import AsyncStorage from "@react-native-async-storage/async-storage";
// eslint-disable-next-line import/first
import { useTrainSegment, type TrainSegment } from "@/ui/hooks/useTrainSegment";
// eslint-disable-next-line import/first
import { TrainHubContainer } from "@/ui/containers/TrainHubContainer";

const mockSetItem = AsyncStorage.setItem as jest.Mock;

beforeEach(() => {
  mockPush.mockReset();
  mockSetItem.mockReset();
  mockSetItem.mockResolvedValue(undefined);
  // Default: the athlete has an active coach, resolved, so the Training segment
  // is available (the gate tests override this).
  activeCoaches.current = [{ relationshipId: "rel-1" }];
  activeCoaches.loading = false;
  homeProgramme.current = null;
  mockCoaches.list = [];
  mockThreads.list = [];
  mockForms.requests = null;
  mockWaiting.count = 0;
  mockSessions.list = [];
  mockParams = {};
  // Reset the segment store to its default each test.
  useTrainSegment.setState({
    segment: "Workouts",
    librarySegment: "Workouts",
    pendingCreate: false,
    pendingSegment: null,
    hydrated: true,
  });
});

const coach = (over: Partial<MyCoach> = {}): MyCoach => ({
  relationshipId: "rel-jordan",
  trainerId: "jordan",
  name: "Jordan Reyes",
  avatarUrl: null,
  since: null,
  features: {
    nutrition: true,
    checkIns: true,
    photos: true,
    habits: true,
    messages: true,
    resources: true,
  },
  due: { forms: 0 },
  newPlans: 0,
  resources: 0,
  ...over,
});
const JORDAN = coach();
const MARCUS = coach({
  relationshipId: "rel-marcus",
  trainerId: "marcus",
  name: "Marcus Lee",
});
const thread = (trainerId: string, unread: number) => ({
  channelId: `coach-${trainerId}`,
  otherParty: { id: trainerId },
  unread,
});

type View = ReturnType<typeof renderWithTheme>;
const isSelected = (v: View, testID: string) =>
  (v.getByTestId(testID).props.accessibilityState as { selected?: boolean })
    .selected;
const tabLabels = (v: View, listId: string) =>
  within(v.getByTestId(listId))
    .getAllByRole("tab")
    .map((t) => t.props.accessibilityLabel as string);
const open = (segment: TrainSegment) =>
  useTrainSegment.setState({ segment, hydrated: true });

describe("header tabs (PER-242, D1–D7)", () => {
  it("coached: Plan · Library · Together, opening on the coach's page", () => {
    mockCoaches.list = [JORDAN];
    open("Training");
    const v = renderWithTheme(<TrainHubContainer />);
    expect(tabLabels(v, "train-tabs")).toEqual(["Plan", "Library", "Together"]);
    expect(isSelected(v, "train-tab-plan")).toBe(true);
    expect(v.getByTestId("coach-body")).toBeTruthy();
    // Library's second level belongs to Library only.
    expect(v.queryByTestId("train-library-tabs")).toBeNull();
  });

  it("no coach and no programme: Library · Together, on Workouts, and that is saved", () => {
    activeCoaches.current = [];
    open("Training");
    const v = renderWithTheme(<TrainHubContainer />);
    expect(tabLabels(v, "train-tabs")).toEqual(["Library", "Together"]);
    expect(isSelected(v, "train-tab-library")).toBe(true);
    expect(v.getByTestId("workouts-body")).toBeTruthy();
    expect(mockSetItem).toHaveBeenCalledWith(
      "persistence.train.segment",
      "Workouts",
    );
  });

  it("PER-140: a programme they set themselves shows Plan with no coach, and no Messages", () => {
    activeCoaches.current = [];
    homeProgramme.current = { programId: "p-me" };
    const v = renderWithTheme(<TrainHubContainer />);
    fireEvent.press(v.getByTestId("train-tab-plan"));
    expect(v.getByTestId("overview-body")).toBeTruthy();
    expect(v.queryByTestId("train-messages")).toBeNull();
  });

  it("offline, the cached coach list is enough for Plan", () => {
    activeCoaches.current = [];
    mockCoaches.list = [JORDAN];
    open("Training");
    const v = renderWithTheme(<TrainHubContainer />);
    expect(v.getByTestId("coach-body")).toBeTruthy();
    expect(mockSetItem).not.toHaveBeenCalled();
  });

  // Regression: while the (network-only) relationship read is loading, a
  // coached athlete looks the same as one with no coach. Moving them off Plan
  // then would also save the guess.
  it("stays on Plan, saving nothing, while the coach signal is loading", () => {
    activeCoaches.current = [];
    activeCoaches.loading = true;
    open("Training");
    const v = renderWithTheme(<TrainHubContainer />);
    expect(isSelected(v, "train-tab-plan")).toBe(true);
    expect(v.getByTestId("overview-body")).toBeTruthy();
    expect(mockSetItem).not.toHaveBeenCalled();
  });

  it("while it loads, an athlete on Library sees no Plan tab yet", () => {
    activeCoaches.current = [];
    activeCoaches.loading = true;
    const v = renderWithTheme(<TrainHubContainer />);
    expect(v.queryByTestId("train-tab-plan")).toBeNull();
  });
});

describe("Library's second level (D3–D5)", () => {
  it("Workouts · Exercises · Gyms, for every athlete, each with its page", () => {
    // Gyms is shown to EVERY athlete, entitled or not (AC-7.2b): its own page
    // decides between the pitch and the list.
    activeCoaches.current = [];
    const v = renderWithTheme(<TrainHubContainer />);
    expect(tabLabels(v, "train-library-tabs")).toEqual([
      "Workouts",
      "Exercises",
      "Gyms",
    ]);
    for (const [segment, body] of [
      ["Exercises", "exercises-body"],
      ["Gyms", "gyms-body"],
      ["Workouts", "workouts-body"],
    ] as const) {
      fireEvent.press(v.getByTestId(`train-library-${segment}`));
      expect(isSelected(v, `train-library-${segment}`)).toBe(true);
      expect(v.getByTestId(body)).toBeTruthy();
      expect(mockSetItem).toHaveBeenLastCalledWith(
        "persistence.train.segment",
        segment,
      );
    }
  });

  it("the Library tab goes back to the page last open in it", () => {
    const v = renderWithTheme(<TrainHubContainer />);
    fireEvent.press(v.getByTestId("train-library-Gyms"));
    fireEvent.press(v.getByTestId("train-tab-together"));
    expect(v.getByTestId("together-body")).toBeTruthy();
    fireEvent.press(v.getByTestId("train-tab-library"));
    expect(v.getByTestId("gyms-body")).toBeTruthy();
    // Tapping the open tab again changes nothing.
    fireEvent.press(v.getByTestId("train-tab-library"));
    expect(v.getByTestId("gyms-body")).toBeTruthy();
  });
});

describe("one-shot segment from another tab", () => {
  // Home "View all": the hub was last on Exercises (the freeze-on-blur
  // frame); a pending "Workouts" must win on focus, once.
  it("is applied on focus and used up", () => {
    useTrainSegment.setState({
      segment: "Exercises",
      pendingSegment: "Workouts",
    });
    const v = renderWithTheme(<TrainHubContainer />);
    expect(v.getByTestId("workouts-body")).toBeTruthy();
    expect(useTrainSegment.getState().pendingSegment).toBeNull();
  });

  it("leaves the chosen page alone when there is none", () => {
    open("Exercises");
    const v = renderWithTheme(<TrainHubContainer />);
    expect(v.getByTestId("exercises-body")).toBeTruthy();
  });
});

describe("Messages and counts (D1)", () => {
  beforeEach(() => {
    mockCoaches.list = [JORDAN];
    mockThreads.list = [thread("jordan", 2)];
    open("Training");
  });

  it("Plan's header opens the coach's thread, with the unread count", () => {
    const v = renderWithTheme(<TrainHubContainer />);
    fireEvent.press(v.getByLabelText("Messages from Jordan, 2 unread"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/chat/coach-jordan");
    expect(v.getByLabelText("Plan, 2 unread")).toBeTruthy();
  });

  it("the count stays on Plan from Library and Together; the button doesn't", () => {
    const v = renderWithTheme(<TrainHubContainer />);
    for (const tab of ["library", "together"]) {
      fireEvent.press(v.getByTestId(`train-tab-${tab}`));
      expect(v.getByLabelText("Plan, 2 unread")).toBeTruthy();
      expect(v.queryByTestId("train-messages")).toBeNull();
    }
  });

  it("nothing unread: no counts", () => {
    mockThreads.list = [thread("jordan", 0)];
    const v = renderWithTheme(<TrainHubContainer />);
    expect(v.getByLabelText("Messages from Jordan")).toBeTruthy();
    expect(v.getByLabelText("Plan")).toBeTruthy();
    expect(v.queryByTestId("train-tab-plan-badge")).toBeNull();
  });

  it.each([
    ["there's no thread yet", [JORDAN], []],
    [
      "the coach turned Messages off",
      [coach({ features: { ...JORDAN.features!, messages: false } })],
      [thread("jordan", 2)],
    ],
  ])("no button or count when %s", (_name, coaches, threads) => {
    mockCoaches.list = coaches;
    mockThreads.list = threads;
    const v = renderWithTheme(<TrainHubContainer />);
    expect(v.getByTestId("coach-body")).toBeTruthy();
    expect(v.queryByTestId("train-messages")).toBeNull();
    expect(v.queryByTestId("train-tab-plan-badge")).toBeNull();
  });

  it("two coaches: Plan counts both, the button follows the coach shown, and the choice survives leaving Plan", () => {
    mockCoaches.list = [JORDAN, MARCUS];
    mockThreads.list = [thread("jordan", 2), thread("marcus", 1)];
    const v = renderWithTheme(<TrainHubContainer />);
    expect(v.getByLabelText("Plan, 3 unread")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-body"));
    expect(v.getByLabelText("Messages from Marcus, 1 unread")).toBeTruthy();
    fireEvent.press(v.getByTestId("train-tab-library"));
    fireEvent.press(v.getByTestId("train-tab-plan"));
    expect(v.getByText("Marcus Lee")).toBeTruthy();
  });

  it("a session link shows the coach it's with", () => {
    mockCoaches.list = [JORDAN, MARCUS];
    mockSessions.list = [{ id: "s-1", coach: { id: "marcus" } }];
    mockParams = { sessionId: "s-1" };
    const v = renderWithTheme(<TrainHubContainer />);
    expect(v.getByText("Marcus Lee")).toBeTruthy();
  });
});

it("workouts waiting are counted on Together, from any page, apart from Plan's", () => {
  mockCoaches.list = [JORDAN];
  mockThreads.list = [thread("jordan", 2)];
  mockWaiting.count = 3;
  open("Workouts");
  const v = renderWithTheme(<TrainHubContainer />);
  expect(v.getByLabelText("Together, 3 waiting")).toBeTruthy();
  expect(v.getByLabelText("Plan, 2 unread")).toBeTruthy();
});

it("forms to fill in are counted on Plan, with the unread messages", () => {
  mockCoaches.list = [JORDAN];
  mockThreads.list = [thread("jordan", 2)];
  mockForms.requests = [{ id: "a", coach: { id: "jordan" } }];
  open("Workouts");
  const v = renderWithTheme(<TrainHubContainer />);
  expect(v.getByLabelText("Plan, 2 unread, 1 form to fill in")).toBeTruthy();
  expect(
    within(v.getByTestId("train-tab-plan-badge")).getByText("3"),
  ).toBeTruthy();
  // The tab bar fetches the list; the hub only reads it.
  expect(mockUseAthleteForms).toHaveBeenLastCalledWith({ enabled: false });
});

it("nothing waiting: Together has no count", () => {
  const v = renderWithTheme(<TrainHubContainer />);
  expect(v.getByLabelText("Together")).toBeTruthy();
  expect(v.queryByTestId("train-tab-together-badge")).toBeNull();
});

it.each(["locked", "unavailable"] as const)(
  "Together %s: My code and Together settings stay within reach",
  (state) => {
    mockTogetherGate.state = state;
    open("Together");
    const v = renderWithTheme(<TrainHubContainer />);
    fireEvent.press(v.getByLabelText("My code"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/together/partners",
      params: { code: "1" },
    });
    fireEvent.press(v.getByLabelText("Together settings"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/together/settings");
    fireEvent.press(v.getByTestId("train-tab-library"));
    expect(v.queryByLabelText("My code")).toBeNull();
  },
);

it.each(["allowed", "pending"] as const)(
  "Together %s: the page's own rows, no buttons above them",
  (state) => {
    mockTogetherGate.state = state;
    open("Together");
    const v = renderWithTheme(<TrainHubContainer />);
    expect(v.getByTestId("together-body")).toBeTruthy();
    expect(v.queryByLabelText("My code")).toBeNull();
    expect(v.queryByLabelText("Together settings")).toBeNull();
  },
);
