/**
 * Shared notification-tap route resolution for the two dispatch sites
 * (`useNotificationDeepLink` push taps + `NotificationsListContainer` row
 * taps), so route-specific priming can't drift between them.
 *
 * A train-bound tap (M17 Send-brief, a session with the coach) must land on
 * the Plan tab even when Train was last left on Library or Together, so it
 * calls `primeTrainPlan` first.
 */

import {
  resolveNotificationRoute,
  TRAIN_ROUTE,
} from "@/application/notifications/deep-link";
import { primeTrainPlan } from "./trainPlan";

export function resolveAndPrimeNotificationRoute(
  deepLink: string | null | undefined,
  notificationType?: string | null,
  relatedEntityId?: string | null,
): string {
  const route = resolveNotificationRoute(
    deepLink,
    notificationType,
    relatedEntityId,
  );
  if (route === TRAIN_ROUTE || route.startsWith(`${TRAIN_ROUTE}?`)) {
    primeTrainPlan();
  }
  return route;
}
