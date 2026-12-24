import { setCurrentLanguage } from "@persistence/i18n";
import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ExpoNotificationsAdapter,
  NOTIFICATION_PROMPTED_KEY,
  TOKEN_RETRY_DELAYS_MS,
  ensureDefaultNotificationChannel,
  resetNotificationChannelForTests,
} from "../expo-notifications.adapter";
import { runNativePermissionRequest } from "@/lib/nativePermissionQueue";

jest.mock("expo-notifications", () => ({
  setNotificationChannelAsync: jest.fn(async () => null),
  AndroidImportance: { MAX: 5 },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(async () => ({
    data: "ExponentPushToken[stub]",
    type: "expo",
  })),
  scheduleNotificationAsync: jest.fn(async () => "stub-notif-id"),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  setBadgeCountAsync: jest.fn(async () => true),
  addPushTokenListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({
    remove: jest.fn(),
  })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
  getDevicePushTokenAsync: jest.fn(async () => ({
    type: "ios",
    data: "apns-token",
  })),
}));
let mockProjectId: unknown = "project-id";
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: { eas: { projectId: mockProjectId } } };
    },
  },
}));

const adapter = new ExpoNotificationsAdapter();
const permission = (status: string) =>
  ({ status }) as Notifications.NotificationPermissionsStatus;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockProjectId = "project-id";
  Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
  AppState.currentState = "active";
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValue(permission("undetermined"));
  jest
    .mocked(Notifications.requestPermissionsAsync)
    .mockResolvedValue(permission("granted"));
});

afterEach(() => {
  jest.useRealTimers();
});

