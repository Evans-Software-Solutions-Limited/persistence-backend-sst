import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { YouRemoteSource } from "@/application/queries/youRemote";
import type { RemoteMuscleVolume } from "@/domain/models/trainingReads";
import { session as finished } from "@/domain/services/__tests__/youFixtures";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "../useAdapters";
import { useOwnTrainingWeek } from "../useOwnTrainingWeek";

const wrap = (storage: InMemoryStorageAdapter) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <AdapterProvider adapters={{ storage } as unknown as Adapters}>
        {children}
      </AdapterProvider>
    );
  };

const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString();

function remote(
  answer: Partial<RemoteMuscleVolume> | null,
): YouRemoteSource & { calls: number } {
  const r = {
    calls: 0,
    historyMonth: async () => ({ status: "unavailable" as const }),
    recap: async () => ({ status: "unavailable" as const }),
    lastSevenDays: async () => {
      r.calls += 1;
      return answer
        ? {
            status: "ok" as const,
            data: {
              totals: {
                workouts: 5,
                volumeKg: 20_000,
                durationSeconds: 3600,
                sets: 60,
              },
              ...answer,
            } as RemoteMuscleVolume,
          }
        : { status: "unavailable" as const };
    },
  };
  return r;
}

describe("useOwnTrainingWeek", () => {
  it("counts the phone's own workouts when its log covers the week", () => {
    const storage = new InMemoryStorageAdapter();
    storage.markTrainingLogSince("u1", daysAgo(30));
    storage.saveTrainingLogEntry(
      "u1",
      finished("a", daysAgo(1), { bench: [[100, 5]] }),
    );
    storage.saveTrainingLogEntry(
      "u1",
      finished("old", daysAgo(20), { bench: [[100, 5]] }),
    );
    const r = remote({ sessionIds: [] });
    const { result } = renderHook(() => useOwnTrainingWeek("u1", r), {
      wrapper: wrap(storage),
    });
    expect(result.current.workouts).toBe(1);
    expect(result.current.volumeKg).toBe(500);
    expect(r.calls).toBe(0);
  });

  it("uses the server's week when the phone's log starts inside it", async () => {
    const storage = new InMemoryStorageAdapter();
    const r = remote({ sessionIds: [] });
    const { result } = renderHook(() => useOwnTrainingWeek("u1", r), {
      wrapper: wrap(storage),
    });
    await waitFor(() => expect(result.current.workouts).toBe(5));
    expect(r.calls).toBe(1);
  });

  it("keeps the phone's count when the server misses a queued workout", async () => {
    const storage = new InMemoryStorageAdapter();
    storage.markTrainingLogSince("u1", daysAgo(2));
    storage.saveTrainingLogEntry(
      "u1",
      finished("local-1", daysAgo(1), { bench: [[100, 5]] }),
    );
    const r = remote({ sessionIds: ["server-1"] });
    const { result } = renderHook(() => useOwnTrainingWeek("u1", r), {
      wrapper: wrap(storage),
    });
    await waitFor(() => expect(r.calls).toBe(1));
    expect(result.current.workouts).toBe(1);
  });

  it("keeps the phone's count with no server answer, or signed out", async () => {
    const storage = new InMemoryStorageAdapter();
    const r = remote(null);
    const { result } = renderHook(() => useOwnTrainingWeek("u1", r), {
      wrapper: wrap(storage),
    });
    await waitFor(() => expect(r.calls).toBe(1));
    expect(result.current.workouts).toBe(0);

    const out = remote({ sessionIds: [] });
    const signedOut = renderHook(() => useOwnTrainingWeek(null, out), {
      wrapper: wrap(new InMemoryStorageAdapter()),
    });
    expect(signedOut.result.current.workouts).toBe(0);
    expect(out.calls).toBe(0);
  });
});
