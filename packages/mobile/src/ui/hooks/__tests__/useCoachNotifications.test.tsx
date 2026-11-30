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
});
