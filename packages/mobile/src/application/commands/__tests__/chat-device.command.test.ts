import AsyncStorage from "@react-native-async-storage/async-storage";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import {
  NATIVE_TOKEN_LOOKUP_MS,
  phonePushDevice,
  registerChatDeviceCommand,
  registeredChatDeviceToken,
  releaseChatDeviceOnSignOutCommand,
  releasePendingChatDeviceCommand,
  releaseStaleChatDeviceCommand,
  removeChatDeviceCommand,
  resetChatDevicesForTests,
  type PushTokenSource,
} from "@/application/commands/chat-device.command";
import {
  asyncStorageChatReleaseStore,
  CHAT_RELEASE_STORAGE_KEY,
  CHAT_REGISTERED_STORAGE_KEY,
  memoryChatReleaseStore,
} from "@/state/chat-push-release";
import { fail, ok, type ApiError } from "@/shared/errors";

/** PER-153: Stream push devices through the server, one call at a time. */

const A = "athlete-a";
const B = "athlete-b";
const PHONE = { token: "apns-1", provider: "apn" as const };

const granted: PushTokenSource = {
  getPermissionStatus: async () => "granted",
  getNativePushToken: async () => ok(PHONE),
};

const err = (status?: number): ApiError => ({
  kind: "api",
  code: status ? "server" : "network",
  message: "no",
  ...(status ? { status } : {}),
});

let store = memoryChatReleaseStore();
let api: InMemoryApiAdapter;

/** The in-memory server acts for whoever `chatToken` names. */
const signedInAs = (userId: string) => {
  api.chatToken = { ...api.chatToken, userId };
};

beforeEach(() => {
  store = memoryChatReleaseStore();
  resetChatDevicesForTests(store);
  api = new InMemoryApiAdapter();
});

describe("phonePushDevice", () => {
  it("reads the native token only with permission, and never prompts", async () => {
    expect(await phonePushDevice(granted)).toEqual(PHONE);
    expect(
      await phonePushDevice({
        ...granted,
        getPermissionStatus: async () => "denied",
      }),
    ).toBeNull();
    expect(
      await phonePushDevice({ ...granted, getNativePushToken: undefined }),
    ).toBeNull();
    expect(
      await phonePushDevice({
        ...granted,
        getNativePushToken: async () =>
          fail({ kind: "notification", code: "token_failed", message: "x" }),
      }),
    ).toBeNull();
  });
});

describe("registerChatDeviceCommand", () => {
  it("registers through the server and remembers it for this launch", async () => {
    signedInAs(A);
    expect(await registerChatDeviceCommand(api, A, PHONE)).toBe(true);
    expect(api.chatDeviceHolders.get(PHONE.token)).toBe(A);
    expect(registeredChatDeviceToken(A)).toBe(PHONE.token);
    expect(registeredChatDeviceToken(B)).toBeNull();
    // Kept device-wide too, so a sign-out on a later launch knows it.
    expect(store.registered).toEqual({ userId: A, token: PHONE.token });
  });

  it("skips a user who is no longer wanted by their turn", async () => {
    expect(await registerChatDeviceCommand(api, A, PHONE, () => false)).toBe(
      false,
    );
    expect(api.chatDeviceCalls).toEqual([]);
  });

  it("a refusal (e.g. a coach) registers nothing", async () => {
    api.chatDeviceResults.register.push(fail(err(403)));
    expect(await registerChatDeviceCommand(api, A, PHONE)).toBe(false);
    expect(registeredChatDeviceToken(A)).toBeNull();
  });

  it("ends a pending release of the same token, not of another one", async () => {
    store.value = PHONE.token;
    await registerChatDeviceCommand(api, B, PHONE);
    expect(store.value).toBeNull();
    store.value = "older-token";
    await registerChatDeviceCommand(api, B, PHONE);
    expect(store.value).toBe("older-token");
  });
});

