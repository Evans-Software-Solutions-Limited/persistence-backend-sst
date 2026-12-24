import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ConfigContext, ExpoConfig } from "expo/config";
import germanAccount from "../i18n/catalogues/de/account.json";
import release from "../i18n/src/release.json";

/**
 * Per-variant overrides layered on top of `app.json`. Selecting a variant
 * lets staging/dev builds install side-by-side with production as distinct
 * apps (separate bundle id + custom scheme + isolated sandboxes), driven by
 * `APP_VARIANT` in each `eas.json` build profile's `env` block.
 *
 * All variants share the one EAS project (`slug` stays unchanged — see
 * below) so a single `extra.eas.projectId` in `app.json` covers all of them.
 */
const VARIANTS = {
  production: {
    bundleId: "com.bradleyevans96.persistence",
    name: "Persistence",
    scheme: "persistencemobile",
  },
  staging: {
    bundleId: "com.bradleyevans96.persistence.staging",
    name: "Persistence (Staging)",
    scheme: "persistencemobile-staging",
  },
  "play-testing": {
    bundleId: "com.bradleyevans96.persistence",
    name: "Persistence (Play Test)",
    scheme: "persistencemobile-play-test",
  },
  development: {
    bundleId: "com.bradleyevans96.persistence.dev",
    name: "Persistence (Dev)",
    scheme: "persistencemobile-dev",
  },
} as const;

/**
 * Firebase Android config (`google-services.json`) per variant (PER-149).
 *
 * Android delivers every push, Expo push included, through Firebase Cloud
 * Messaging, so a build without this file can never get a push token. The
 * file holds client identifiers (project number, app id, an Android API key
 * that ships inside every APK anyway), not server secrets, so it is
 * committed per variant at the paths below. One Firebase project
 * (`persistence-94007`) holds an Android app for each package (store,
 * `.staging`, `.dev`), so the three files are the same download; play-testing
 * shares the store app's package, so it shares the store app's file.
 *
 * `GOOGLE_SERVICES_JSON` (an EAS "file" environment variable, which EAS
 * exposes to the build as a file path) overrides the committed file when
 * set. Setup steps: docs/android-push-setup.md.
 */
export const GOOGLE_SERVICES_FILES: Partial<
  Record<keyof typeof VARIANTS, string>
> = {
  production: "./firebase/google-services.production.json",
  "play-testing": "./firebase/google-services.production.json",
  staging: "./firebase/google-services.staging.json",
  development: "./firebase/google-services.development.json",
};

export interface GoogleServicesResolution {
  /** Value for `android.googleServicesFile`, or undefined to leave it out. */
  file: string | undefined;
  /** Why `file` is undefined when a Firebase file was expected. */
  missing?: string;
}

/**
 * Pick the `google-services.json` for a variant. The file-existence check is
 * injected so the per-variant choice is unit-testable without real files.
 */
export function resolveGoogleServicesFile(
  variantKey: keyof typeof VARIANTS,
  env: Record<string, string | undefined>,
  fileExists: (file: string) => boolean,
): GoogleServicesResolution {
  const override = env.GOOGLE_SERVICES_JSON?.trim();
  if (override) {
    return fileExists(override)
      ? { file: override }
      : {
          file: undefined,
          missing: `GOOGLE_SERVICES_JSON points at "${override}", which does not exist.`,
        };
  }
  const committed = GOOGLE_SERVICES_FILES[variantKey];
  if (committed === undefined) return { file: undefined };
  return fileExists(committed)
    ? { file: committed }
    : {
        file: undefined,
        missing: `packages/mobile/${committed.slice(2)} is missing for the "${variantKey}" variant.`,
      };
}

/**
 * iOS App Privacy manifest (`PrivacyInfo.xcprivacy`). Expo generates the file
 * from this at prebuild — `ios/` is gitignored, so app.config.ts is the source
 * of truth. Audited against the codebase (see the Sentry/privacy PR):
 *
 *  - NSPrivacyTracking is enabled only in native builds that include the
 *    optional, consent-gated Meta attribution configuration.
 *  - NSPrivacyCollectedDataTypes — every type is Linked to the authenticated
 *    Supabase user id and NOT used for tracking; purpose is App Functionality.
 *  - NSPrivacyAccessedAPITypes — required-reason APIs for app-owned usage
 *    (AsyncStorage→UserDefaults, expo-sqlite/updates/image file access). The
 *    bundled SDKs (Expo modules, Sentry, RevenueCat, Stripe) ship their own
 *    manifests, so this covers only app-level usage. Reason codes mirror what
 *    Expo prebuild already generates.
 */
const DATA_PURPOSE_APP_FUNCTIONALITY =
  "NSPrivacyCollectedDataTypePurposeAppFunctionality";

const collectedDataType = (type: string) => ({
  NSPrivacyCollectedDataType: type,
  // Linked to the authenticated user id; never used for cross-app tracking.
  NSPrivacyCollectedDataTypeLinked: true,
  NSPrivacyCollectedDataTypeTracking: false,
  NSPrivacyCollectedDataTypePurposes: [DATA_PURPOSE_APP_FUNCTIONALITY],
});

