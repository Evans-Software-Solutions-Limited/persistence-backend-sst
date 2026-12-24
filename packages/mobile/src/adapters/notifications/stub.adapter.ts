import type {
  NotificationsPort,
  NotificationError,
} from "@/domain/ports/notifications.port";
import { fail, type Result } from "@/shared/errors";
import { t } from "@persistence/i18n";

const UNAVAILABLE: NotificationError = {
  kind: "notification",
  code: "permission_denied",
  get message() {
    return t("account:notices.error.unavailable");
  },
};

/**
 * No-op notifications adapter. Replaced in milestone 09.
 */
export class StubNotificationsAdapter implements NotificationsPort {
  async requestPermissions(): Promise<
    Result<"granted" | "denied", NotificationError>
  > {
    return fail(UNAVAILABLE);
  }
  async getPermissionStatus(): Promise<
    "granted" | "denied" | "not_determined"
  > {
    return "not_determined";
  }
  async getDevicePushToken(): Promise<Result<string, NotificationError>> {
    return fail(UNAVAILABLE);
  }
  async scheduleLocalNotification() {
    return "";
  }
  async cancelLocalNotification() {}
  async setBadgeCount() {}
  addPushTokenListener() {
    return () => {};
  }
  addNotificationReceivedListener() {
    return () => {};
  }
  addNotificationResponseListener() {
    return () => {};
  }
  async getLastNotificationResponse(): Promise<null> {
    return null;
  }
}
