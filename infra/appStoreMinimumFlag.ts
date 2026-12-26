/**
 * PER-164: whether each new App Store version becomes the minimum for iPhones.
 * Production only: the App Store says nothing about the builds other stages
 * use. A version in the `app_minimum_versions` table replaces it.
 */
export function appStoreMinimumEnvironment(stage: string): {
  APP_STORE_MINIMUM: "" | "1";
} {
  return { APP_STORE_MINIMUM: stage === "production" ? "1" : "" };
}
