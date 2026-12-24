import { currentLanguage, t } from "@persistence/i18n";
import {
  SUBSCRIPTION_CATALOG,
  type CatalogTier,
} from "@persistence/subscription-catalog";
import type { EntitlementFeature } from "@/domain/models/entitlement";
import type { SubscriptionTierName } from "@/domain/models/subscription";
import { displayLocale, plainNumber } from "@/shared/utils/locale";
import type { SyncQueueEntry } from "@/domain/ports/storage.port";

type TextKey = Parameters<typeof t>[0];

/** "team_coach" as "Team Coach", for a value this version doesn't know. */
export function titleCase(value: string): string {
  return value
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * A plan's name. The paid plans are brand names and stay the same. The server
 * can send a plan this version of the app doesn't have: a retired one, or one
 * added later. That gets a readable name and never throws.
 */
export function planName(tier: SubscriptionTierName): string {
  if (tier === "free") return t("account:onboarding.freePlan");
  return (
    SUBSCRIPTION_CATALOG.find((plan) => plan.id === tier)?.name ??
    titleCase(tier)
  );
}

/**
 * What a plan says about itself, in the language on screen (PER-246). The
 * English is the subscription catalogue's own, and the German is the
 * website's; a test compares both, so the app and the site can't promise
 * different things.
 */
export function planLines(tier: CatalogTier): {
  tagline: string;
  features: string[];
} {
  const line = (key: string) =>
    t(
      `account:plan.lines.${tier.id}.${key}` as "account:plan.lines.free.tagline",
    );
  return {
    tagline: line("tagline"),
    features: tier.features.map((_, i) => line(`feature${i + 1}`)),
  };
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

/** The name of something a plan can lock. The server can add to these too. */
export function featureName(feature: EntitlementFeature): string {
  return Object.hasOwn(FEATURE_NAMES, feature)
    ? t(FEATURE_NAMES[feature])
    : titleCase(feature);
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
