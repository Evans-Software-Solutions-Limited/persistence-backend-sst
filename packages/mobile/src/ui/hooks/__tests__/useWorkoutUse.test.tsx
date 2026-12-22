import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { Workout } from "@/domain/models/workout";
import type { ApiSession } from "@/domain/ports/api.port";
import { session as finished } from "@/domain/services/__tests__/youFixtures";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "../useAdapters";
import { useWorkoutUse } from "../useWorkoutUse";

const USER = "u1";
const ago = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();
const own = (id: string) =>
  ({
    id,
    name: id,
    createdBy: "test-user",
    exercises: [],
  }) as unknown as Workout;
let n = 0;
const done = (workoutId: string | null, daysAgo: number, over = {}) =>
  ({
    id: `srv-${n++}`,
    userId: USER,
    workoutId,
    status: "completed",
    startedAt: ago(daysAgo),
    completedAt: ago(daysAgo),
    ...over,
  }) as unknown as ApiSession;

const disk = new Map<string, string>();
beforeEach(() => {
  disk.clear();
  jest
    .spyOn(AsyncStorage, "getItem")
    .mockImplementation(async (key) => disk.get(key) ?? null);
  jest.spyOn(AsyncStorage, "setItem").mockImplementation(async (key, value) => {
    disk.set(key, value);
  });
});

function setup() {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={{ api, storage } as unknown as Adapters}>
      {children}
    </AdapterProvider>
  );
  const log = (id: string, workoutId: string, at: string) =>
    act(() => {
      storage.saveTrainingLogEntry(USER, {
        ...finished(id, at, {}),
        workoutId,
        completedAt: at,
      });
      // SQLite announces its writes; the fake leaves that to the test.
      storage.emitChange("training_log");
    });
  const sessions = jest.spyOn(api, "getSessions");
  const show = (mine: Workout[], userId: string | null = USER) =>
    renderHook(
      (p: { mine: Workout[]; userId: string | null }) =>
        useWorkoutUse(p.userId, p.mine),
      { wrapper, initialProps: { mine, userId } },
    );
  return { api, storage, log, sessions, show };
}

