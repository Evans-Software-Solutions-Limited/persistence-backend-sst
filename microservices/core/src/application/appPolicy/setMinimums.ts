import { getDb } from "@persistence/db/client";
import { appMinimumVersions } from "@persistence/db/schema";
import { BUILT_IN_MINIMUM, isAppVersion } from "./versions";

/**
 * The app waits 3 seconds for the whole answer at launch, and the App Store
 * lookup may take 800 ms of it after this.
 */
const TIMEOUT_MS = 800;
const KEEP_MS = 60 * 1000;
/** After a failure, so a slow database doesn't hold up every request. */
const RETRY_MS = 10 * 1000;

/** The versions set by hand. Null: that row is blank. */
export type SetMinimums = { ios: string | null; android: string | null };

/**
 * The answer when the table has never been read. Not blank rows: those would
 * let the App Store version back in while a lower one is set to stop it.
 */
const UNREAD: SetMinimums = {
  ios: BUILT_IN_MINIMUM,
  android: BUILT_IN_MINIMUM,
};

async function read(): Promise<SetMinimums> {
  const rows = await getDb()
    .select({
      platform: appMinimumVersions.platform,
      version: appMinimumVersions.minimumVersion,
    })
    .from(appMinimumVersions);
  const set = (platform: "ios" | "android") => {
    const version = rows.find((row) => row.platform === platform)?.version;
    return isAppVersion(version) ? version : null;
  };
  return { ios: set("ios"), android: set("android") };
}

async function readInTime(): Promise<SetMinimums> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`No answer in ${TIMEOUT_MS} ms`)),
      TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([read(), tooSlow]);
  } finally {
    clearTimeout(timer);
  }
}

let kept: { minimums: SetMinimums; until: number } | null = null;

/**
 * The minimum versions set in Supabase's `app_minimum_versions` table (PER-164),
 * at most a minute old. Never throws: when the table can't be read in time, the
 * last answer still counts, and without one both are the built-in minimum.
 */
export async function setMinimums(): Promise<SetMinimums> {
  if (kept && Date.now() < kept.until) return kept.minimums;
  try {
    const minimums = await readInTime();
    kept = { minimums, until: Date.now() + KEEP_MS };
  } catch (error) {
    console.warn(
      "[app-policy] Couldn't read app_minimum_versions:",
      error instanceof Error ? error.message : "unknown error",
    );
    kept = {
      minimums: kept?.minimums ?? UNREAD,
      until: Date.now() + RETRY_MS,
    };
  }
  return kept.minimums;
}

export function forgetSetMinimums(): void {
  kept = null;
}
