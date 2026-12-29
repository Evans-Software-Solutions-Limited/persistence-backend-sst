import { t } from "@persistence/i18n";
import { router } from "expo-router";
import { AccessibilityInfo } from "react-native";
import { dayKey } from "@/domain/services/coachCalendar.service";
import { usePlanSheets, type FuelMealRef } from "@/state/plan-sheets";

/**
 * PER-266: after a log that started from quick actions, go to where the new
 * entry can be seen, and tell a screen reader what happened and where it is.
 */

// Queued, so the new screen taking focus doesn't cut it off.
function announce(text: string): void {
  AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
}

/** Fuel › Log on the day logged to, with the meal it went into in view. */
export function showLoggedFood(meal: FuelMealRef, day: string): void {
  usePlanSheets.getState().showFuelSection("log", day, meal);
  // The tab already there, closing whatever is open above it.
  router.dismissTo("/(app)/(tabs)/fuel" as never);
  announce(t("train:quickActions.foodAdded"));
}

export function showLoggedWeight(): void {
  router.navigate("/(app)/weight-history" as never);
  announce(t("train:quickActions.weightAdded"));
}

/**
 * The client's page, in place of Log weight. `onTheirPage`: the quick action
 * was used on that page, so going back returns to it rather than adding a
 * second copy.
 */
export function showLoggedClientWeight(
  client: { id: string; name?: string },
  onTheirPage: boolean,
  goBack: () => void,
): void {
  if (onTheirPage) goBack();
  else {
    router.replace({
      pathname: "/(app)/clients/[id]",
      params: {
        id: client.id,
        ...(client.name ? { name: client.name } : {}),
      },
    } as never);
  }
  announce(
    t("train:quickActions.clientWeightAdded", {
      name: client.name || t("train:quickActions.client"),
    }),
  );
}

/** The coach calendar on the session's day. `message` says what was saved. */
export function showScheduledSession(startsAt: string, message: string): void {
  router.dismissTo({
    pathname: "/(app)/(tabs)",
    params: { view: "calendar", day: dayKey(new Date(startsAt)) },
  } as never);
  announce(
    `${message.replace(/\.$/, "")}. ${t("train:quickActions.onCalendar")}`,
  );
}
