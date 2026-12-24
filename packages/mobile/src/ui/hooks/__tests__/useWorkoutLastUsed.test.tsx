import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { session as finished } from "@/domain/services/__tests__/youFixtures";
import type { Adapters } from "@/shared/types";
import { keptWorkoutUse, type WorkoutUseRecord } from "@/state/workout-use";
import { AdapterProvider } from "../useAdapters";
import { useWorkoutLastUsed } from "../useWorkoutLastUsed";

const USER = "u1";
const ago = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();

const kept = (counts: WorkoutUseRecord["counts"]): WorkoutUseRecord => ({
  syncedAt: ago(0),
  sessionIds: [],
  counts,
  moreIds: null,
});

function setup(record: WorkoutUseRecord | null = null) {
  jest
    .spyOn(keptWorkoutUse, "read")
    .mockImplementation(async (id) => (id === USER ? record : null));
  const storage = new InMemoryStorageAdapter();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={{ storage } as unknown as Adapters}>
      {children}
    </AdapterProvider>
  );
  const log = (id: string, workoutId: string | null, at: string) =>
    storage.saveTrainingLogEntry(USER, {
      ...finished(id, at, {}),
      workoutId,
      completedAt: at,
    });
  const show = async (userId: string | null, active = true) => {
    const view = renderHook(
      (p: { userId: string | null; active: boolean }) =>
        useWorkoutLastUsed(p.userId, p.active),
      { wrapper, initialProps: { userId, active } },
    );
    await act(async () => {});
    return view;
  };
  return { storage, log, show };
}

afterEach(() => jest.restoreAllMocks());

describe("useWorkoutLastUsed", () => {
  it("takes the later of Home's counts and the phone's log", async () => {
    const { log, show } = setup(
      kept({
        push: { count: 9, lastAt: ago(5) },
        legs: { count: 1, lastAt: ago(1) },
        never: { count: 1, lastAt: null },
      }),
    );
    const today = ago(0);
    log("a", "push", today);
    log("b", "legs", ago(3));
    log("c", null, ago(0));
    const { result } = await show(USER);
    expect(result.current.get("push")).toBe(Date.parse(today));
    expect(result.current.get("legs")).toBeGreaterThan(Date.parse(ago(2)));
    expect([...result.current.keys()].sort()).toEqual(["legs", "push"]);
  });

  it("works from the log alone, and follows a workout finished since", async () => {
    const { storage, log, show } = setup();
    const { result } = await show(USER);
    expect(result.current.size).toBe(0);
    act(() => {
      log("a", "push", ago(0));
      storage.emitChange("training_log");
    });
    await waitFor(() => expect(result.current.has("push")).toBe(true));
  });

  it("doesn't read the log until it's asked to", async () => {
    const { storage, log, show } = setup();
    log("a", "push", ago(0));
    const read = jest.spyOn(storage, "getTrainingLog");
    const view = await show(USER, false);
    expect(read).not.toHaveBeenCalled();
    view.rerender({ userId: USER, active: true });
    expect(view.result.current.has("push")).toBe(true);
  });

  it("gives another account, or nobody, nothing of this one's", async () => {
    const { show } = setup(kept({ push: { count: 1, lastAt: ago(1) } }));
    const view = await show(USER);
    expect(view.result.current.has("push")).toBe(true);
    view.rerender({ userId: "u2", active: true });
    expect(view.result.current.size).toBe(0);
    view.rerender({ userId: null, active: true });
    expect(view.result.current.size).toBe(0);
    await act(async () => {});
    view.unmount();
  });
});
