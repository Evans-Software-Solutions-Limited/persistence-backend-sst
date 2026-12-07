import { renderHook, waitFor, act } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  useCoachClientBodyTrend,
  useCoachClientHabits,
  useCoachClientMeasurements,
  useCoachClientNotesTimeline,
} from "@/ui/hooks/useCoachClientBodyNotes";

/** PER-213: the Body and Notes tab reads (network only). */

function wrap(api: Record<string, jest.Mock>) {
  const adapters = { api } as unknown as Adapters;
  return ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
}

describe("useCoachClientMeasurements", () => {
  it("doesn't read without a client, and settles", async () => {
    const getClientMeasurements = jest.fn(async () => ok([]));
    const { result } = renderHook(() => useCoachClientMeasurements(""), {
      wrapper: wrap({ getClientMeasurements }),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(getClientMeasurements).not.toHaveBeenCalled();
    expect(result.current.data).toBeNull();
  });

  it("keeps the last data through a failed read, but drops it on a refusal", async () => {
    const rows = [{ id: "m1" }];
    const getClientMeasurements = jest
      .fn()
      .mockResolvedValueOnce(ok(rows))
      .mockResolvedValueOnce(
        fail({ kind: "api", code: "network", message: "offline" }),
      )
      .mockResolvedValueOnce(
        fail({ kind: "api", code: "unauthorized", message: "no", status: 403 }),
      );
    const { result } = renderHook(() => useCoachClientMeasurements("c1"), {
      wrapper: wrap({ getClientMeasurements }),
    });
    await waitFor(() => expect(result.current.data).toEqual(rows));
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.error?.code).toBe("network");
    expect(result.current.data).toEqual(rows);
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.error?.status).toBe(403);
    expect(result.current.data).toBeNull();
  });
});

describe("useCoachClientNotesTimeline", () => {
  it("only the latest read lands (a slow old read can't overwrite it)", async () => {
    let releaseFirst: (v: unknown) => void = () => {};
    const older = { entries: [{ id: "old" }], asOf: "a" };
    const newer = { entries: [{ id: "new" }], asOf: "b" };
    const getCoachClientNotesTimeline = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseFirst = () => resolve(ok(older));
          }),
      )
      .mockResolvedValueOnce(ok(newer));
    const { result, rerender } = renderHook(
      ({ k }: { k: number }) => useCoachClientNotesTimeline("c1", k),
      {
        wrapper: wrap({ getCoachClientNotesTimeline }),
        initialProps: { k: 0 },
      },
    );
    rerender({ k: 1 });
    await waitFor(() => expect(result.current.data).toEqual(newer));
    await act(async () => {
      releaseFirst(undefined);
    });
    expect(result.current.data).toEqual(newer);
    expect(getCoachClientNotesTimeline).toHaveBeenCalledTimes(2);
  });
});

describe("useCoachClientBodyTrend", () => {
  it("reads 90 days of the client's weigh-ins", async () => {
    const points = [{ date: "2026-12-06", weightKg: 82.4, bodyFat: null }];
    const getClientBodyTrend = jest.fn(async () => ok(points));
    const { result } = renderHook(() => useCoachClientBodyTrend("c1", 0), {
      wrapper: wrap({ getClientBodyTrend }),
    });
    await waitFor(() => expect(result.current.data).toEqual(points));
    expect(getClientBodyTrend).toHaveBeenCalledWith("c1", "90d");
  });
});

describe("useCoachClientHabits (PER-189)", () => {
  it("reads the client's habits, and again when the key changes", async () => {
    const habits = { from: "a", to: "b", habits: [], asOf: "c" };
    const getCoachClientHabits = jest.fn(async () => ok(habits));
    const { result, rerender } = renderHook(
      ({ k }: { k: number }) => useCoachClientHabits("c1", k),
      { wrapper: wrap({ getCoachClientHabits }), initialProps: { k: 0 } },
    );
    await waitFor(() => expect(result.current.data).toEqual(habits));
    expect(getCoachClientHabits).toHaveBeenCalledWith("c1");
    rerender({ k: 1 });
    await waitFor(() => expect(getCoachClientHabits).toHaveBeenCalledTimes(2));
  });
});
