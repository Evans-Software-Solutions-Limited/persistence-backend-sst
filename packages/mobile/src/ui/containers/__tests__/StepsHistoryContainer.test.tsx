import { act, fireEvent, waitFor, within } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { mergeHabitConfigs } from "@/domain/models/habit-config";
import { fail, ok } from "@/shared/errors";
import { StepsHistoryContainer } from "../StepsHistoryContainer";

const mockBack = jest.fn();
const mockPush = jest.fn();
const mockFocus: { cb: (() => void) | null } = { cb: null };
jest.mock("expo-router", () => ({
  router: {
    back: (...a: unknown[]) => mockBack(...a),
    push: (...a: unknown[]) => mockPush(...a),
  },
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual("react") as typeof import("react");
    mockFocus.cb = cb;
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => cb(), [cb]);
  },
}));

const startOfToday = (offset = 0) => {
  const d = new Date();
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() - offset,
  ).toISOString();
};

const granted = {
  steps: "granted",
  calories: "granted",
  bodyWeight: "granted",
  heartRate: "granted",
  sleep: "granted",
} as const;
const mockHealth = {
  isAvailable: jest.fn(async () => true),
  getPermissionStatus: jest.fn(
    async (): Promise<Record<string, string>> => granted,
  ),
  getStepsLastNDays: jest.fn(
    (_n: number): Promise<unknown> =>
      Promise.resolve(
        ok([
          { date: startOfToday(1), steps: 4000 },
          { date: startOfToday(0), steps: 8000 },
        ]),
      ),
  ),
};
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({ health: mockHealth }),
}));

const mockConfigs = { value: mergeHabitConfigs([]) };
jest.mock("@/ui/hooks/useGetHabitConfig", () => ({
  useGetHabitConfig: () => ({ configs: mockConfigs.value }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockFocus.cb = null;
  mockConfigs.value = mergeHabitConfigs([]);
  mockHealth.getPermissionStatus.mockImplementation(async () => granted);
});

const render = () => renderWithTheme(<StepsHistoryContainer />);

describe("StepsHistoryContainer", () => {
  it("reads 7 days first and shows today and the average", async () => {
    const s = render();
    expect(s.getByTestId("steps-history-loader")).toBeTruthy();
    await waitFor(() =>
      expect(s.getByTestId("steps-history-list")).toBeTruthy(),
    );
    expect(mockHealth.getStepsLastNDays).toHaveBeenCalledTimes(1);
    expect(mockHealth.getStepsLastNDays).toHaveBeenCalledWith(7);
    expect(
      within(s.getByTestId("steps-today")).getByText("8,000"),
    ).toBeTruthy();
    expect(
      within(s.getByTestId("steps-average")).getByText("6,000"),
    ).toBeTruthy();
    expect(
      within(s.getByTestId("steps-history-list")).getAllByTestId(/row-/),
    ).toHaveLength(7);
    expect(s.queryByTestId("steps-history-goal")).toBeNull();
  });

  it.each([
    ["30 days", 30],
    ["90 days", 90],
  ] as const)("reads %s on demand", async (label, n) => {
    const s = render();
    await waitFor(() =>
      expect(s.getByTestId("steps-history-list")).toBeTruthy(),
    );
    fireEvent.press(s.getByText(label));
    await waitFor(() =>
      expect(mockHealth.getStepsLastNDays).toHaveBeenLastCalledWith(n),
    );
    await waitFor(() =>
      expect(
        within(s.getByTestId("steps-history-list")).getAllByTestId(/row-/),
      ).toHaveLength(n),
    );
    expect(s.getByText(`DAILY AVG · ${n} DAYS`)).toBeTruthy();
  });

  it("draws the steps habit target as the goal", async () => {
    mockConfigs.value = mergeHabitConfigs([]).map((c) =>
      c.category === "steps"
        ? { ...c, enabled: true, targetValue: 10000, period: "daily" as const }
        : c,
    );
    const s = render();
    await waitFor(() => expect(s.getByText("Goal 10,000 a day")).toBeTruthy());
  });

  it("sends a missing permission to Health settings and re-reads on return", async () => {
    mockHealth.getPermissionStatus.mockImplementation(async () => ({
      ...granted,
      steps: "denied",
    }));
    const s = render();
    await waitFor(() =>
      expect(s.getByTestId("steps-history-permission")).toBeTruthy(),
    );
    expect(mockHealth.getStepsLastNDays).not.toHaveBeenCalled();
    fireEvent.press(s.getByTestId("steps-history-connect"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/profile/health");

    // Granted in settings, then back on this screen.
    mockHealth.getPermissionStatus.mockImplementation(async () => granted);
    act(() => mockFocus.cb!());
    await waitFor(() =>
      expect(s.getByTestId("steps-history-list")).toBeTruthy(),
    );
  });

  it("shows the empty state when Health has no steps", async () => {
    mockHealth.getStepsLastNDays.mockImplementationOnce(async () => ok([]));
    const s = render();
    await waitFor(() =>
      expect(s.getByTestId("steps-history-empty")).toBeTruthy(),
    );
  });

  it("retries after an error, and goes back", async () => {
    mockHealth.getStepsLastNDays.mockImplementationOnce(async () =>
      fail({ kind: "health", code: "read_failed", message: "boom" }),
    );
    const s = render();
    await waitFor(() =>
      expect(s.getByTestId("steps-history-error")).toBeTruthy(),
    );
    fireEvent.press(s.getByText(/try again|retry/i));
    await waitFor(() =>
      expect(s.getByTestId("steps-history-list")).toBeTruthy(),
    );
    fireEvent.press(s.getByLabelText("Back"));
    expect(mockBack).toHaveBeenCalled();
  });
});