describe("removeChatDeviceCommand", () => {
  it("removes the caller's own device and forgets it", async () => {
    signedInAs(A);
    await registerChatDeviceCommand(api, A, PHONE);
    expect(await removeChatDeviceCommand(api, A, PHONE.token)).toBe(true);
    expect(api.chatDeviceHolders.size).toBe(0);
    expect(registeredChatDeviceToken(A)).toBeNull();
    expect(store.registered).toBeNull();
  });

  it("user isolation: the server refuses another user's device", async () => {
    signedInAs(A);
    await registerChatDeviceCommand(api, A, PHONE);
    signedInAs(B);
    expect(await removeChatDeviceCommand(api, B, PHONE.token)).toBe(false);
    expect(api.chatDeviceHolders.get(PHONE.token)).toBe(A);
    expect(registeredChatDeviceToken(A)).toBe(PHONE.token);
  });
});

describe("sign-out release", () => {
  it("online: records the token, the server releases it, the record goes", async () => {
    signedInAs(A);
    await registerChatDeviceCommand(api, A, PHONE);
    await releaseChatDeviceOnSignOutCommand(api, A, granted);
    expect(api.chatDeviceCalls.at(-1)).toEqual({
      op: "release",
      token: PHONE.token,
    });
    expect(api.chatDeviceHolders.size).toBe(0);
    expect(store.value).toBeNull();
    expect(registeredChatDeviceToken(A)).toBeNull();
  });

  it("offline, then online while signed out: released on the next try", async () => {
    signedInAs(A);
    await registerChatDeviceCommand(api, A, PHONE);
    api.chatDeviceResults.release.push(fail(err()));
    await releaseChatDeviceOnSignOutCommand(api, A, granted);
    expect(store.value).toBe(PHONE.token);
    expect(api.chatDeviceHolders.get(PHONE.token)).toBe(A);

    await releasePendingChatDeviceCommand(api);
    expect(api.chatDeviceHolders.size).toBe(0);
    expect(store.value).toBeNull();
    // Nothing pending: no more calls.
    const calls = api.chatDeviceCalls.length;
    await releasePendingChatDeviceCommand(api);
    expect(api.chatDeviceCalls).toHaveLength(calls);
  });

  it("offline, then online signed in as another user (a coach, who never registers): still released", async () => {
    signedInAs(A);
    await registerChatDeviceCommand(api, A, PHONE);
    api.chatDeviceResults.release.push(fail(err()));
    await releaseChatDeviceOnSignOutCommand(api, A, granted);
    signedInAs(B);
    await releasePendingChatDeviceCommand(api);
    expect(api.chatDeviceHolders.size).toBe(0);
    expect(store.value).toBeNull();
  });

  it("keeps the record on rate limits, timeouts and server errors; drops it on a final refusal", async () => {
    store.value = PHONE.token;
    for (const status of [429, 408, 502, 503]) {
      api.chatDeviceResults.release.push(fail(err(status)));
      await releasePendingChatDeviceCommand(api);
      expect(store.value).toBe(PHONE.token);
    }
    api.chatDeviceResults.release.push(fail(err(422)));
    await releasePendingChatDeviceCommand(api);
    expect(store.value).toBeNull();
  });

  it("a release is queued behind the next registration's turn, never after it", async () => {
    signedInAs(A);
    await registerChatDeviceCommand(api, A, PHONE);
    // A signs out and B signs in at once: both queued, release first.
    let releaseServer!: () => void;
    const release = api.releaseChatDevice.bind(api);
    api.releaseChatDevice = (token) =>
      new Promise((r) => {
        releaseServer = () => r(release(token));
      });
    const signOut = releaseChatDeviceOnSignOutCommand(api, A, granted);
    signedInAs(B);
    const signIn = registerChatDeviceCommand(api, B, PHONE);
    await new Promise((r) => setTimeout(r, 0));
    // The release is in flight; B's registration waits its turn.
    expect(api.chatDeviceCalls.map((c) => c.op)).toEqual(["register"]);
    expect(releaseServer).toBeDefined();
    releaseServer();
    await Promise.all([signOut, signIn]);
    expect(api.chatDeviceCalls.map((c) => c.op)).toEqual([
      "register",
      "release",
      "register",
    ]);
    expect(api.chatDeviceHolders.get(PHONE.token)).toBe(B);
    expect(store.value).toBeNull();
  });

  it("does nothing once another account registered this phone", async () => {
    signedInAs(B);
    await registerChatDeviceCommand(api, B, PHONE);
    await releaseChatDeviceOnSignOutCommand(api, A, granted);
    expect(api.chatDeviceHolders.get(PHONE.token)).toBe(B);
    expect(store.value).toBeNull();
  });

  it("looks the token up when this launch registered nothing; none without permission", async () => {
    api.chatDeviceHolders.set(PHONE.token, A);
    await releaseChatDeviceOnSignOutCommand(api, A, granted);
    expect(api.chatDeviceHolders.size).toBe(0);

    await releaseChatDeviceOnSignOutCommand(api, A, {
      ...granted,
      getPermissionStatus: async () => "denied",
    });
    expect(api.chatDeviceCalls.filter((c) => c.op === "release")).toHaveLength(
      1,
    );
    expect(store.value).toBeNull();
  });

  describe("after a cold start (registered on an earlier launch)", () => {
    const hanging: PushTokenSource = {
      getPermissionStatus: async () => "granted",
      getNativePushToken: () => new Promise(() => undefined),
    };

    /** A registered on an earlier run; this launch registered nothing. */
    const coldStart = async () => {
      signedInAs(A);
      await registerChatDeviceCommand(api, A, PHONE);
      resetChatDevicesForTests(store);
      expect(registeredChatDeviceToken(A)).toBeNull();
    };

    it("offline sign-out writes the release record from the stored token, with no native call", async () => {
      await coldStart();
      const native = jest.fn(hanging.getNativePushToken);
      const permission = jest.fn(hanging.getPermissionStatus);
      api.chatDeviceResults.release.push(fail(err()));
      await releaseChatDeviceOnSignOutCommand(api, A, {
        getNativePushToken: native,
        getPermissionStatus: permission,
      });
      expect(store.value).toBe(PHONE.token);
      expect(store.registered).toBeNull();
      expect(native).not.toHaveBeenCalled();
      expect(permission).not.toHaveBeenCalled();

      // Back online: released.
      await releasePendingChatDeviceCommand(api);
      expect(api.chatDeviceHolders.size).toBe(0);
      expect(store.value).toBeNull();
    });

    it("permission revoked since: the record is still written", async () => {
      await coldStart();
      api.chatDeviceResults.release.push(fail(err()));
      await releaseChatDeviceOnSignOutCommand(api, A, {
        ...granted,
        getPermissionStatus: async () => "denied",
      });
      expect(store.value).toBe(PHONE.token);
    });

    it("a stale stored registration from another account is released, even offline", async () => {
      // A registered on an earlier launch; A's session then ended with the
      // app closed (token revoked), so A's sign-out never ran here.
      await coldStart();
      // B signs in on this launch but never registers (a coach, or a refused
      // registration), then signs out offline.
      signedInAs(B);
      const native = jest.fn(hanging.getNativePushToken);
      api.chatDeviceResults.release.push(fail(err()));
      await releaseChatDeviceOnSignOutCommand(api, B, {
        ...hanging,
        getNativePushToken: native,
      });
      expect(native).not.toHaveBeenCalled();
      expect(store.value).toBe(PHONE.token);
      expect(store.registered).toBeNull();

      // Back online: A no longer holds the phone.
      await releasePendingChatDeviceCommand(api);
      expect(api.chatDeviceHolders.size).toBe(0);
      expect(store.value).toBeNull();
    });

    it("another account registered on this launch: still left alone", async () => {
      await coldStart();
      signedInAs(B);
      await registerChatDeviceCommand(api, B, PHONE);
      await releaseChatDeviceOnSignOutCommand(api, A, granted);
      expect(api.chatDeviceHolders.get(PHONE.token)).toBe(B);
      expect(store.value).toBeNull();
      expect(store.registered).toEqual({ userId: B, token: PHONE.token });
    });
  });

  describe("nothing stored, so the phone is asked", () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it("a native call that hangs doesn't block sign-out or the next registration", async () => {
      jest.useFakeTimers();
      const signOut = releaseChatDeviceOnSignOutCommand(api, A, {
        getPermissionStatus: async () => "granted",
        getNativePushToken: () => new Promise(() => undefined),
      });
      signedInAs(B);
      const signIn = registerChatDeviceCommand(api, B, PHONE);
      await jest.advanceTimersByTimeAsync(NATIVE_TOKEN_LOOKUP_MS);
      await expect(signOut).resolves.toBeUndefined();
      await expect(signIn).resolves.toBe(true);
      expect(api.chatDeviceHolders.get(PHONE.token)).toBe(B);
    });

    it("a native call that throws is treated as no token", async () => {
      await releaseChatDeviceOnSignOutCommand(api, A, {
        getPermissionStatus: async () => "granted",
        getNativePushToken: async () => {
          throw new Error("native");
        },
      });
      expect(store.value).toBeNull();
      expect(api.chatDeviceCalls).toEqual([]);
    });
  });

  it("a thrown call never breaks the line", async () => {
    api.releaseChatDevice = jest.fn(async () => {
      throw new Error("boom");
    });
    store.value = PHONE.token;
    await expect(releasePendingChatDeviceCommand(api)).rejects.toThrow("boom");
    signedInAs(A);
    expect(await registerChatDeviceCommand(api, A, PHONE)).toBe(true);
  });
});

