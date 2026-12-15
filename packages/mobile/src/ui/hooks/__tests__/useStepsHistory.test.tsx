import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { HealthPermissionStatus } from "@/domain/ports/health.port";
import { fail, ok } from "@/shared/errors";
import { useStepsHistory } from "../useStepsHistory";

const perms = (
  steps: HealthPermissionStatus["steps"],
): HealthPermissionStatus => ({
  steps,
  calories: "granted",
  bodyWeight: "granted",
  heartRate: "granted",
  sleep: "granted",
});

const mockHealth = {
  isAvailable: jest.fn(async () => true),
  getPermissionStatus: jest.fn(async () => perms("granted")),
  getStepsLastNDays: jest.fn(
    (_n: number): Promise<unknown> =>
      Promise.resolve(ok([{ date: "2026-12-15T00:00:00.000Z", steps: 5000 }])),
  ),
};

jest.mock("../useAdapters", () => ({
  useAdapters: () => ({ health: mockHealth }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockHealth.isAvailable.mockImplementation(async () => true);
  mockHealth.getPermissionStatus.mockImplementation(async () =>
    perms("granted"),
  );
  mockHealth.getStepsLastNDays.mockImplementation(async () =>
    ok([{ date: "2026-12-15T00:00:00.000Z", steps: 5000 }]),
  );
});

describe("useStepsHistory", () => {
  it("starts loading, then reads the asked range", async () => {
    const { result } = renderHook(() => useStepsHistory(30));
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(mockHealth.getStepsLastNDays).toHaveBeenCalledWith(30);
    expect(result.current.buckets).toEqual([
      { date: "2026-12-15T00:00:00.000Z", steps: 5000 },
    ]);
  });

  it("reads again when the range changes", async () => {
    const { result, rerender } = renderHook(
      ({ n }: { n: number }) => useStepsHistory(n),
      { initialProps: { n: 7 } },
    );
    await waitFor(() => expect(result.current.status).toBe("ready"));
    rerender({ n: 90 });
    await waitFor(() =>
      expect(mockHealth.getStepsLastNDays).toHaveBeenLastCalledWith(90),
    );
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("keeps only the latest answer when ranges change quickly", async () => {
    let release7: () => void = () => {};
    mockHealth.getStepsLastNDays.mockImplementation((n: number) =>
      n === 7
        ? new Promise((resolve) => {
            release7 = () =>
              resolve(ok([{ date: "2026-12-15T00:00:00.000Z", steps: 7 }]));
          })
        : Promise.resolve(
            ok([{ date: "2026-12-15T00:00:00.000Z", steps: 90 }]),
          ),
    );
    const { result, rerender } = renderHook(
      ({ n }: { n: number }) => useStepsHistory(n),
      { initialProps: { n: 7 } },
    );
    await waitFor(() =>
      expect(mockHealth.getStepsLastNDays).toHaveBeenCalledWith(7),
    );
    rerender({ n: 90 });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    await act(async () => release7());
    expect(result.current.buckets[0]!.steps).toBe(90);
  });

  it("reports Health unavailable without reading", async () => {
    mockHealth.isAvailable.mockImplementation(async () => false);
    const { result } = renderHook(() => useStepsHistory(7));
    await waitFor(() => expect(result.current.status).toBe("unavailable"));
    expect(mockHealth.getStepsLastNDays).not.toHaveBeenCalled();
  });

  it("reports a steps permission never asked for without reading", async () => {
    mockHealth.getPermissionStatus.mockImplementation(async () =>
      perms("not_determined"),
    );
    const { result } = renderHook(() => useStepsHistory(7));
    await waitFor(() => expect(result.current.status).toBe("permission"));
    expect(mockHealth.getStepsLastNDays).not.toHaveBeenCalled();
  });

  it("still reads when iOS reports steps 'denied' (that is write permission only)", async () => {
    mockHealth.getPermissionStatus.mockImplementation(async () =>
      perms("denied"),
    );
    const { result } = renderHook(() => useStepsHistory(7));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(mockHealth.getStepsLastNDays).toHaveBeenCalledWith(7);
  });

  it("maps a permission_denied read to the permission state", async () => {
    mockHealth.getStepsLastNDays.mockImplementation(async () =>
      fail({ kind: "health", code: "permission_denied", message: "no" }),
    );
    const { result } = renderHook(() => useStepsHistory(7));
    await waitFor(() => expect(result.current.status).toBe("permission"));
  });

  it("errors on a failed read and reads again on reload", async () => {
    mockHealth.getStepsLastNDays.mockImplementationOnce(async () =>
      fail({ kind: "health", code: "read_failed", message: "boom" }),
    );
    const { result } = renderHook(() => useStepsHistory(7));
    await waitFor(() => expect(result.current.status).toBe("error"));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(mockHealth.getStepsLastNDays).toHaveBeenCalledTimes(2);
  });

  it("errors when the port throws", async () => {
    mockHealth.isAvailable.mockImplementation(async () => {
      throw new Error("native crash");
    });
    const { result } = renderHook(() => useStepsHistory(7));
    await waitFor(() => expect(result.current.status).toBe("error"));
  });

  it.each([
    ["unavailable", "isAvailable", false],
    ["permission", "getPermissionStatus", perms("not_determined")],
    ["a throw", "isAvailable", new Error("late crash")],
  ] as const)(
    "ignores a stale %s answer after the range changed",
    async (_name, method, answer) => {
      let release: () => void = () => {};
      mockHealth[method].mockImplementationOnce(
        () =>
          new Promise((resolve, reject) => {
            release = () =>
              answer instanceof Error
                ? reject(answer)
                : resolve(answer as never);
          }) as never,
      );
      const { result, rerender } = renderHook(
        ({ n }: { n: number }) => useStepsHistory(n),
        { initialProps: { n: 7 } },
      );
      rerender({ n: 30 });
      await waitFor(() => expect(result.current.status).toBe("ready"));
      await act(async () => release());
      expect(result.current.status).toBe("ready");
    },
  );
});
