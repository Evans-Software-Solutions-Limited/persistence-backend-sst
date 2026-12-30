import { act, fireEvent, render } from "@testing-library/react-native";
import { CoachTodayTabsContainer } from "@/ui/containers/CoachTodayTabsContainer";

/**
 * PER-195 (canvas C4b): Today has Queue | Calendar tabs. The two tab bodies
 * have their own tests (CoachTodayContainer, CoachCalendarContainer); here
 * they are stand-ins that show which one is open and press their tab.
 */

let mockParams: { view?: string; day?: string } = {};
const mockSetParams = jest.fn((next: { view?: string }) => {
  mockParams = { ...mockParams, ...next };
});
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  router: { setParams: (next: { view?: string }) => mockSetParams(next) },
}));

jest.mock("@/ui/containers/CoachTodayContainer", () => ({
  CoachTodayContainer: (p: { onShowCalendar(id?: string): void }) => {
    const { Pressable, Text } = jest.requireActual("react-native");
    return (
      <>
        <Pressable testID="queue-body" onPress={() => p.onShowCalendar()}>
          <Text>Queue body</Text>
        </Pressable>
        <Pressable testID="queue-open" onPress={() => p.onShowCalendar("s1")}>
          <Text>Open</Text>
        </Pressable>
      </>
    );
  },
}));
jest.mock("@/ui/containers/CoachCalendarContainer", () => ({
  CoachCalendarContainer: (p: {
    onShowQueue(): void;
    openSessionId?: string | null;
    openDay?: { key: string } | null;
    now?: () => Date;
  }) => {
    const { Pressable, Text } = jest.requireActual("react-native");
    return (
      <Pressable testID="calendar-body" onPress={p.onShowQueue}>
        <Text>{p.now ? "Calendar body (clock)" : "Calendar body"}</Text>
        <Text>{`Session: ${p.openSessionId ?? "none"}`}</Text>
        <Text>{`Day: ${p.openDay?.key ?? "none"}`}</Text>
      </Pressable>
    );
  },
}));

beforeEach(() => {
  mockParams = {};
  mockSetParams.mockClear();
});

describe("CoachTodayTabsContainer", () => {
  it("opens Calendar on the day a link names, then forgets the link (PER-266)", () => {
    const v = render(<CoachTodayTabsContainer />);
    mockParams = { view: "calendar", day: "2027-01-04" };
    act(() => v.rerender(<CoachTodayTabsContainer />));
    expect(v.getByText("Day: 2027-01-04")).toBeTruthy();
    expect(mockSetParams).toHaveBeenLastCalledWith({ view: "", day: "" });
    act(() => v.rerender(<CoachTodayTabsContainer />));
    expect(v.getByTestId("calendar-body")).toBeTruthy();
    // Queue and back by hand starts on the calendar's own day.
    fireEvent.press(v.getByTestId("calendar-body"));
    fireEvent.press(v.getByTestId("queue-body"));
    expect(v.getByText("Day: none")).toBeTruthy();
  });

  it("opens on Queue and switches between the tabs", () => {
    const v = render(<CoachTodayTabsContainer />);
    expect(v.getByTestId("queue-body")).toBeTruthy();
    fireEvent.press(v.getByTestId("queue-body"));
    expect(v.getByText("Calendar body")).toBeTruthy();
    fireEvent.press(v.getByTestId("calendar-body"));
    expect(v.getByTestId("queue-body")).toBeTruthy();
  });

  it("opens on Calendar from the old /coach-calendar link, and later links switch it", () => {
    mockParams = { view: "calendar" };
    const now = () => new Date(2026, 9, 28);
    const v = render(<CoachTodayTabsContainer now={now} />);
    expect(v.getByText("Calendar body (clock)")).toBeTruthy();
    mockParams = { view: "queue" };
    v.rerender(<CoachTodayTabsContainer now={now} />);
    expect(v.getByTestId("queue-body")).toBeTruthy();
    mockParams = { view: "calendar" };
    act(() => v.rerender(<CoachTodayTabsContainer now={now} />));
    expect(v.getByTestId("calendar-body")).toBeTruthy();
  });

  it("opens Calendar from a second link after the coach taps Queue", () => {
    mockParams = { view: "calendar" };
    const v = render(<CoachTodayTabsContainer />);
    expect(v.getByTestId("calendar-body")).toBeTruthy();
    // The coach taps Queue: the link's view is cleared.
    fireEvent.press(v.getByTestId("calendar-body"));
    expect(mockSetParams).toHaveBeenLastCalledWith({ view: "" });
    v.rerender(<CoachTodayTabsContainer />);
    expect(v.getByTestId("queue-body")).toBeTruthy();
    // Another /coach-calendar link asks for Calendar again.
    mockParams = { view: "calendar" };
    act(() => v.rerender(<CoachTodayTabsContainer />));
    expect(v.getByTestId("calendar-body")).toBeTruthy();
  });

  it("leaves the route alone when no link asked for a tab", () => {
    const v = render(<CoachTodayTabsContainer />);
    fireEvent.press(v.getByTestId("queue-body"));
    expect(v.getByTestId("calendar-body")).toBeTruthy();
    expect(mockSetParams).not.toHaveBeenCalled();
  });

  it("opens a session from the queue once; the tab alone opens none", () => {
    const v = render(<CoachTodayTabsContainer />);
    fireEvent.press(v.getByTestId("queue-open"));
    expect(v.getByText("Session: s1")).toBeTruthy();
    fireEvent.press(v.getByTestId("calendar-body"));
    fireEvent.press(v.getByTestId("queue-body"));
    expect(v.getByText("Session: none")).toBeTruthy();
  });

  it("ignores a view it doesn't know", () => {
    mockParams = { view: "month" };
    const v = render(<CoachTodayTabsContainer />);
    expect(v.getByTestId("queue-body")).toBeTruthy();
  });
});