describe("releaseStaleChatDeviceCommand", () => {
  /** A registered on an earlier run; their session then ended unseen. */
  const staleFromA = async () => {
    signedInAs(A);
    await registerChatDeviceCommand(api, A, PHONE);
    resetChatDevicesForTests(store);
  };

  it("someone else signed in (a coach, or an athlete who never registers): released at session start", async () => {
    await staleFromA();
    signedInAs(B);
    await releaseStaleChatDeviceCommand(api, B);
    expect(api.chatDeviceHolders.size).toBe(0);
    expect(store.registered).toBeNull();
    expect(store.value).toBeNull();
  });

  it("nobody signed in: released too", async () => {
    await staleFromA();
    await releaseStaleChatDeviceCommand(api, null);
    expect(api.chatDeviceHolders.size).toBe(0);
    expect(store.registered).toBeNull();
  });

  it("offline: the release record stays for the next try", async () => {
    await staleFromA();
    api.chatDeviceResults.release.push(fail(err()));
    await releaseStaleChatDeviceCommand(api, null);
    expect(store.value).toBe(PHONE.token);
    expect(store.registered).toBeNull();
    await releasePendingChatDeviceCommand(api);
    expect(api.chatDeviceHolders.size).toBe(0);
    expect(store.value).toBeNull();
  });

  it("the stored registration is the signed-in user's own: left alone", async () => {
    await staleFromA();
    await releaseStaleChatDeviceCommand(api, A);
    expect(api.chatDeviceHolders.get(PHONE.token)).toBe(A);
    expect(store.registered).toEqual({ userId: A, token: PHONE.token });
    expect(api.chatDeviceCalls.filter((c) => c.op === "release")).toEqual([]);
  });

  it("this launch registered: the sign-out path owns it, so nothing changes", async () => {
    signedInAs(B);
    await registerChatDeviceCommand(api, B, PHONE);
    await releaseStaleChatDeviceCommand(api, A);
    await releaseStaleChatDeviceCommand(api, null);
    expect(api.chatDeviceHolders.get(PHONE.token)).toBe(B);
    expect(store.registered).toEqual({ userId: B, token: PHONE.token });
  });

  it("nothing stored: does nothing", async () => {
    await releaseStaleChatDeviceCommand(api, B);
    expect(api.chatDeviceCalls).toEqual([]);
  });
});

