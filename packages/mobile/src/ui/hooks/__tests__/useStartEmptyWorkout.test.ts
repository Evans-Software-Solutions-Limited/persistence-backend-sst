import { act, renderHook } from "@testing-library/react-native";
import { useStartEmptyWorkout } from "../useStartEmptyWorkout";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  __esModule: true,
  router: { push: (...args: unknown[]) => mockPush(...args) },
}));

const mockGate = { isOverLimit: false, onLocked: jest.fn() };
jest.mock("@/ui/hooks/useWorkoutTotalCapGate", () => ({
  useWorkoutTotalCapGate: () => mockGate,
}));

describe("useStartEmptyWorkout (PER-69)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGate.isOverLimit = false;
  });

  it("opens the active workout screen with no workout or back-dating", () => {
    const { result } = renderHook(() => useStartEmptyWorkout());
    act(() => result.current());
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith("/(app)/session");
    expect(mockGate.onLocked).not.toHaveBeenCalled();
  });

  it("sends an over-limit free account to the lock screen, as every other start does", () => {
    mockGate.isOverLimit = true;
    const { result } = renderHook(() => useStartEmptyWorkout());
    act(() => result.current());
    expect(mockGate.onLocked).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });
});
