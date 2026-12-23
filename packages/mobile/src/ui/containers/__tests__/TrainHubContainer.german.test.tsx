import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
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
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
// eslint-disable-next-line import/first
import { TrainHubContainer } from "@/ui/containers/TrainHubContainer";

beforeEach(() => {
  useTrainSegment.setState({
    segment: "Workouts",
    librarySegment: "Workouts",
    pendingCreate: false,
    pendingSegment: null,
    hydrated: true,
  });
});
afterEach(() => act(() => setCurrentLanguage("en")));

describe("TrainHubContainer in German", () => {
  it("relabels an open hub, and saves the same English segment", () => {
    const screen = renderWithTheme(<TrainHubContainer />);
    expect(screen.getByText("Together")).toBeTruthy();
    expect(screen.getByText("Exercises")).toBeTruthy();

    act(() => setCurrentLanguage("de"));

    expect(screen.getByText("Bibliothek")).toBeTruthy();
    expect(screen.queryByText("Exercises")).toBeNull();

    fireEvent.press(screen.getByText("Übungen"));
    expect(useTrainSegment.getState().segment).toBe("Exercises");
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(
      "persistence.train.segment",
      "Exercises",
    );

    fireEvent.press(screen.getByText("Gemeinsam"));
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(
      "persistence.train.segment",
      "Together",
    );
  });
});
