import { currentLanguage, t } from "@persistence/i18n";
import {
  catalogTier,
  type CatalogTierId,
} from "@persistence/subscription-catalog";
import type { EntitlementFeature } from "@/domain/models/entitlement";
import type { SubscriptionTierName } from "@/domain/models/subscription";
import { displayLocale, plainNumber } from "@/shared/utils/locale";
import type { SyncQueueEntry } from "@/domain/ports/storage.port";

type TextKey = Parameters<typeof t>[0];

/** A plan's name. The paid plans are brand names and stay the same. */
export function planName(tier: SubscriptionTierName): string {
  return tier === "free"
    ? t("account:onboarding.freePlan")
    : catalogTier(tier satisfies CatalogTierId).name;
}

/** "£12.99/month", "12,99 £/Monat". */
export function pricePerMonth(price: number): string {
  return t("account:plan.price.month", { price: plainNumber(price) });
}

/** "£129.99/year", "129,99 £/Jahr". */
export function pricePerYear(price: number): string {
  return t("account:plan.price.year", { price: plainNumber(price) });
}

const FEATURE_NAMES = {
  create_workout: "account:plan.featureName.createWorkout",
  ai_workout: "account:plan.featureName.aiWorkout",
  ai_access: "account:plan.featureName.aiAccess",
  gym_buddy: "account:plan.featureName.gymBuddy",
  unlimited_exercise_library: "account:plan.featureName.library",
  trainer_clients: "account:plan.featureName.clients",
} as const satisfies Record<EntitlementFeature, TextKey>;

/** The name of something a plan can lock. */
export function featureName(feature: EntitlementFeature): string {
  return t(FEATURE_NAMES[feature]);
}

/** What the sync queue can hold, by the `entityType` it is stored under. */
const SYNC_ITEMS = {
  exercise: "account:sync.item.exercise",
  habit_config: "account:sync.item.habit",
  habit_completion: "account:sync.item.habitDone",
  meal: "account:sync.item.meal",
  meal_plan_log: "account:sync.item.mealPlan",
  measurement: "account:sync.item.measurement",
  notification: "account:sync.item.notification",
  "notification-preferences": "account:sync.item.notificationSettings",
  nutrition_entry: "account:sync.item.nutrition",
  nutrition_preferences: "account:sync.item.nutritionSettings",
  nutrition_target: "account:sync.item.nutritionTarget",
  profile: "account:sync.item.profile",
  recipe: "account:sync.item.recipe",
  session: "account:sync.item.session",
  sleep: "account:sync.item.sleep",
  workout: "account:sync.item.workout",
} as const satisfies Record<string, TextKey>;

/**
 * What a queued change was and the day it was made. The entity id can be a
 * local UUID that means nothing to the user, so it isn't shown.
 */
export function syncEntryParts(entry: SyncQueueEntry): {
  item: string;
  date: string;
} {
  const key = Object.hasOwn(SYNC_ITEMS, entry.entityType)
    ? SYNC_ITEMS[entry.entityType as keyof typeof SYNC_ITEMS]
    : undefined;
  const day = entry.createdAt.slice(0, 10);
  const language = currentLanguage();
  return {
    item: key ? t(key) : entry.entityType,
    // English keeps the plain ISO day it has always shown.
    date:
      language === "en"
        ? day
        : new Date(`${day}T00:00:00Z`).toLocaleDateString(displayLocale(), {
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          }),
  };
}