it("waits behind another permission request and rechecks notification permission", async () => {
  let finish!: () => void;
  const other = runNativePermissionRequest(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const result = adapter.requestPermissions();
  await jest.advanceTimersByTimeAsync(1000);
  expect(Notifications.getPermissionsAsync).not.toHaveBeenCalled();
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  finish();
  await other;
  await jest.advanceTimersByTimeAsync(300);
  await expect(result).resolves.toEqual({ ok: true, value: "granted" });
  expect(Notifications.getPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
});

it.each(["granted", "denied"])(
  "does not ask again if permission is already %s",
  async (status) => {
    jest
      .mocked(Notifications.getPermissionsAsync)
      .mockResolvedValue(permission(status));
    const result = adapter.requestPermissions();
    await jest.advanceTimersByTimeAsync(300);
    await expect(result).resolves.toEqual({ ok: true, value: status });
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  },
);

it("maps a refused native request to denied", async () => {
  jest
    .mocked(Notifications.requestPermissionsAsync)
    .mockResolvedValue(permission("denied"));
  const result = adapter.requestPermissions();
  await jest.advanceTimersByTimeAsync(300);
  await expect(result).resolves.toEqual({ ok: true, value: "denied" });
});

it("deduplicates competing notification callers using the fresh status", async () => {
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValueOnce(permission("undetermined"))
    .mockResolvedValueOnce(permission("granted"));
  const first = adapter.requestPermissions();
  const second = adapter.requestPermissions();
  await jest.advanceTimersByTimeAsync(600);
  await expect(first).resolves.toEqual({ ok: true, value: "granted" });
  await expect(second).resolves.toEqual({ ok: true, value: "granted" });
  expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
});

it.each([new Error("native failure"), "native failure"])(
  "maps native errors through the port result",
  async (error) => {
    jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockRejectedValueOnce(error);
    const result = adapter.requestPermissions();
    await jest.advanceTimersByTimeAsync(300);
    await expect(result).resolves.toEqual({
      ok: false,
      error: {
        kind: "notification",
        code: "permission_denied",
        message:
          error instanceof Error ? error.message : "Permission request failed",
      },
    });
  },
);

it.each([
  ["granted", "granted"],
  ["denied", "denied"],
  ["undetermined", "not_determined"],
])("reads %s permission as %s", async (status, expected) => {
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValue(permission(status));
  await expect(adapter.getPermissionStatus()).resolves.toBe(expected);
});

describe("Android 13+: denied before ever asking (canAskAgain)", () => {
  const preAsk = {
    status: "denied",
    canAskAgain: true,
  } as Notifications.NotificationPermissionsStatus;

  beforeEach(() => {
    Object.defineProperty(Platform, "OS", {
      value: "android",
      configurable: true,
    });
    resetNotificationChannelForTests();
    jest.mocked(AsyncStorage.getItem).mockResolvedValue(null);
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(preAsk);
  });

  it("reads as not determined and prompts, after creating the channel", async () => {
    const fresh = new ExpoNotificationsAdapter();
    await expect(fresh.getPermissionStatus()).resolves.toBe("not_determined");
    const order: string[] = [];
    jest
      .mocked(Notifications.setNotificationChannelAsync)
      .mockImplementationOnce(async () => {
        order.push("channel");
        return null;
      });
    jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockImplementationOnce(async () => {
        order.push("prompt");
        return permission("granted");
      });
    const result = fresh.requestPermissions();
    await jest.advanceTimersByTimeAsync(300);
    await expect(result).resolves.toEqual({ ok: true, value: "granted" });
    expect(order).toEqual(["channel", "prompt"]);
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      "default",
      expect.objectContaining({ name: "Default", importance: 5 }),
    );
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      NOTIFICATION_PROMPTED_KEY,
      "true",
    );
  });

  it("renames the channel when the language is restored or changed", async () => {
    await ensureDefaultNotificationChannel();
    await ensureDefaultNotificationChannel();
    const named = () =>
      jest
        .mocked(Notifications.setNotificationChannelAsync)
        .mock.calls.map(([, channel]) => channel.name);
    expect(named()).toEqual(["Default"]);
    try {
      setCurrentLanguage("de");
      await ensureDefaultNotificationChannel();
      expect(named()).toEqual(["Default", "Standard"]);
    } finally {
      setCurrentLanguage("en");
      resetNotificationChannelForTests();
    }
  });

  it("once prompted (this launch or an earlier one), a refusal is final", async () => {
    const fresh = new ExpoNotificationsAdapter();
    jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockResolvedValueOnce(preAsk);
    const first = fresh.requestPermissions();
    await jest.advanceTimersByTimeAsync(300);
    await expect(first).resolves.toEqual({ ok: true, value: "denied" });
    // Same launch: no second prompt from another caller.
    await expect(fresh.getPermissionStatus()).resolves.toBe("denied");
    const second = fresh.requestPermissions();
    await jest.advanceTimersByTimeAsync(300);
    await expect(second).resolves.toEqual({ ok: true, value: "denied" });
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);

    // Next launch: the stored flag says it was asked.
    jest.mocked(AsyncStorage.getItem).mockResolvedValue("true");
    const relaunch = new ExpoNotificationsAdapter();
    await expect(relaunch.getPermissionStatus()).resolves.toBe("denied");
  });

  it("the OS won't ask again: denied, no prompt", async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      status: "denied",
      canAskAgain: false,
    } as Notifications.NotificationPermissionsStatus);
    const fresh = new ExpoNotificationsAdapter();
    await expect(fresh.getPermissionStatus()).resolves.toBe("denied");
    const result = fresh.requestPermissions();
    await jest.advanceTimersByTimeAsync(300);
    await expect(result).resolves.toEqual({ ok: true, value: "denied" });
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("an unreadable flag counts as never asked; a failed write still stops a second prompt", async () => {
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error("io"));
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error("io"));
    const fresh = new ExpoNotificationsAdapter();
    await expect(fresh.getPermissionStatus()).resolves.toBe("not_determined");
    jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockResolvedValueOnce(preAsk);
    const result = fresh.requestPermissions();
    await jest.advanceTimersByTimeAsync(300);
    await expect(result).resolves.toEqual({ ok: true, value: "denied" });
    await expect(fresh.getPermissionStatus()).resolves.toBe("denied");
  });

  it("creates the channel once per launch, and retries after a failure", async () => {
    jest
      .mocked(Notifications.setNotificationChannelAsync)
      .mockRejectedValueOnce(new Error("no"));
    await ensureDefaultNotificationChannel();
    await ensureDefaultNotificationChannel();
    await ensureDefaultNotificationChannel();
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(2);
  });

  it("is a no-op off Android", async () => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    await ensureDefaultNotificationChannel();
    expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  });
});

it("gets the Expo push token using the configured project", async () => {
  await expect(adapter.getDevicePushToken()).resolves.toEqual({
    ok: true,
    value: "ExponentPushToken[stub]",
  });
  expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
    projectId: "project-id",
  });
});