describe("asyncStorageChatReleaseStore", () => {
  const storage = AsyncStorage as jest.Mocked<typeof AsyncStorage>;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("keeps only the token under one device-global key", async () => {
    await asyncStorageChatReleaseStore.set("t1");
    expect(storage.setItem).toHaveBeenCalledWith(
      CHAT_RELEASE_STORAGE_KEY,
      "t1",
    );
    storage.getItem.mockResolvedValueOnce("t1");
    expect(await asyncStorageChatReleaseStore.get()).toBe("t1");
    storage.getItem.mockResolvedValueOnce("");
    expect(await asyncStorageChatReleaseStore.get()).toBeNull();
  });

  it("clears only the same token", async () => {
    storage.getItem.mockResolvedValueOnce("t2");
    await asyncStorageChatReleaseStore.clear("t1");
    expect(storage.removeItem).not.toHaveBeenCalled();
    storage.getItem.mockResolvedValueOnce("t1");
    await asyncStorageChatReleaseStore.clear("t1");
    expect(storage.removeItem).toHaveBeenCalledWith(CHAT_RELEASE_STORAGE_KEY);
  });

  it("keeps the registered device under its own key, cleared only for the same token", async () => {
    await asyncStorageChatReleaseStore.setRegistered({
      userId: A,
      token: "t1",
    });
    const json = JSON.stringify({ userId: A, token: "t1" });
    expect(storage.setItem).toHaveBeenCalledWith(
      CHAT_REGISTERED_STORAGE_KEY,
      json,
    );
    storage.getItem.mockResolvedValueOnce(json);
    expect(await asyncStorageChatReleaseStore.getRegistered()).toEqual({
      userId: A,
      token: "t1",
    });
    for (const bad of [
      null,
      "",
      "not json",
      "{}",
      '{"userId":"a","token":""}',
    ]) {
      storage.getItem.mockResolvedValueOnce(bad);
      expect(await asyncStorageChatReleaseStore.getRegistered()).toBeNull();
    }
    storage.getItem.mockResolvedValueOnce(json);
    await asyncStorageChatReleaseStore.clearRegistered("t2");
    expect(storage.removeItem).not.toHaveBeenCalled();
    storage.getItem.mockResolvedValueOnce(json);
    await asyncStorageChatReleaseStore.clearRegistered("t1");
    expect(storage.removeItem).toHaveBeenCalledWith(
      CHAT_REGISTERED_STORAGE_KEY,
    );
  });

  it("never throws on storage failures", async () => {
    storage.getItem.mockRejectedValueOnce(new Error("x"));
    expect(await asyncStorageChatReleaseStore.getRegistered()).toBeNull();
    storage.setItem.mockRejectedValueOnce(new Error("x"));
    await expect(
      asyncStorageChatReleaseStore.setRegistered({ userId: A, token: "t" }),
    ).resolves.toBeUndefined();
    storage.getItem.mockRejectedValueOnce(new Error("x"));
    await expect(
      asyncStorageChatReleaseStore.clearRegistered("t"),
    ).resolves.toBeUndefined();
    storage.getItem.mockRejectedValueOnce(new Error("x"));
    expect(await asyncStorageChatReleaseStore.get()).toBeNull();
    storage.setItem.mockRejectedValueOnce(new Error("x"));
    await expect(
      asyncStorageChatReleaseStore.set("t"),
    ).resolves.toBeUndefined();
    storage.getItem.mockRejectedValueOnce(new Error("x"));
    await expect(
      asyncStorageChatReleaseStore.clear("t"),
    ).resolves.toBeUndefined();
  });
});
