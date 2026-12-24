import { isAppVersion, isOsVersion } from "./versions";

const APP_ID = 6755091280;
const BUNDLE_ID = "com.bradleyevans96.persistence";
const LOOKUP_URL = `https://itunes.apple.com/lookup?id=${APP_ID}&country=gb`;
/** The app waits 3 seconds for the whole answer at launch. */
const TIMEOUT_MS = 800;
const KEEP_MS = 60 * 60 * 1000;
/** After a failure, so a slow Apple costs one request and not every one. */
const RETRY_MS = 5 * 60 * 1000;

export type AppStoreRelease = {
  version: string;
  /** The oldest iOS it installs on. */
  minimumOs: string;
  releasedAt: number;
};

/** Apple's answer, or null unless every part we rely on is as expected. */
export function parseLookup(body: unknown): AppStoreRelease | null {
  const results = (body as { results?: unknown } | null)?.results;
  if (!Array.isArray(results) || results.length !== 1) return null;
  const app = results[0] as Record<string, unknown> | null;
  if (app?.trackId !== APP_ID || app.bundleId !== BUNDLE_ID) return null;
  const releasedAt =
    typeof app.currentVersionReleaseDate === "string"
      ? Date.parse(app.currentVersionReleaseDate)
      : NaN;
  return isAppVersion(app.version) &&
    isOsVersion(app.minimumOsVersion) &&
    Number.isFinite(releasedAt)
    ? { version: app.version, minimumOs: app.minimumOsVersion, releasedAt }
    : null;
}

let kept: { release: AppStoreRelease | null; until: number } | null = null;

/** The version live on the App Store, or null when Apple can't say in time. */
export async function appStoreRelease(): Promise<AppStoreRelease | null> {
  if (kept && Date.now() < kept.until) return kept.release;
  let release: AppStoreRelease | null = null;
  try {
    const response = await fetch(LOOKUP_URL, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) release = parseLookup(await response.json());
  } catch {
    // Slow, down or not JSON: APP_MIN_IOS_VERSION answers alone.
  }
  if (!release) console.warn("[app-policy] No usable App Store answer");
  kept = { release, until: Date.now() + (release ? KEEP_MS : RETRY_MS) };
  return release;
}

export function forgetAppStoreRelease(): void {
  kept = null;
}