it("on Android, gets the Expo push token with the EAS project id (PER-149)", async () => {
  Object.defineProperty(Platform, "OS", {
    value: "android",
    configurable: true,
  });
  await expect(adapter.getDevicePushToken()).resolves.toEqual({
    ok: true,
    value: "ExponentPushToken[stub]",
  });
  expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
    projectId: "project-id",
  });
});

it("on Android without Firebase config, reports token_failed instead of throwing (PER-149)", async () => {
  Object.defineProperty(Platform, "OS", {
    value: "android",
    configurable: true,
  });
  // The error a build without google-services.json raises on Android.
  const message =
    "Default FirebaseApp is not initialized in this process com.bradleyevans96.persistence. Make sure to call FirebaseApp.initializeApp(Context) first.";
  jest
    .mocked(Notifications.getExpoPushTokenAsync)
    .mockRejectedValueOnce(new Error(message));
  await expect(adapter.getDevicePushToken()).resolves.toEqual({
    ok: false,
    error: { kind: "notification", code: "token_failed", message },
  });
});

it.each([new Error("token failure"), "token failure"])(
  "maps token errors",
  async (error) => {
    jest
      .mocked(Notifications.getExpoPushTokenAsync)
      .mockRejectedValueOnce(error);
    await expect(adapter.getDevicePushToken()).resolves.toEqual({
      ok: false,
      error: {
        kind: "notification",
        code: "token_failed",
        message:
          error instanceof Error
            ? error.message
            : "Failed to get Expo push token",
      },
    });
  },
);

it("normalizes non-string push tokens", async () => {
  jest.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValueOnce({
    data: 123,
    type: "expo",
  } as unknown as Notifications.ExpoPushToken);
  await expect(adapter.getDevicePushToken()).resolves.toEqual({
    ok: true,
    value: "123",
  });
});

it.each([undefined, 0, -1, 5])(
  "schedules local notifications with delay %s",
  async (triggerSeconds) => {
    await expect(
      adapter.scheduleLocalNotification({
        title: "Rest",
        body: "Done",
        triggerSeconds,
        data: { deepLink: "/session" },
      }),
    ).resolves.toBe("stub-notif-id");
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      content: { title: "Rest", body: "Done", data: { deepLink: "/session" } },
      trigger:
        triggerSeconds && triggerSeconds > 0
          ? { type: "timeInterval", seconds: triggerSeconds, repeats: false }
          : null,
    });
  },
);

it("cancels scheduled notifications", async () => {
  await adapter.cancelLocalNotification("rest-id");
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
    "rest-id",
  );
});

