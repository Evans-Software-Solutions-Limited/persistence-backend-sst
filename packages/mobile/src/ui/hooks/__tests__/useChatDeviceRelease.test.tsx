import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { resetChatDevicesForTests } from "@/application/commands/chat-device.command";
import { memoryChatReleaseStore } from "@/state/chat-push-release";
import { fail } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useChatDeviceRelease } from "@/ui/hooks/useChatDeviceRelease";

/**
 * PER-153: a phone that signed out offline releases its Stream push device
 * once it's online again, with nobody signed in (the hook sits at the root).
 */

let appStateListener: ((s: AppStateStatus) => void) | null = null;
let store = memoryChatReleaseStore();

beforeEach(() => {
  store = memoryChatReleaseStore("apns-pending");
  resetChatDevicesForTests(store);
  jest.spyOn(AppState, "addEventListener").mockImplementation((_t, l) => {
    appStateListener = l as (s: AppStateStatus) => void;
    return { remove: jest.fn() } as never;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

function setup(
  online: boolean,
  prepare?: (api: InMemoryApiAdapter) => void,
  signedInAs?: string,
  prepareAuth?: (auth: InMemoryAuthAdapter) => void,
) {
  const api = new InMemoryApiAdapter();
  api.chatDeviceHolders.set("apns-pending", "athlete-a");
  prepare?.(api);
  const netInfo = new InMemoryNetInfoAdapter(online);
  // Signed out (no session at all) unless `signedInAs` names someone.
  const auth = new InMemoryAuthAdapter();
  if (signedInAs) {
    auth.currentSession = {
      accessToken: "tok",
      refreshToken: "rtok",
      userId: signedInAs,
      email: "x@y.com",
      expiresAt: Date.now() + 3_600_000,
    };
  }
  prepareAuth?.(auth);
  const adapters: Adapters = {
    api,
    auth,
    storage: new InMemoryStorageAdapter(),
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo,
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  const view = renderHook(() => useChatDeviceRelease(), { wrapper });
  return { api, netInfo, view };
}

const releases = (api: InMemoryApiAdapter) =>
  api.chatDeviceCalls.filter((c) => c.op === "release").map((c) => c.token);

describe("useChatDeviceRelease", () => {
  it("offline sign-out, then coming online while signed out: the token is released", async () => {
    // The first render assumes online (`useOnlineStatus`); that try can't
    // reach the server.
    const { api, netInfo } = setup(false, (a) =>
      a.chatDeviceResults.release.push(
        fail({ kind: "api", code: "network", message: "offline" }),
      ),
    );
    await act(async () => {});
    expect(store.value).toBe("apns-pending");
    expect(api.chatDeviceHolders.get("apns-pending")).toBe("athlete-a");
    const tries = releases(api).length;

    await act(async () => netInfo.setConnected(true));
    expect(releases(api)).toHaveLength(tries + 1);
    expect(api.chatDeviceHolders.size).toBe(0);
    expect(store.value).toBeNull();
  });

  it("a failed try is retried on coming back to the app", async () => {
    // The first try (at launch) times out.
    const { api } = setup(true, (a) =>
      a.chatDeviceResults.release.push(
        fail({ kind: "api", code: "timeout", message: "slow" }),
      ),
    );
    await act(async () => {});
    expect(store.value).toBe("apns-pending");
    await act(async () => appStateListener?.("background"));
    await act(async () => appStateListener?.("active"));
    expect(releases(api)).toEqual(["apns-pending", "apns-pending"]);
    expect(store.value).toBeNull();
    expect(api.chatDeviceHolders.size).toBe(0);
  });

  it("does nothing when no release is pending", async () => {
    store.value = null;
    const { api } = setup(true);
    await act(async () => {});
    expect(api.chatDeviceCalls).toEqual([]);
  });

  describe("a registration stored by an earlier launch", () => {
    const staleA = { userId: "athlete-a", token: "apns-pending" };

    beforeEach(() => {
      // A's session ended with the app closed: no release was ever recorded.
      store = memoryChatReleaseStore(null, staleA);
      resetChatDevicesForTests(store);
    });

    it("nobody signed in: released at launch", async () => {
      const { api } = setup(true);
      await act(async () => {});
      expect(releases(api)).toEqual(["apns-pending"]);
      expect(api.chatDeviceHolders.size).toBe(0);
      expect(store.registered).toBeNull();
    });

    it("someone else signed in (a coach, who never registers): released at session start, not at their sign-out", async () => {
      const { api } = setup(true, undefined, "coach-b");
      await act(async () => {});
      expect(api.chatDeviceHolders.size).toBe(0);
      expect(store.registered).toBeNull();
    });

    it("offline: recorded, then released on reconnecting", async () => {
      const { api, netInfo } = setup(false, (a) =>
        a.chatDeviceResults.release.push(
          fail({ kind: "api", code: "network", message: "offline" }),
        ),
      );
      await act(async () => {});
      expect(store.registered).toBeNull();
      expect(store.value).toBe("apns-pending");
      await act(async () => netInfo.setConnected(true));
      expect(api.chatDeviceHolders.size).toBe(0);
      expect(store.value).toBeNull();
    });

    it("waits while auth restores: a session still coming back isn't nobody", async () => {
      jest.useFakeTimers();
      try {
        // Both session reads hang, as they can at a cold start offline.
        const { api } = setup(true, undefined, undefined, (auth) => {
          auth.getSession = () => new Promise(() => undefined);
          auth.getPersistedSession = () => new Promise(() => undefined);
        });
        await act(async () => {
          await jest.advanceTimersByTimeAsync(2500);
        });
        expect(releases(api)).toEqual([]);
        expect(store.registered).toEqual(staleA);

        // Auth gives up after 3 s with no session: nobody, so released.
        await act(async () => {
          await jest.advanceTimersByTimeAsync(1000);
        });
        expect(releases(api)).toEqual(["apns-pending"]);
        expect(store.registered).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it("the same athlete signed back in: left alone", async () => {
      const { api } = setup(true, undefined, "athlete-a");
      await act(async () => {});
      expect(api.chatDeviceHolders.get("apns-pending")).toBe("athlete-a");
      expect(store.registered).toEqual(staleA);
      expect(releases(api)).toEqual([]);
    });
  });
});
