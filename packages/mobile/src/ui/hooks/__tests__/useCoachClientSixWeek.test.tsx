import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useCoachClientSixWeek } from "@/ui/hooks/useCoachClientSixWeek";

/** PER-191: C3.1c's "6-wk" Training cell (network only). */

function wrap(api: Record<string, jest.Mock>) {
  const adapters = { api } as unknown as Adapters;
  return ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
}

describe("useCoachClientSixWeek", () => {
  it("doesn't read without a client", async () => {
    const getCoachClientSixWeekTraining = jest.fn();
    const { result } = renderHook(() => useCoachClientSixWeek(""), {
      wrapper: wrap({ getCoachClientSixWeekTraining }),
    });
    expect(result.current).toBeNull();
    expect(getCoachClientSixWeekTraining).not.toHaveBeenCalled();
  });

  it("reads on mount and on each refresh; a failed re-read keeps the cell, a refusal drops it", async () => {
    const getCoachClientSixWeekTraining = jest
      .fn()
      .mockResolvedValueOnce(ok({ done: 22, target: 24 }))
      .mockResolvedValueOnce(
        fail({ kind: "api", code: "network", message: "offline" }),
      )
      .mockResolvedValueOnce(
        fail({ kind: "api", code: "unauthorized", message: "no", status: 403 }),
      );
    const { result, rerender } = renderHook(
      ({ key }: { key: number }) => useCoachClientSixWeek("c1", key),
      {
        wrapper: wrap({ getCoachClientSixWeekTraining }),
        initialProps: { key: 0 },
      },
    );
    await waitFor(() =>
      expect(result.current).toEqual({ done: 22, target: 24 }),
    );
    expect(getCoachClientSixWeekTraining).toHaveBeenCalledWith("c1");
    rerender({ key: 1 });
    await waitFor(() =>
      expect(getCoachClientSixWeekTraining).toHaveBeenCalledTimes(2),
    );
    expect(result.current).toEqual({ done: 22, target: 24 });
    rerender({ key: 2 });
    await waitFor(() => expect(result.current).toBeNull());
  });

  it("only the latest read lands", async () => {
    let slow: (v: unknown) => void = () => {};
    const getCoachClientSixWeekTraining = jest
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (slow = r)))
      .mockResolvedValueOnce(ok({ done: 3, target: 6 }));
    const { result, rerender } = renderHook(
      ({ key }: { key: number }) => useCoachClientSixWeek("c1", key),
      {
        wrapper: wrap({ getCoachClientSixWeekTraining }),
        initialProps: { key: 0 },
      },
    );
    rerender({ key: 1 });
    await waitFor(() => expect(result.current).toEqual({ done: 3, target: 6 }));
    slow(ok({ done: 99, target: 99 }));
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current).toEqual({ done: 3, target: 6 });
  });
});