it("omits malformed project IDs", async () => {
  mockProjectId = 123;
  await adapter.getDevicePushToken();
  expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith(undefined);
});
it.each([-5, 3])(
  "clamps badge count %s to a nonnegative value",
  async (count) => {
    await adapter.setBadgeCount(count);
    expect(Notifications.setBadgeCountAsync).toHaveBeenCalledWith(
      Math.max(0, count),
    );
  },
);
describe("addPushTokenListener (PER-149: never emit the raw native token)", () => {
  const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };
  const nativeCallback = () =>
    jest.mocked(Notifications.addPushTokenListener).mock.calls[0][0];

  it.each([
    ["ios", "a1b2c3d4e5f6"],
    ["android", "fcm-registration-token"],
    ["ios", 123],
  ] as const)(
    "on a %s native token event (%s), re-fetches and emits the Expo token",
    async (type, data) => {
      jest.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValueOnce({
        data: "ExponentPushToken[rotated]",
        type: "expo",
      });
      const listener = jest.fn();
      const unsubscribe = adapter.addPushTokenListener(listener);
      nativeCallback()({
        data,
        type,
      } as unknown as Notifications.DevicePushToken);
      await flush();
      expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
        projectId: "project-id",
      });
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith("ExponentPushToken[rotated]");
      expect(listener).not.toHaveBeenCalledWith(String(data));
      unsubscribe();
      expect(
        jest.mocked(Notifications.addPushTokenListener).mock.results[0].value
          .remove,
      ).toHaveBeenCalledTimes(1);
    },
  );

  it("ignores the echo of the same native token (no re-fetch loop)", async () => {
    const listener = jest.fn();
    adapter.addPushTokenListener(listener);
    const cb = nativeCallback();
    cb({ data: "native-1", type: "ios" } as Notifications.DevicePushToken);
    // The Expo token fetch re-fires the same native token.
    cb({ data: "native-1", type: "ios" } as Notifications.DevicePushToken);
    await flush();
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);

    // A genuinely rotated native token is fetched again.
    cb({ data: "native-2", type: "ios" } as Notifications.DevicePushToken);
    await flush();
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("emits nothing when the Expo token fetch fails", async () => {
    jest
      .mocked(Notifications.getExpoPushTokenAsync)
      .mockRejectedValueOnce(new Error("offline"));
    const listener = jest.fn();
    adapter.addPushTokenListener(listener);
    nativeCallback()({
      data: "native-1",
      type: "android",
    } as Notifications.DevicePushToken);
    await flush();
    expect(listener).not.toHaveBeenCalled();
  });

  it("emits nothing once unsubscribed, even if the fetch resolves later", async () => {
    const listener = jest.fn();
    const unsubscribe = adapter.addPushTokenListener(listener);
    nativeCallback()({
      data: "native-1",
      type: "ios",
    } as Notifications.DevicePushToken);
    unsubscribe();
    await flush();
    expect(listener).not.toHaveBeenCalled();
  });

  describe("failed Expo fetch after a rotation", () => {
    const fail = () =>
      jest
        .mocked(Notifications.getExpoPushTokenAsync)
        .mockRejectedValueOnce(new Error("offline"));
    const native = (data: string) =>
      nativeCallback()({ data, type: "ios" } as Notifications.DevicePushToken);
    let foreground: ((state: string) => void) | undefined;
    let appStateRemove: jest.Mock;

    beforeEach(() => {
      appStateRemove = jest.fn();
      jest
        .spyOn(AppState, "addEventListener")
        .mockImplementation((_type, handler) => {
          foreground = handler as (state: string) => void;
          return { remove: appStateRemove } as never;
        });
    });

    afterEach(() => {
      jest.mocked(AppState.addEventListener).mockRestore();
      foreground = undefined;
    });

    it("is retried after the back-off and succeeds", async () => {
      fail();
      jest.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValueOnce({
        data: "ExponentPushToken[after-retry]",
        type: "expo",
      });
      const listener = jest.fn();
      adapter.addPushTokenListener(listener);
      native("native-2");
      await flush();
      expect(listener).not.toHaveBeenCalled();

      // The native echo of the failed token does not trigger a fetch.
      native("native-2");
      await flush();
      expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(TOKEN_RETRY_DELAYS_MS[0]);
      await flush();
      expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(2);
      expect(listener).toHaveBeenCalledWith("ExponentPushToken[after-retry]");

      // Handled now: later echoes stay quiet.
      native("native-2");
      await flush();
      expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(2);
    });

    it("is retried when the app returns to the foreground", async () => {
      fail();
      const listener = jest.fn();
      adapter.addPushTokenListener(listener);
      native("native-2");
      await flush();
      expect(listener).not.toHaveBeenCalled();

      foreground?.("background");
      await flush();
      expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(1);

      foreground?.("active");
      await flush();
      expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(2);
      expect(listener).toHaveBeenCalledWith("ExponentPushToken[stub]");
    });

    it("a persistent failure does not loop: bounded timer retries, then only on foreground", async () => {
      jest
        .mocked(Notifications.getExpoPushTokenAsync)
        .mockRejectedValue(new Error("Expo endpoint down"));
      const listener = jest.fn();
      const unsubscribe = adapter.addPushTokenListener(listener);
      native("native-2");
      await flush();
      for (const delay of TOKEN_RETRY_DELAYS_MS) {
        native("native-2"); // echo after each failure: ignored
        jest.advanceTimersByTime(delay);
        await flush();
      }
      const afterTimers = TOKEN_RETRY_DELAYS_MS.length + 1;
      expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(
        afterTimers,
      );

      // No more timers, however long we wait.
      jest.advanceTimersByTime(24 * 60 * 60 * 1000);
      native("native-2");
      await flush();
      expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(
        afterTimers,
      );

      // One fetch per foreground, still no loop.
      foreground?.("active");
      await flush();
      expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(
        afterTimers + 1,
      );
      expect(listener).not.toHaveBeenCalled();

      unsubscribe();
      expect(appStateRemove).toHaveBeenCalledTimes(1);
      jest.mocked(Notifications.getExpoPushTokenAsync).mockReset();
      jest.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValue({
        data: "ExponentPushToken[stub]",
        type: "expo",
      });
    });

    it("a new native token cancels the pending retry and is fetched at once", async () => {
      fail();
      jest.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValueOnce({
        data: "ExponentPushToken[native-3]",
        type: "expo",
      });
      const listener = jest.fn();
      adapter.addPushTokenListener(listener);
      native("native-2");
      await flush();
      native("native-3");
      await flush();
      expect(listener).toHaveBeenCalledWith("ExponentPushToken[native-3]");

      jest.advanceTimersByTime(TOKEN_RETRY_DELAYS_MS[0]);
      await flush();
      expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(2);
    });

    it("ignores a stale result when a newer native token arrives mid-fetch", async () => {
      let resolveFirst: (v: Notifications.ExpoPushToken) => void = () => {};
      jest.mocked(Notifications.getExpoPushTokenAsync).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      );
      jest.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValueOnce({
        data: "ExponentPushToken[newer]",
        type: "expo",
      });
      const listener = jest.fn();
      adapter.addPushTokenListener(listener);
      native("native-2");
      native("native-3");
      await flush();
      resolveFirst({ data: "ExponentPushToken[stale]", type: "expo" });
      await flush();
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith("ExponentPushToken[newer]");
    });
  });
});
it("forwards received notifications and unsubscribes", () => {
  const listener = jest.fn();
  const unsubscribe = adapter.addNotificationReceivedListener(listener);
  const [[callback]] = jest.mocked(
    Notifications.addNotificationReceivedListener,
  ).mock.calls;
  callback({} as Notifications.Notification);
  expect(listener).toHaveBeenLastCalledWith({ type: null });
  // PER-254: a listener can act on its own type only.
  callback({
    request: { content: { data: { notification_type: "sent_workout" } } },
  } as unknown as Notifications.Notification);
  expect(listener).toHaveBeenLastCalledWith({ type: "sent_workout" });
  expect(listener).toHaveBeenCalledTimes(2);
  unsubscribe();
  expect(
    jest.mocked(Notifications.addNotificationReceivedListener).mock.results[0]
      .value.remove,
  ).toHaveBeenCalledTimes(1);
});
function response(data?: Record<string, unknown>) {
  return {
    notification: {
      request: { identifier: "notification-id", content: { data } },
    },
  } as Notifications.NotificationResponse;
}
it.each([
  [{ deepLink: "/session" }, "/session"],
  [{ deeplink: "/legacy" }, "/legacy"],
  [{ deepLink: 123 }, null],
  [undefined, null],
] as const)(
  "maps a notification response's deep link and unsubscribes",
  (data, expected) => {
    const listener = jest.fn();
    const unsubscribe = adapter.addNotificationResponseListener(listener);
    const [[callback]] = jest.mocked(
      Notifications.addNotificationResponseReceivedListener,
    ).mock.calls;
    callback(response(data));
    expect(listener).toHaveBeenCalledWith({
      id: "notification-id",
      deepLink: expected,
    });
    unsubscribe();
    expect(
      jest.mocked(Notifications.addNotificationResponseReceivedListener).mock
        .results[0].value.remove,
    ).toHaveBeenCalledTimes(1);
  },
);
it("returns null when no notification launched the app", async () => {
  await expect(adapter.getLastNotificationResponse()).resolves.toBeNull();
});
it("maps the notification that launched the app", async () => {
  jest
    .mocked(Notifications.getLastNotificationResponseAsync)
    .mockResolvedValueOnce(response({ deepLink: "/session" }));
  await expect(adapter.getLastNotificationResponse()).resolves.toEqual({
    id: "notification-id",
    deepLink: "/session",
  });
});

