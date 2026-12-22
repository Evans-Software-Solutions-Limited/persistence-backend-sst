import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { useToday } from "../useToday";

describe("useToday", () => {
  let setAppState: (state: AppStateStatus) => void = () => {};
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 11, 22, 23, 59, 0) });
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, cb) => {
      setAppState = cb as (state: AppStateStatus) => void;
      return { remove: jest.fn() } as never;
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("moves on at the phone's own midnight, night after night", () => {
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe("2026-12-22");
    act(() => jest.advanceTimersByTime(59_000));
    expect(result.current).toBe("2026-12-22");
    act(() => jest.advanceTimersByTime(1_000));
    expect(result.current).toBe("2026-12-23");
    act(() => jest.advanceTimersByTime(24 * 60 * 60 * 1000));
    expect(result.current).toBe("2026-12-24");
  });

  it("catches up on return to the app, where timers had stopped", () => {
    const { result } = renderHook(() => useToday());
    act(() => setAppState("background"));
    jest.setSystemTime(new Date(2026, 11, 25, 8, 0, 0));
    expect(result.current).toBe("2026-12-22");
    act(() => setAppState("active"));
    expect(result.current).toBe("2026-12-25");
  });
});