describe("useWorkoutUse", () => {
  it("counts every finished workout on a new phone, in one call", async () => {
    const { api, sessions, show } = setup();
    api.sessions = [
      ...Array.from({ length: 30 }, (_, i) => done("push", i + 3)),
      done("legs", 1),
      done("legs", 0, { status: "cancelled" }),
      done(null, 2),
    ];
    const { result } = show([own("legs"), own("push"), own("never")]);
    expect(result.current.use.size).toBe(0);
    await waitFor(() => expect(result.current.use.get("push")?.count).toBe(30));
    expect(result.current.use.get("legs")?.count).toBe(1);
    expect(result.current.use.has("never")).toBe(false);
    expect(sessions).toHaveBeenCalledTimes(1);
  });

  it("reads on past 200 finished workouts", async () => {
    const { api, sessions, show } = setup();
    api.sessions = Array.from({ length: 230 }, () => done("push", 9));
    const { result } = show([own("push")]);
    await waitFor(() =>
      expect(result.current.use.get("push")?.count).toBe(230),
    );
    expect(sessions).toHaveBeenCalledTimes(2);
  });

  it("claims nothing until the history has been read, whatever this phone logged", async () => {
    const { api, log, show } = setup();
    log("s1", "push", ago(1));
    api.shouldFail = true;
    const { result } = show([own("push")]);
    await act(async () => {});
    expect(result.current.use.size).toBe(0);
    api.shouldFail = false;
    api.sessions = [done("push", 1, { id: "s1" }), done("push", 8)];
    await act(async () => result.current.refresh());
    expect(result.current.use.get("push")?.count).toBe(2);
  });

  it("adds what was finished here since, and counts nothing twice", async () => {
    const { api, log, show } = setup();
    log("s1", "push", ago(1));
    api.sessions = [done("push", 1, { id: "s1" }), done("push", 8)];
    const { result } = show([own("push")]);
    await waitFor(() => expect(result.current.use.get("push")?.count).toBe(2));
    const now = new Date(Date.now() + 1000).toISOString();
    log("s2", "push", now);
    expect(result.current.use.get("push")).toEqual({ count: 3, lastAt: now });
  });

  it("counts a workout finished before the read but not uploaded yet, once", async () => {
    const { api, storage, log, show } = setup();
    // More history on the server than in the phone's log.
    const older = Array.from({ length: 11 }, (_, i) =>
      done("push", 200 + i * 7),
    );
    api.sessions = older;
    log("local-1", "push", ago(0.01));
    const { result } = show([own("push")]);
    await waitFor(() => expect(result.current.use.get("push")?.count).toBe(12));

    // The server has it, but the upload's reply hasn't reached the phone (or
    // was lost): the log still holds it under the phone's id.
    api.sessions = [
      done("push", 0.01, { id: "srv-new", clientSessionId: "local-1" }),
      ...older,
    ];
    await act(async () => result.current.refresh(true));
    expect(result.current.use.get("push")?.count).toBe(12);

    // The reply lands and the log takes the server's id, with no new read.
    act(() => {
      storage.linkTrainingLogSessionId("local-1", "srv-new");
      storage.emitChange("training_log");
    });
    expect(storage.getTrainingLogEntry(USER, "srv-new")).not.toBeNull();
    expect(result.current.use.get("push")?.count).toBe(12);
  });

  it("reads again over a record kept before it held session ids", async () => {
    const { api, sessions, show } = setup();
    api.sessions = [done("push", 1), done("push", 8)];
    const first = show([own("push")]);
    await waitFor(() =>
      expect(first.result.current.use.get("push")?.count).toBe(2),
    );
    first.unmount();
    // The same record as the last version wrote it, with a count to notice.
    for (const [key, text] of disk)
      disk.set(
        key,
        text
          .replace(/"sessionIds":\[[^\]]*\],?/, "")
          .replace(/"count":2/, '"count":9'),
      );
    expect([...disk.values()].join()).not.toContain("sessionIds");
    expect([...disk.values()].join()).toContain('"count":9');
    const { result } = show([own("push")]);
    await waitFor(() => expect(result.current.use.get("push")?.count).toBe(2));
    expect(sessions).toHaveBeenCalledTimes(2);
  });

  it("keeps ids only as far back as the phone's log is read", async () => {
    const { api, show } = setup();
    api.sessions = [
      done("push", 3, { id: "srv-recent" }),
      done("push", 200, { id: "srv-ancient" }),
    ];
    const { result } = show([own("push")]);
    await waitFor(() => expect(result.current.use.get("push")?.count).toBe(2));
    await waitFor(() => expect(disk.size).toBe(1));
    const text = [...disk.values()].join();
    expect(text).toContain("srv-recent");
    expect(text).not.toContain("srv-ancient");
  });

  it("counts a workout finished and uploaded during the read once", async () => {
    const { api, log, sessions, show } = setup();
    let answer: (() => void) | null = null;
    sessions.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        answer = resolve;
      });
      return { ok: true, value: api.sessions };
    });
    const { result } = show([own("push")]);
    await waitFor(() => expect(answer).not.toBeNull());
    const at = new Date(Date.now() + 1000).toISOString();
    api.sessions = [
      done("push", 0, { id: "srv-mid", startedAt: at, completedAt: at }),
      done("push", 3),
    ];
    log("srv-mid", "push", at);
    await act(async () => answer!());
    expect(result.current.use.get("push")).toEqual({ count: 2, lastAt: at });
  });

  it("keeps the counts across a restart, reads again only when old or pulled", async () => {
    const { api, sessions, show } = setup();
    api.sessions = [done("push", 1)];
    const first = show([own("push")]);
    await waitFor(() => expect(first.result.current.use.size).toBe(1));
    first.unmount();

    const { result } = show([own("push")]);
    await waitFor(() => expect(result.current.use.size).toBe(1));
    await act(async () => result.current.refresh());
    expect(sessions).toHaveBeenCalledTimes(1);
    await act(async () => result.current.refresh(true));
    expect(sessions).toHaveBeenCalledTimes(2);
    const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 360_000);
    act(() => result.current.refresh());
    clock.mockRestore();
    await act(async () => {});
    expect(sessions).toHaveBeenCalledTimes(3);
  });

  it("finds a much-used workout the 20-row list leaves out, until it is deleted", async () => {
    const { api, storage, sessions, show } = setup();
    const listed = Array.from({ length: 20 }, (_, i) => own(`w${i}`));
    api.workouts = [...listed, own("old-favourite"), own("old-unused")];
    api.sessions = [
      done("w1", 1),
      done("old-favourite", 2),
      done("old-favourite", 5),
    ];
    const lists = jest.spyOn(api, "getWorkouts");
    // The list comes out while the first read is under way.
    const { result, rerender } = show([]);
    rerender({ mine: listed, userId: USER });
    await waitFor(() =>
      expect(result.current.mine.map((w) => w.id).slice(20)).toEqual([
        "old-favourite",
      ]),
    );
    expect(result.current.use.get("old-favourite")?.count).toBe(2);
    expect(lists).toHaveBeenCalledTimes(1);
    expect(sessions.mock.calls.length).toBeLessThanOrEqual(2);
    act(() => storage.removeCachedWorkout(USER, "old-favourite"));
    rerender({ mine: [...listed], userId: USER });
    expect(result.current.mine).toHaveLength(20);
  });

  it("ranks nothing when the rest of a full list can't be read", async () => {
    const { api, show } = setup();
    api.sessions = [done("w1", 1)];
    jest.spyOn(api, "getWorkouts").mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "network", message: "offline" },
    });
    const { result } = show(Array.from({ length: 20 }, (_, i) => own(`w${i}`)));
    await act(async () => {});
    expect(result.current.use.size).toBe(0);
  });

  it("gives one account's counts to nobody else", async () => {
    const { api, show } = setup();
    api.sessions = [done("shared", 1)];
    const mine = [own("shared")];
    const { result, rerender } = show(mine);
    await waitFor(() => expect(result.current.use.size).toBe(1));
    api.shouldFail = true;
    rerender({ mine, userId: "u2" });
    expect(result.current.use.size).toBe(0);
    await act(async () => {});
    expect(result.current.use.size).toBe(0);
    rerender({ mine, userId: null });
    expect(result.current.use.size).toBe(0);
  });
});