it.each(["notification_type", "type"])(
  "routes warm and cold legacy friend-request payloads using %s",
  async (key) => {
    const legacy = response({
      [key]: "friend_request",
      deeplink: "persistencemobile-staging://profile",
    });
    const listener = jest.fn();
    adapter.addNotificationResponseListener(listener);
    const callback = jest
      .mocked(Notifications.addNotificationResponseReceivedListener)
      .mock.calls.at(-1)![0];
    callback(legacy);
    expect(listener).toHaveBeenCalledWith({
      id: legacy.notification.request.identifier,
      deepLink: "/(app)/together/partners",
    });
    jest
      .mocked(Notifications.getLastNotificationResponseAsync)
      .mockResolvedValueOnce(legacy);
    await expect(adapter.getLastNotificationResponse()).resolves.toEqual({
      id: legacy.notification.request.identifier,
      deepLink: "/(app)/together/partners",
    });
  },
);

describe("PER-144 session pushes", () => {
  it("open the session in Train › Plan, warm and cold (killed app)", async () => {
    const push = response({
      notification_type: "coach_session",
      action: "moved",
      sessionId: "s-1",
    });
    const listener = jest.fn();
    adapter.addNotificationResponseListener(listener);
    const callback = jest
      .mocked(Notifications.addNotificationResponseReceivedListener)
      .mock.calls.at(-1)![0];
    callback(push);
    expect(listener).toHaveBeenCalledWith({
      id: push.notification.request.identifier,
      deepLink: "/(app)/(tabs)/train?sessionId=s-1",
    });
    jest
      .mocked(Notifications.getLastNotificationResponseAsync)
      .mockResolvedValueOnce(push);
    await expect(adapter.getLastNotificationResponse()).resolves.toEqual({
      id: push.notification.request.identifier,
      deepLink: "/(app)/(tabs)/train?sessionId=s-1",
    });
  });

  it("without a session id, open Train › Plan", async () => {
    jest
      .mocked(Notifications.getLastNotificationResponseAsync)
      .mockResolvedValueOnce(response({ notification_type: "coach_session" }));
    await expect(adapter.getLastNotificationResponse()).resolves.toEqual({
      id: "notification-id",
      deepLink: "/(app)/(tabs)/train",
    });
  });
});

