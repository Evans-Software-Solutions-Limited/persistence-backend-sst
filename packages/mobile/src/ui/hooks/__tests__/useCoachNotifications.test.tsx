import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  useCoachNotificationMarks,
  useSaveCoachNotificationSettings,
  whenDoneMarkSettled,
} from "../useCoachNotifications";

const mockSync = jest.fn();
jest.mock("@/application/commands/sync.command", () => ({
  ...jest.requireActual("@/application/commands/sync.command"),
  processSyncQueue: () => mockSync(),
}));

function wrapper(session: AuthSession | null) {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: new InMemoryNetInfoAdapter(true),
  };
  return {
    api,
    storage,
    Wrapper: ({ children }: { children: ReactNode }) => (
      <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
    ),
  };
}

const SESSION: AuthSession = {
  accessToken: "t",
  refreshToken: "r",
  userId: "coach-1",
  email: "c@example.com",
  expiresAt: Date.now() + 60_000,
};

describe("useCoachNotifications hooks", () => {
  it("signed out: marks do nothing and saves are refused", async () => {
    const { Wrapper, storage, api } = wrapper(null);
    const marks = renderHook(() => useCoachNotificationMarks(), {
      wrapper: Wrapper,
    });
    await act(async () => {
      await marks.result.current.markRead(["a"]);
      await marks.result.current.markDone("t1");
    });
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    const save = renderHook(() => useSaveCoachNotificationSettings(), {
      wrapper: Wrapper,
    });
    let result: Awaited<ReturnType<typeof save.result.current>> | undefined;
    await act(async () => {
      result = await save.result.current({ channels: { record_hit: "off" } });
    });
    expect(result?.ok).toBe(false);
    expect(api.putCoachNotificationSettingsCalls).toHaveLength(0);
  });

  it("a failed drain is logged; the mark stays queued", async () => {
    const { Wrapper, storage } = wrapper(SESSION);
    mockSync.mockRejectedValueOnce(new Error("boom"));
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const onLocalWrite = jest.fn();
    const marks = renderHook(
      () => useCoachNotificationMarks({ onLocalWrite }),
      {
        wrapper: Wrapper,
      },
    );
    await act(async () => {
      await marks.result.current.markDone("t1");
    });
    expect(onLocalWrite).toHaveBeenCalled();
    expect(spy).toHaveBeenCalled();
    expect(storage.getUncompletedMutations()).toHaveLength(1);
    // Nothing new to mark: no write, no drain.
    mockSync.mockClear();
    await act(async () => {
      await marks.result.current.markRead(["a"]);
      await marks.result.current.markRead(["a"]);
    });
    expect(mockSync).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("markDone waits while another drain is still sending its mark", async () => {
    const { Wrapper, storage } = wrapper(SESSION);
    // Another drain (a focus refresh, say) claims the mark before ours runs,
    // so ours skips it and returns before the POST lands.
    mockSync.mockImplementationOnce(async () => {
      const entry = storage.getUncompletedMutations()[0];
      storage.markMutationInFlight(entry.id);
      return {};
    });
    const marks = renderHook(() => useCoachNotificationMarks(), {
      wrapper: Wrapper,
    });
    let settled = false;
    let done: Promise<void>;
    act(() => {
      done = marks.result.current.markDone("t1").then(() => {
        settled = true;
      });
    });
    await act(async () => {});
    expect(settled).toBe(false);
    // Unrelated queue writes don't release it while the mark is still out.
    await act(async () => {
      storage.emitChange("sync_queue");
    });
    expect(settled).toBe(false);

    await act(async () => {
      storage.markMutationCompleted(storage.getUncompletedMutations()[0].id);
      storage.emitChange("sync_queue");
      await done!;
    });
    expect(settled).toBe(true);
    expect(storage.changeSubscriberCount()).toBe(0);
  });

  it("whenDoneMarkSettled: resolves at once when nothing is sending, and gives up after the timeout", async () => {
    const storage = new InMemoryStorageAdapter();
    await expect(
      whenDoneMarkSettled(storage, "coach-1", "t1"),
    ).resolves.toBeUndefined();

    storage.enqueueMutation({
      entityType: "coach_today_actioned",
      entityId: "coach-1:t1",
      operation: "update",
      payload: {},
      endpoint: "/trainers/me/today/t1/actioned",
      method: "POST",
    });
    storage.markMutationInFlight(storage.getUncompletedMutations()[0].id);
    jest.useFakeTimers();
    try {
      const waiting = whenDoneMarkSettled(storage, "coach-1", "t1", 1000);
      expect(storage.changeSubscriberCount()).toBe(1);
      jest.advanceTimersByTime(1000);
      await expect(waiting).resolves.toBeUndefined();
      expect(storage.changeSubscriberCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});
