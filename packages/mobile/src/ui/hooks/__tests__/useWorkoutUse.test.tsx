import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { WorkoutHistory } from "@/domain/models/workout";
import { session as finished } from "@/domain/services/__tests__/youFixtures";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "../useAdapters";
import { useRefreshWorkoutHistory, useWorkoutUse } from "../useWorkoutUse";

const USER = "u1";
const history = (count: number, lastAt: string | null): WorkoutHistory => ({
  completedCount: count,
  lastCompletedAt: lastAt,
  avgDurationSeconds: null,
  lastSession: null,
});

function setup() {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={{ api, storage } as unknown as Adapters}>
      {children}
    </AdapterProvider>
  );
  const log = (id: string, workoutId: string, daysAgo: number) => {
    const at = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
    storage.saveTrainingLogEntry(USER, {
      ...finished(id, at, {}),
      workoutId,
      completedAt: at,
    });
    return at;
  };
  return { api, storage, wrapper, log };
}

describe("useWorkoutUse", () => {
  it("counts this phone's finished workouts, with the latest day", () => {
    const { wrapper, log } = setup();
    log("s1", "push", 9);
    const last = log("s2", "push", 2);
    log("s3", "other", 1);
    const { result } = renderHook(() => useWorkoutUse(USER, ["push"]), {
      wrapper,
    });
    expect([...result.current.use]).toEqual([
      ["push", { count: 2, lastAt: last }],
    ]);
  });

  it("takes the server's count when it is larger, and the later day", () => {
    const { storage, wrapper, log } = setup();
    const last = log("s1", "push", 1);
    storage.cacheWorkoutHistory(USER, "push", history(12, "2026-01-01"));
    storage.cacheWorkoutHistory(USER, "never", history(0, null));
    const { result } = renderHook(
      () => useWorkoutUse(USER, ["push", "never"]),
      { wrapper },
    );
    expect([...result.current.use]).toEqual([
      ["push", { count: 12, lastAt: last }],
    ]);
  });

  it("is empty with nobody signed in", () => {
    const { wrapper } = setup();
    const { result } = renderHook(() => useWorkoutUse(null, ["push"]), {
      wrapper,
    });
    expect(result.current.use.size).toBe(0);
  });
});

describe("useRefreshWorkoutHistory", () => {
  it("fetches each shown workout once, skipping fresh and unsynced ones", async () => {
    const { api, storage, wrapper } = setup();
    const spy = jest.spyOn(api, "getWorkoutHistory");
    api.workoutHistory.set("push", history(4, "2026-12-01T10:00:00Z"));
    storage.cacheWorkoutHistory(USER, "fresh", history(1, null));
    const { result, rerender } = renderHook(
      ({ ids }: { ids: string[] }) => {
        const state = useWorkoutUse(USER, ids);
        useRefreshWorkoutHistory(USER, ids, state.reload);
        return state.use;
      },
      {
        wrapper,
        initialProps: { ids: ["push", "fresh", "local-1"] },
      },
    );
    await waitFor(() => expect(result.current.get("push")?.count).toBe(4));
    rerender({ ids: ["push", "local-1"] });
    await act(async () => {});
    expect(spy.mock.calls).toEqual([["push"]]);
  });

  it("leaves the phone's count standing when the read fails", async () => {
    const { api, storage, wrapper } = setup();
    api.shouldFail = true;
    const onWrite = jest.fn();
    renderHook(() => useRefreshWorkoutHistory(USER, ["push"], onWrite), {
      wrapper,
    });
    await act(async () => {});
    expect(onWrite).not.toHaveBeenCalled();
    expect(storage.getCachedWorkoutHistory(USER, "push")).toBeNull();
  });
});
