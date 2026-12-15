import { act, waitFor } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { BodyHistoryContainer } from "../BodyHistoryContainer";

const mockBack = jest.fn();
const mockUseGetBodyMeasurementHistory = jest.fn((_windowDays: number) => ({
  data: [],
  isLoading: false,
  error: null,
  refresh: jest.fn(async () => undefined),
}));
const mockUseProfilePage = jest.fn(() => ({
  payload: { profile: { weightUnit: "kg" } },
}));
const mockPresenter = jest.fn((_props: unknown) => null);
const mockTrackAnalyticsEvent = jest.fn(async () => ({ ok: true }));

jest.mock("expo-router", () => ({
  router: { back: (...args: unknown[]) => mockBack(...args) },
}));
jest.mock("@/ui/hooks/useGetBodyMeasurements", () => ({
  useGetBodyMeasurementHistory: (windowDays: number) =>
    mockUseGetBodyMeasurementHistory(windowDays),
}));
jest.mock("@/ui/hooks/useProfilePage", () => ({
  useProfilePage: () => mockUseProfilePage(),
}));
jest.mock("@/ui/presenters/BodyHistoryPresenter", () => ({
  BodyHistoryPresenter: (props: unknown) => mockPresenter(props),
}));
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({
    api: { trackAnalyticsEvent: mockTrackAnalyticsEvent },
  }),
}));

type Props =
  import("@/ui/presenters/BodyHistoryPresenter").BodyHistoryPresenterProps;
const lastProps = () => mockPresenter.mock.calls.at(-1)![0] as Props;
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

describe("BodyHistoryContainer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const { useHomeSheets } = jest.requireActual("@/state/home-sheets") as {
      useHomeSheets: typeof import("@/state/home-sheets").useHomeSheets;
    };
    useHomeSheets.setState({ measurementsRev: 0 });
  });

  it("requests the endpoint's explicit past-year history window", () => {
    renderWithTheme(<BodyHistoryContainer />);
    expect(mockUseGetBodyMeasurementHistory).toHaveBeenCalledWith(366);
    expect(mockPresenter).toHaveBeenCalledWith(
      expect.objectContaining({ range: "3m", hasEntries: false }),
    );
  });

  it("builds the selected range's view and keeps the y axis when it changes", () => {
    mockUseGetBodyMeasurementHistory.mockImplementation(() => ({
      data: [
        { id: "a", date: daysAgo(200), weightKg: 84, bodyFat: null },
        { id: "b", date: daysAgo(40), weightKg: 80, bodyFat: null },
        { id: "c", date: daysAgo(2), weightKg: 79, bodyFat: null },
      ] as never,
      isLoading: false,
      error: null,
      refresh: jest.fn(async () => undefined),
    }));
    mockUseProfilePage.mockImplementation(() => ({
      payload: { profile: { weightUnit: "kg" } },
    }));
    renderWithTheme(<BodyHistoryContainer />);
    const first = lastProps();
    expect(first.range).toBe("3m");
    expect(first.hasEntries).toBe(true);
    expect(first.view.summary.unit).toBe("kg");
    expect(first.view.summary.change?.text).toBe("−5.0 kg in 3 months");
    expect(first.view.sections.flatMap((x) => x.rows)).toHaveLength(2);

    act(() => first.onRangeChange("1m"));
    const next = lastProps();
    expect(next.range).toBe("1m");
    expect(next.view.sections.flatMap((x) => x.rows)).toHaveLength(1);
    expect(next.view.summary.change?.text).toBe("−1.0 kg in a month");
    expect(next.view.chart?.domain).toEqual(first.view.chart?.domain);
  });

  it("tracks the metric and refreshes after a successful history log", async () => {
    const refresh = jest.fn(async () => undefined);
    mockUseGetBodyMeasurementHistory.mockImplementation(() => ({
      data: [],
      isLoading: false,
      error: null,
      refresh,
    }));
    renderWithTheme(<BodyHistoryContainer metric="bodyFat" />);
    expect(mockTrackAnalyticsEvent).toHaveBeenCalledWith({
      name: "body_fat_history_opened",
    });

    const { useHomeSheets } = jest.requireActual("@/state/home-sheets") as {
      useHomeSheets: typeof import("@/state/home-sheets").useHomeSheets;
    };
    act(() => useHomeSheets.getState().measurementLogged());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});