const IOS_PRIVACY_MANIFESTS = {
  NSPrivacyTracking: false,
  NSPrivacyTrackingDomains: [],
  NSPrivacyCollectedDataTypes: [
    // Health & fitness — the core of the app.
    collectedDataType("NSPrivacyCollectedDataTypeHealth"), // HealthKit weight/body-fat, profile body metrics, measurements
    collectedDataType("NSPrivacyCollectedDataTypeFitness"), // workouts, sessions, sets/reps, nutrition/calories
    // Account / contact.
    collectedDataType("NSPrivacyCollectedDataTypeEmailAddress"), // email + Apple sign-in
    collectedDataType("NSPrivacyCollectedDataTypeName"), // profile full name / username / Apple full-name
    collectedDataType("NSPrivacyCollectedDataTypeUserID"), // Supabase user id (+ RevenueCat app user id)
    collectedDataType("NSPrivacyCollectedDataTypeDeviceID"), // Expo push token registered for notifications
    // User-generated content.
    collectedDataType("NSPrivacyCollectedDataTypePhotosorVideos"), // avatar, meal/recipe photos for AI logging
    collectedDataType("NSPrivacyCollectedDataTypeOtherUserContent"), // goal/session/coach notes, custom foods/recipes
    // Commerce.
    collectedDataType("NSPrivacyCollectedDataTypePurchaseHistory"), // RevenueCat/IAP subscription state
    // Diagnostics (Sentry).
    collectedDataType("NSPrivacyCollectedDataTypeCrashData"), // Sentry crash/error events (PII-scrubbed)
    collectedDataType("NSPrivacyCollectedDataTypePerformanceData"), // Sentry performance traces (PII-scrubbed)
  ],
  NSPrivacyAccessedAPITypes: [
    {
      NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp",
      NSPrivacyAccessedAPITypeReasons: ["C617.1", "0A2A.1", "3B52.1"],
    },
    {
      NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults",
      NSPrivacyAccessedAPITypeReasons: ["CA92.1"],
    },
    {
      NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime",
      NSPrivacyAccessedAPITypeReasons: ["35F9.1"],
    },
    {
      NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace",
      NSPrivacyAccessedAPITypeReasons: ["E174.1", "85F4.1"],
    },
  ],
};

const IOS_META_PRIVACY_MANIFESTS = {
  ...IOS_PRIVACY_MANIFESTS,
  NSPrivacyTracking: true,
  // FBSDKCoreKit 18.1.1 declares the same domain in its bundled privacy
  // manifest. Keep the app aggregate explicit so declined ATT blocks it.
  NSPrivacyTrackingDomains: ["ep1.facebook.com"],
  NSPrivacyCollectedDataTypes:
    IOS_PRIVACY_MANIFESTS.NSPrivacyCollectedDataTypes.map((entry) =>
      entry.NSPrivacyCollectedDataType === "NSPrivacyCollectedDataTypeDeviceID"
        ? {
            ...entry,
            NSPrivacyCollectedDataTypeTracking: true,
            NSPrivacyCollectedDataTypePurposes: [
              DATA_PURPOSE_APP_FUNCTIONALITY,
              "NSPrivacyCollectedDataTypePurposeThirdPartyAdvertising",
              "NSPrivacyCollectedDataTypePurposeAnalytics",
            ],
          }
        : entry,
    ),
};

/**
 * Adds the R8 keep rules in `proguard-rules.pro` to app.json's
 * `expo-build-properties` entry. They live in their own file because JSON has
 * no comments or multi-line strings.
 */
export function withProguardRules(
  plugins: NonNullable<ExpoConfig["plugins"]>,
): NonNullable<ExpoConfig["plugins"]> {
  return plugins.map((plugin) => {
    if (!Array.isArray(plugin) || plugin[0] !== "expo-build-properties") {
      return plugin;
    }
    const options = plugin[1];
    return [
      plugin[0],
      {
        ...options,
        android: {
          ...options?.android,
          extraProguardRules: readFileSync(
            path.resolve(__dirname, "proguard-rules.pro"),
            "utf8",
          ),
        },
      },
    ];
  });
}

