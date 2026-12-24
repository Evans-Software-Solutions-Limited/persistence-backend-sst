import { appStoreRelease } from "./appStoreRelease";
import { atLeast } from "./versions";

/**
 * The last version that installs on iOS 15.1, and what the ones after it need
 * (Expo SDK 58: `IPHONEOS_DEPLOYMENT_TARGET` in the generated project). When a
 * release raises the minimum iOS again, this needs a step for it before
 * APP_MIN_IOS_VERSION goes past the last version older phones can install.
 */
const LAST_FOR_IOS_15 = "1.3.0";
const NEXT_NEEDS_IOS = "16.4";
/** The store can go on showing the old version for a while after a release. */
const SETTLE_MS = 24 * 60 * 60 * 1000;

/**
 * The oldest app version an iPhone may run (PER-164): APP_MIN_IOS_VERSION, or
 * the version live on the App Store when that is newer. Never a version the
 * phone can't install, which would lock its owner out for good; a phone whose
 * iOS version isn't known is treated as one that can't.
 */
export async function iosMinimum(
  configured: string,
  ios: string | null,
): Promise<string> {
  const installs = (version: string) =>
    atLeast(LAST_FOR_IOS_15, version) ||
    (ios !== null && atLeast(ios, NEXT_NEEDS_IOS));
  const minimum = installs(configured) ? configured : LAST_FOR_IOS_15;
  if (ios === null || process.env.APP_MIN_IOS_FROM_APP_STORE !== "1")
    return minimum;
  const live = await appStoreRelease();
  return live &&
    Date.now() - live.releasedAt > SETTLE_MS &&
    installs(live.version) &&
    atLeast(ios, live.minimumOs) &&
    atLeast(live.version, minimum)
    ? live.version
    : minimum;
}
