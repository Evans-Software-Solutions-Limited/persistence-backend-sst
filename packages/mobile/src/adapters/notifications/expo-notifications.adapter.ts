/**
 * Production NotificationsPort adapter for Expo's local-notifications API.
 *
 * Used by `useRestTimer` (M3) to fire a "Rest complete" alert when the
 * timer reaches zero — even with the app backgrounded. Permission
 * request happens on first session start, not at app launch
 * (FRONTEND_BRIEF § Group C / EXECUTION_PLAN § 5).
 *
 * Push tokens land in 09.2: `getDevicePushToken` wraps
 * `getExpoPushTokenAsync` (the Expo push token, `ExponentPushToken[…]`, which
 * the backend Expo Push delivery layer in 09.9 / A3 targets — NOT the raw
 * native APNs/FCM token), and the listener subscriptions back the
 * push-registration + foreground-refresh flow in `usePushNotifications`.
 *
 * Spec: specs/05-active-session/requirements.md STORY-003
 *       specs/09-notifications-social/requirements.md STORY-004
 */

import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState, Platform } from "react-native";
import {
  COACH_SESSION_TYPE,
  resolveNotificationRoute,
} from "@/application/notifications/deep-link";
import { chatRouteFromPush } from "@/application/notifications/chatPushRoute";
import { runNativePermissionRequest } from "@/lib/nativePermissionQueue";
import type {
  LocalNotification,
  NotificationsPort,
  NotificationError,
  NotificationResponseInfo,
  ReceivedNotificationInfo,
} from "@/domain/ports/notifications.port";
import { fail, ok, type Result } from "@/shared/errors";
import { onLanguageChange, t } from "@persistence/i18n";

/**
 * Back-off for retrying a failed Expo token fetch after a native token
 * rotation (PER-149): 30 s, 2 min, 10 min, then only on app foreground.
 */
export const TOKEN_RETRY_DELAYS_MS: readonly number[] = [
  30_000, 120_000, 600_000,
];

/**
 * Set when this install has shown the OS notification prompt. Android 13+
 * reports `denied` (with `canAskAgain`) BEFORE the app ever asks, so the
 * status alone can't tell "never asked" from "said no"; this flag can.
 */
export const NOTIFICATION_PROMPTED_KEY = "notification_permission_prompted";

let channelReady: Promise<unknown> | null = null;
let stopRenaming: (() => void) | null = null;

/**
 * Android 8+ renders nothing without a channel, and Android 13+ shows no
 * permission prompt until the app has at least one. Created once per launch,
 * before the first prompt (and from the root layout), then renamed whenever
 * the language changes: the stored one is restored after this first runs.
 * No-op off Android.
 */
export function ensureDefaultNotificationChannel(): Promise<unknown> {
  if (Platform.OS !== "android") return Promise.resolve();
  stopRenaming ??= onLanguageChange(() => {
    channelReady = null;
    void ensureDefaultNotificationChannel();
  });
  channelReady ??= Promise.resolve()
    .then(() =>
      Notifications.setNotificationChannelAsync("default", {
        name: t("account:notices.channel"),
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#0C111A",
      }),
    )
    .catch(() => {
      // Try again on the next prompt or launch.
      channelReady = null;
    });
  return channelReady;
}

/** Test-only: forget the channel created on this "launch". */
export function resetNotificationChannelForTests(): void {
  stopRenaming?.();
  stopRenaming = null;
  channelReady = null;
}

/** Pull `data.deepLink` off a notification response, or null. */
function extractDeepLink(
  response: Notifications.NotificationResponse | null,
): string | null {
  const data = response?.notification?.request?.content?.data as
    | Record<string, unknown>
    | undefined;
  // PER-136: a message push opens its thread. Stream's APNs payload can sit
  // outside `data`, so the raw trigger payload is checked too.
  const trigger = response?.notification?.request?.trigger as
    | { payload?: unknown }
    | null
    | undefined;
  const chatRoute =
    chatRouteFromPush(data) ?? chatRouteFromPush(trigger?.payload);
  if (chatRoute) return chatRoute;
  // Tolerate both `deepLink` (handlers/spec) and `deeplink` (DB triggers).
  const deepLink = data?.deepLink ?? data?.deeplink;
  const notificationType = data?.notification_type ?? data?.type;
  if (notificationType === "friend_request")
    return resolveNotificationRoute(null, notificationType);
  // PER-144: a session push opens that session in Train › Plan.
  if (notificationType === COACH_SESSION_TYPE) {
    const sessionId = data?.sessionId;
    return resolveNotificationRoute(
      null,
      notificationType,
      typeof sessionId === "string" ? sessionId : null,
    );
  }
  return typeof deepLink === "string" ? deepLink : null;
}

