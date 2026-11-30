import type { CoachTarget } from "@/domain/services/coachNotifications.service";
import { CLIENT_THREAD_PREFIX } from "@/application/notifications/chatPushRoute";
import { coachClientRoutes } from "../coachClients/routes";

/**
 * PER-131 part 2: where the coach's Today, Notifications and settings live,
 * and where a row's target opens (the client page, its Check-ins tab, an
 * invited client, or the client's message thread).
 */
export const coachNotificationRoutes = {
  notifications: () => ({ pathname: "/(app)/coach-notifications" }) as const,
  settings: () =>
    ({ pathname: "/(app)/coach-notifications/settings" }) as const,
};

export function routeForTarget(
  target: CoachTarget,
  back: string,
): { pathname: string; params: Record<string, string> } {
  switch (target.screen) {
    case "client":
      return {
        pathname: "/(app)/clients/[id]",
        params: target.tab
          ? { id: target.clientId, tab: target.tab }
          : { id: target.clientId },
      };
    case "invited":
      return coachClientRoutes.invited(target.profileId);
    case "thread":
      return {
        pathname: "/(app)/chat/[channelId]",
        params: {
          channelId: `${CLIENT_THREAD_PREFIX}${target.clientId}`,
          back,
        },
      };
  }
}
