import { act, renderHook } from "@testing-library/react-native";
import { useMinuteTick } from "../useMinuteTick";

describe("useMinuteTick", () => {
  beforeEach(() =>
    jest.useFakeTimers({ now: new Date("2026-10-28T10:00:40.000Z") }),
  );
  afterEach(() => jest.useRealTimers());

  it("renders as each minute starts, and stops when it unmounts", () => {
    let renders = 0;
    const h = renderHook(() => {
      renders += 1;
      useMinuteTick();
    });
    const first = renders;
    act(() => jest.advanceTimersByTime(19_000));
    expect(renders).toBe(first);
    act(() => jest.advanceTimersByTime(1_000));
    expect(renders).toBe(first + 1);
    act(() => jest.advanceTimersByTime(60_000));
    expect(renders).toBe(first + 2);
    h.unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});