/** Map an expo response to the port's `{ id, deepLink }` shape. */
function toResponseInfo(
  response: Notifications.NotificationResponse,
): NotificationResponseInfo {
  return {
    id: response.notification.request.identifier,
    deepLink: extractDeepLink(response),
  };
}

export class ExpoNotificationsAdapter implements NotificationsPort {
  /** Cached {@link NOTIFICATION_PROMPTED_KEY}; null until first read. */
  private prompted: boolean | null = null;

  private async wasPrompted(): Promise<boolean> {
    if (this.prompted === null) {
      try {
        this.prompted =
          (await AsyncStorage.getItem(NOTIFICATION_PROMPTED_KEY)) === "true";
      } catch {
        this.prompted = false;
      }
    }
    return this.prompted;
  }

  private async markPrompted(): Promise<void> {
    this.prompted = true;
    try {
      await AsyncStorage.setItem(NOTIFICATION_PROMPTED_KEY, "true");
    } catch {
      // The in-memory flag still stops a second prompt this launch.
    }
  }

  /**
   * The OS can still show its prompt and this install hasn't shown it:
   * `undetermined` (iOS, Android 12-), or Android 13+'s pre-ask `denied`
   * with `canAskAgain`.
   */
  private async askable(
    current: Notifications.NotificationPermissionsStatus,
  ): Promise<boolean> {
    if (current.status === "granted") return false;
    if (current.status === "undetermined") return true;
    return current.canAskAgain === true && !(await this.wasPrompted());
  }

  async requestPermissions(): Promise<
    Result<"granted" | "denied", NotificationError>
  > {
    try {
      const result = await runNativePermissionRequest(async () => {
        const current = await Notifications.getPermissionsAsync();
        if (!(await this.askable(current))) return current;
        await ensureDefaultNotificationChannel();
        await this.markPrompted();
        return Notifications.requestPermissionsAsync();
      });
      return ok(result.status === "granted" ? "granted" : "denied");
    } catch (err) {
      return fail({
        kind: "notification",
        code: "permission_denied",
        message:
          err instanceof Error
            ? err.message
            : t("account:notices.error.permission"),
      });
    }
  }

  async getPermissionStatus(): Promise<
    "granted" | "denied" | "not_determined"
  > {
    const result = await Notifications.getPermissionsAsync();
    if (result.status === "granted") return "granted";
    return (await this.askable(result)) ? "not_determined" : "denied";
  }

  async getDevicePushToken(): Promise<Result<string, NotificationError>> {
    try {
      // The Expo push token (`ExponentPushToken[…]`) is what the backend Expo
      // Push API send path targets. `getExpoPushTokenAsync` needs the EAS
      // project id to mint the token in a standalone build; read it from the
      // resolved app config (app.json → expo.extra.eas.projectId).
      const projectId =
        typeof Constants.expoConfig?.extra?.eas?.projectId === "string"
          ? (Constants.expoConfig.extra.eas.projectId as string)
          : undefined;
      const result = await Notifications.getExpoPushTokenAsync(
        projectId !== undefined ? { projectId } : undefined,
      );
      const token =
        typeof result.data === "string" ? result.data : String(result.data);
      return ok(token);
    } catch (err) {
      return fail({
        kind: "notification",
        code: "token_failed",
        message:
          err instanceof Error
            ? err.message
            : t("account:notices.error.expoToken"),
      });
    }
  }