describe("PER-136 chat pushes", () => {
  it("a Stream push opens its thread, from data or the APNs payload", async () => {
    jest
      .mocked(Notifications.getLastNotificationResponseAsync)
      .mockResolvedValueOnce(
        response({ sender: "stream.chat", channel_id: "coach-rel-1" }),
      );
    await expect(adapter.getLastNotificationResponse()).resolves.toEqual({
      id: "notification-id",
      deepLink: "/(app)/chat/coach-rel-1",
    });
    const apns = {
      notification: {
        request: {
          identifier: "n2",
          content: { data: {} },
          trigger: {
            payload: {
              stream: { sender: "stream.chat", cid: "coaching:coach-rel-2" },
            },
          },
        },
      },
    } as unknown as Notifications.NotificationResponse;
    jest
      .mocked(Notifications.getLastNotificationResponseAsync)
      .mockResolvedValueOnce(apns);
    await expect(adapter.getLastNotificationResponse()).resolves.toEqual({
      id: "n2",
      deepLink: "/(app)/chat/coach-rel-2",
    });
  });

  it("a coach's message push opens the client's thread", async () => {
    jest
      .mocked(Notifications.getLastNotificationResponseAsync)
      .mockResolvedValueOnce(
        response({
          kind: "message_received",
          clientId: "client-9",
          deepLink: "persistencemobile://clients",
        }),
      );
    await expect(adapter.getLastNotificationResponse()).resolves.toEqual({
      id: "notification-id",
      deepLink: "/(app)/chat/client-client-9",
    });
  });

  it("reads the native token for Stream (APNs or FCM)", async () => {
    await expect(adapter.getNativePushToken()).resolves.toEqual({
      ok: true,
      value: { token: "apns-token", provider: "apn" },
    });
    jest
      .mocked(Notifications.getDevicePushTokenAsync)
      .mockResolvedValueOnce({ type: "android", data: "fcm" } as never);
    await expect(adapter.getNativePushToken()).resolves.toEqual({
      ok: true,
      value: { token: "fcm", provider: "firebase" },
    });
    jest
      .mocked(Notifications.getDevicePushTokenAsync)
      .mockResolvedValueOnce({ type: "web", data: { k: 1 } } as never);
    const web = await adapter.getNativePushToken();
    expect(web.ok && web.value.provider).toBe("firebase");
    jest
      .mocked(Notifications.getDevicePushTokenAsync)
      .mockRejectedValueOnce(new Error("no token"));
    await expect(adapter.getNativePushToken()).resolves.toMatchObject({
      ok: false,
      error: { code: "token_failed", message: "no token" },
    });
    jest
      .mocked(Notifications.getDevicePushTokenAsync)
      .mockRejectedValueOnce("weird");
    await expect(adapter.getNativePushToken()).resolves.toMatchObject({
      ok: false,
      error: { message: "Failed to get the device token" },
    });
  });
});
