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

  /** The first timer (set for 60 s) goes off with the clock reading `now`. */
  const fireAt = (now: Date) =>
    act(() => {
      jest.setSystemTime(now.getTime() - 60_000);
      jest.advanceTimersByTime(60_000);
    });

  it("a timer that fires a moment early waits out what's left, without spinning", () => {
    const { result } = renderHook(() => useToday());
    const setTimer = jest.spyOn(globalThis, "setTimeout");
    fireAt(new Date(2026, 11, 22, 23, 59, 59, 995));
    expect(result.current).toBe("2026-12-22");
    expect(setTimer).toHaveBeenCalledTimes(1);
    expect(setTimer.mock.calls[0]![1]).toBeGreaterThanOrEqual(50);
    act(() => jest.advanceTimersByTime(60));
    expect(result.current).toBe("2026-12-23");
  });

  it("the clock stepping back: it still moves on at the new midnight", () => {
    const { result } = renderHook(() => useToday());
    fireAt(new Date(2026, 11, 22, 22, 0, 0));
    expect(result.current).toBe("2026-12-22");
    act(() => jest.advanceTimersByTime(2 * 60 * 60 * 1000));
    expect(result.current).toBe("2026-12-23");
  });

  it("leaves no timer behind, before or after it has fired", () => {
    const first = renderHook(() => useToday());
    first.unmount();
    expect(jest.getTimerCount()).toBe(0);
    const second = renderHook(() => useToday());
    fireAt(new Date(2026, 11, 22, 23, 59, 59, 995));
    second.unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});