  /**
   * Expo's `addPushTokenListener` hands back the raw native token (APNs on
   * iOS, FCM on Android), which the backend's Expo push path can't deliver
   * to. Registering it left junk `user_devices` rows (PER-149). So on each
   * native token event this re-fetches the Expo push token and emits that.
   *
   * Loop guard: `getExpoPushTokenAsync` calls `getDevicePushTokenAsync`,
   * which fires this same native event again. A native token is only
   * recorded as handled after its Expo fetch succeeds. While a fetch for it
   * is running, or after one failed, the echo of the same native token is
   * ignored. A failed fetch is retried on a back-off timer
   * (`TOKEN_RETRY_DELAYS_MS`, then no more timers) and whenever the app
   * comes back to the foreground, never straight from the echo, so a
   * persistent failure (offline, Expo endpoint down) can't loop. A
   * different native token cancels any pending retry and is fetched at once.
   */
  addPushTokenListener(listener: (token: string) => void): () => void {
    let active = true;
    let handledNativeToken: string | null = null;
    let inFlightNativeToken: string | null = null;
    let failedNativeToken: string | null = null;
    let retryAttempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const clearRetry = () => {
      if (retryTimer !== null) clearTimeout(retryTimer);
      retryTimer = null;
    };

    const fetchFor = (nativeToken: string): void => {
      clearRetry();
      inFlightNativeToken = nativeToken;
      failedNativeToken = null;
      void this.getDevicePushToken().then((expoToken) => {
        // A newer native token took over while this one was in flight.
        if (inFlightNativeToken !== nativeToken) return;
        inFlightNativeToken = null;
        if (!active) return;
        if (expoToken.ok) {
          handledNativeToken = nativeToken;
          retryAttempt = 0;
          listener(expoToken.value);
          return;
        }
        failedNativeToken = nativeToken;
        const delay = TOKEN_RETRY_DELAYS_MS[retryAttempt];
        retryAttempt += 1;
        if (delay !== undefined) {
          retryTimer = setTimeout(() => {
            retryTimer = null;
            if (active && failedNativeToken === nativeToken) {
              fetchFor(nativeToken);
            }
          }, delay);
        }
      });
    };

    const sub = Notifications.addPushTokenListener((token) => {
      const nativeToken =
        typeof token.data === "string" ? token.data : String(token.data);
      if (
        nativeToken === handledNativeToken ||
        nativeToken === inFlightNativeToken ||
        nativeToken === failedNativeToken
      ) {
        return;
      }
      retryAttempt = 0;
      fetchFor(nativeToken);
    });

    const appStateSub = AppState.addEventListener("change", (state) => {
      if (
        state === "active" &&
        failedNativeToken !== null &&
        inFlightNativeToken === null
      ) {
        fetchFor(failedNativeToken);
      }
    });

    return () => {
      active = false;
      clearRetry();
      sub.remove();
      appStateSub.remove();
    };
  }

  addNotificationReceivedListener(
    listener: (info?: ReceivedNotificationInfo) => void,
  ): () => void {
    const sub = Notifications.addNotificationReceivedListener(
      (notification) => {
        const data = notification.request?.content?.data;
        const type = data?.notification_type ?? data?.type;
        listener({ type: typeof type === "string" ? type : null });
      },
    );
    return () => sub.remove();
  }

  addNotificationResponseListener(
    listener: (response: NotificationResponseInfo) => void,
  ): () => void {
    const sub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        listener(toResponseInfo(response));
      },
    );
    return () => sub.remove();
  }

  async getLastNotificationResponse(): Promise<NotificationResponseInfo | null> {
    const response = await Notifications.getLastNotificationResponseAsync();
    if (!response) return null;
    return toResponseInfo(response);
  }

  /**
   * PER-136: the native APNs / FCM token, for Stream's own push (athletes).
   * Only called once notifications are allowed, so it never prompts.
   */
  async getNativePushToken(): Promise<
    Result<{ token: string; provider: "apn" | "firebase" }, NotificationError>
  > {
    try {
      const result = await Notifications.getDevicePushTokenAsync();
      const token =
        typeof result.data === "string" ? result.data : String(result.data);
      return ok({
        token,
        provider: result.type === "ios" ? "apn" : "firebase",
      });
    } catch (err) {
      return fail({
        kind: "notification",
        code: "token_failed",
        message:
          err instanceof Error
            ? err.message
            : t("account:notices.error.deviceToken"),
      });
    }
  }

  async scheduleLocalNotification(
    notification: LocalNotification,
  ): Promise<string> {
    const trigger =
      notification.triggerSeconds && notification.triggerSeconds > 0
        ? ({
            type: "timeInterval",
            seconds: notification.triggerSeconds,
            repeats: false,
          } as unknown as Notifications.NotificationTriggerInput)
        : null;

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: notification.title,
        body: notification.body,
        data: notification.data,
      },
      trigger,
    });
    return id;
  }

  async cancelLocalNotification(id: string): Promise<void> {
    await Notifications.cancelScheduledNotificationAsync(id);
  }

  async setBadgeCount(count: number): Promise<void> {
    await Notifications.setBadgeCountAsync(Math.max(0, count));
  }
}
