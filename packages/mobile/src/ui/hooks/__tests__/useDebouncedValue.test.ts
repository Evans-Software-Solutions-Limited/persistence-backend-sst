import { act, renderHook } from "@testing-library/react-native";
import { useDebouncedValue } from "../useDebouncedValue";

describe("useDebouncedValue", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("returns the initial value synchronously", () => {
    const { result } = renderHook(() => useDebouncedValue("hello", 300));
    expect(result.current).toBe("hello");
  });

  it("delays updates until the debounce window elapses", () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 300),
      { initialProps: { value: "a" } },
    );

    rerender({ value: "b" });
    expect(result.current).toBe("a");

    act(() => {
      jest.advanceTimersByTime(299);
    });
    expect(result.current).toBe("a");

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current).toBe("b");
  });

  it("cancels pending updates when the value changes again", () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 300),
      { initialProps: { value: "a" } },
    );

    rerender({ value: "b" });
    act(() => {
      jest.advanceTimersByTime(200);
    });
    rerender({ value: "c" });
    act(() => {
      jest.advanceTimersByTime(200);
    });
    // Total elapsed since "b" was 400ms, but the clock was reset by "c",
    // so the debounced value must still be "a".
    expect(result.current).toBe("a");

    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(result.current).toBe("c");
  });

  it("gives only the last value after quick typing", () => {
    const seen: string[] = [];
    const { rerender } = renderHook(
      ({ value }) => seen.push(useDebouncedValue(value, 300)),
      { initialProps: { value: "" } },
    );

    for (const value of ["b", "be", "ben"]) {
      rerender({ value });
      act(() => jest.advanceTimersByTime(100));
    }
    act(() => jest.advanceTimersByTime(1000));

    expect([...new Set(seen)]).toEqual(["", "ben"]);
  });

  it("stays on the original value when a change is undone within the delay", () => {
    const seen: string[] = [];
    const { rerender } = renderHook(
      ({ value }) => seen.push(useDebouncedValue(value, 300)),
      { initialProps: { value: "a" } },
    );

    rerender({ value: "ab" });
    act(() => jest.advanceTimersByTime(200));
    rerender({ value: "a" });
    // The change is dropped at once; nothing is left to arrive late.
    expect(jest.getTimerCount()).toBe(0);
    act(() => jest.advanceTimersByTime(1000));

    expect([...new Set(seen)]).toEqual(["a"]);
  });

  it("still delivers a change made after an undone one", () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 300),
      { initialProps: { value: "a" } },
    );

    rerender({ value: "ab" });
    rerender({ value: "a" });
    rerender({ value: "ab" });
    act(() => jest.advanceTimersByTime(299));
    expect(result.current).toBe("a");
    act(() => jest.advanceTimersByTime(1));
    expect(result.current).toBe("ab");
  });

  it("starts no timer while there is nothing to change", () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 300),
      { initialProps: { value: "a" } },
    );
    expect(jest.getTimerCount()).toBe(0);

    rerender({ value: "b" });
    expect(jest.getTimerCount()).toBe(1);
    act(() => jest.advanceTimersByTime(300));
    expect(result.current).toBe("b");
    expect(jest.getTimerCount()).toBe(0);
  });
});