/**
 * Expo dynamic config. Expo loads `app.json` first and hands its `expo`
 * object in as `config`, so spreading `...config` and overriding ONLY the
 * per-variant fields below preserves everything else untouched — infoPlist,
 * entitlements, plugins, extra/eas projectId, version, icons, etc.
 *
 * `APP_VARIANT` unset (local dev outside EAS, e.g. `expo start`) or unknown
 * falls back to `production` so the default experience is unchanged.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const rawVariant = process.env.APP_VARIANT ?? "production";
  const isProduction = !(rawVariant in VARIANTS) || rawVariant === "production";
  const variant = isProduction
    ? VARIANTS.production
    : VARIANTS[rawVariant as keyof typeof VARIANTS];
  // Normalised environment label — feeds Sentry's `environment` tag via
  // `extra.appVariant` (read at runtime in src/lib/sentry.ts). Unknown/unset
  // APP_VARIANT collapses to "production" to match the variant fallback above.
  const environment: "production" | "staging" | "development" = isProduction
    ? "production"
    : rawVariant === "play-testing"
      ? "staging"
      : (rawVariant as "staging" | "development");
  const variantKey: keyof typeof VARIANTS = isProduction
    ? "production"
    : (rawVariant as keyof typeof VARIANTS);
  const googleServices = resolveGoogleServicesFile(
    variantKey,
    process.env,
    (file) => existsSync(path.resolve(__dirname, file)),
  );
  if (googleServices.missing !== undefined) {
    const message = `[app.config] Android push is off for this build: ${googleServices.missing} Without google-services.json Android cannot get a push token (PER-149). See docs/android-push-setup.md.`;
    // An Android EAS build without Firebase ships an app that can never
    // receive a push, which is the bug PER-149 fixes, so that build fails
    // loudly. Every other config read (iOS builds, `expo start`,
    // `eas update`, tests) only warns, so iOS keeps building before the
    // Firebase files exist.
    if (process.env.EAS_BUILD_PLATFORM === "android") {
      throw new Error(message);
    }
    console.warn(message);
  }
  const metaAppId = process.env.EXPO_PUBLIC_META_APP_ID?.trim() ?? "";
  const metaClientToken =
    process.env.EXPO_PUBLIC_META_CLIENT_TOKEN?.trim() ?? "";
  const metaConfigured = metaAppId.length > 0 && metaClientToken.length > 0;
  const metaPlugins: NonNullable<ExpoConfig["plugins"]> = metaConfigured
    ? [
        [
          "react-native-fbsdk-next",
          {
            appID: metaAppId,
            clientToken: metaClientToken,
            displayName: "Persistence",
            scheme: `fb${metaAppId}`,
            // Consent is resolved at runtime before the SDK is initialized.
            advertiserIDCollectionEnabled: false,
            autoLogAppEventsEnabled: false,
            isAutoInitEnabled: false,
            iosUserTrackingPermission:
              "Allow Persistence to measure app installs from our advertising. Your workouts, health data and activity are never shared.",
          },
        ],
      ]
    : [];

  return {
    ...config,
    // Production keeps app.json's existing display name byte-identical — this
    // PR must not change the shipped prod label as a side-effect. Only the
    // staging/dev variants get a distinct "(Staging)"/"(Dev)" name. (Renaming
    // prod, if wanted, is a deliberate separate change to app.json's `name`.)
    name: isProduction ? (config.name ?? variant.name) : variant.name,
    // Shared across all variants — every variant builds under the one EAS
    // project.
    slug: config.slug ?? "persistence",
    scheme: variant.scheme,
    // The iPhone permission prompts in German (PER-246). They are built into the
    // app, so an over-the-air update can't add them: once German is released,
    // they arrive with the next build.
    ...(environment !== "production" || release.germanInProduction
      ? { locales: { de: { ios: { ...germanAccount.permissions } } } }
      : {}),
    ios: {
      ...config.ios,
      bundleIdentifier: variant.bundleId,
      privacyManifests: metaConfigured
        ? IOS_META_PRIVACY_MANIFESTS
        : IOS_PRIVACY_MANIFESTS,
    },
    android: {
      ...config.android,
      package: variant.bundleId,
      ...(googleServices.file !== undefined
        ? { googleServicesFile: googleServices.file }
        : {}),
    },
    // EAS Update (OTA JS updates). Shared across all variants — the single EAS
    // project (`extra.eas.projectId`) serves them all; the per-profile
    // `channel` in eas.json routes each build to its own update branch
    // (staging/production). These live here because `eas update:configure`
    // can't auto-write a dynamic `app.config.ts`. `appVersion` runtime policy
    // ties an update's compatibility to the native app version.
    updates: {
      ...config.updates,
      url: "https://u.expo.dev/255d542d-8dae-43c9-8d98-d9a3a325a470",
    },
    runtimeVersion: { policy: "appVersion" },
    plugins: [
      "./modules/together-nearby/plugin/withTogetherNearby.js",
      ...withProguardRules(config.plugins ?? []),
      ...((config.plugins ?? []).some((plugin) =>
        Array.isArray(plugin)
          ? plugin[0] === "@react-native-community/datetimepicker"
          : plugin === "@react-native-community/datetimepicker",
      )
        ? []
        : ["@react-native-community/datetimepicker"]),
      "./plugins/withTogetherLan.js",
      [
        "expo-secure-store",
        { configureAndroidBackup: true, faceIDPermission: false },
      ],
      ...metaPlugins,
    ],
    // Preserve app.json's `extra` (eas.projectId, router) and add the resolved
    // build variant so the runtime can tag Sentry's `environment` off it.
    extra: {
      ...config.extra,
      appVariant: environment,
      revenueCatIosKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? "",
      revenueCatAndroidKey:
        process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? "",
      metaConfigured,
    },
  };
};
