import { germanFoodsOffered } from "@persistence/i18n";
import Constants from "expo-constants";
import { getLocales } from "expo-localization";

import { preferenceGivenUp } from "@/application/commands/profile-preference-queue";
import { updateProfileCommand } from "@/application/commands/update-profile.command";
import { getProfilePageQuery } from "@/application/queries/profile-page.query";
import {
  SUPPORTED_LOCALES,
  type SupportedLocale,
  isSupportedLocale,
} from "@/domain/models/mealprint";
import type { ApiPort } from "@/domain/ports/api.port";
import type { StoragePort } from "@/domain/ports/storage.port";
import { isAutoResolvableSyncEntry } from "@/domain/ports/sync.types";

/**
 * The food market (PER-246): whose foods search and Mealprint use. The account
 * holds it, and the server reads it. Not the app's language.
 */

/** What the server uses for an account that has none. */
export const DEFAULT_MARKET: SupportedLocale = "en-GB";

/** Only the UK in production until the German foods are loaded there. */
export function marketsOffered(): readonly SupportedLocale[] {
  const variant = Constants.expoConfig?.extra?.appVariant;
  return germanFoodsOffered(variant !== "staging" && variant !== "development")
    ? SUPPORTED_LOCALES
    : [DEFAULT_MARKET];
}

/** The market for the phone's region, for an account that has none. */
export function phoneMarket(): SupportedLocale {
  const german = getLocales()[0]?.regionCode === "DE";
  return german && marketsOffered().includes("de-DE")
    ? "de-DE"
    : DEFAULT_MARKET;
}

/** The account's market as this phone knows it, unsent choices included. */
export function savedMarket(
  storage: StoragePort,
  userId: string,
): SupportedLocale | null | undefined {
  return getProfilePageQuery(storage, userId).payload?.profile.nutritionMarket;
}

/** The market a queued profile change carries, or null. */
function marketIn(payload: string): SupportedLocale | null {
  try {
    const market: unknown = JSON.parse(payload)?.nutritionMarket;
    return isSupportedLocale(market) ? market : null;
  } catch {
    return null;
  }
}

/** The market changes the account doesn't have, oldest first. */
function unsavedChanges(storage: StoragePort, userId: string) {
  return storage
    .getQueuedEntriesForEntity("profile", userId)
    .filter((entry) => marketIn(entry.payload) !== null);
}

/** Those the app will still send by itself. */
const waitingChanges = (storage: StoragePort, userId: string) =>
  unsavedChanges(storage, userId).filter(isAutoResolvableSyncEntry);

/** The newest market change still waiting to be sent, or null. */
export function waitingMarketChange(
  storage: StoragePort,
  userId: string,
): number | null {
  return waitingChanges(storage, userId).at(-1)?.id ?? null;
}

/** Whether sending a change failed and nothing is trying it again just now. */
export function marketChangeFailed(
  storage: StoragePort,
  userId: string,
): boolean {
  const waiting = waitingChanges(storage, userId);
  return (
    waiting.some((entry) => entry.status === "failed") &&
    !waiting.some((entry) => entry.status === "in_flight")
  );
}

/**
 * Whether the app has stopped trying to send the market this phone shows. The
 * account doesn't have it, so it can be chosen again. Once the phone has read
 * the account's own market it shows that instead, and this is false.
 */
export function marketChangeGivenUp(
  storage: StoragePort,
  userId: string,
): boolean {
  return preferenceGivenUp(
    storage,
    userId,
    "nutritionMarket",
    savedMarket(storage, userId),
  );
}

/** Each person's newest choice since the app opened. */
const choices = new Map<string, { market: SupportedLocale }>();

let settingDefault: Promise<void> = Promise.resolve();
/** Resolves when no default is on its way, so a choice is always sent last. */
export const defaultMarketSettled = (): Promise<void> => settingDefault;

/**
 * Gives an account with no market the phone's: Germany for a phone set to
 * Germany (Brad, 21 Dec 2026). Any other phone saves nothing.
 *
 * It must never replace a market someone picked. So the server is asked first,
 * not this phone's copy, and the default is never queued: sent hours later, it
 * could undo a choice made on another phone. A failure is tried again next time.
 */
export function saveDefaultMarket(deps: {
  api: ApiPort;
  storage: StoragePort;
  userId: string;
  /** False once this account is no longer the one signed in. */
  isCurrent: () => boolean;
}): Promise<void> {
  const market = phoneMarket();
  if (market === DEFAULT_MARKET) return Promise.resolve();
  const { api, storage, userId, isCurrent } = deps;
  const pickedHere = () =>
    unsavedChanges(storage, userId).length > 0 ||
    savedMarket(storage, userId) != null;
  const save = async () => {
    if (!isCurrent() || pickedHere()) return;
    const account = await api.getProfile();
    if (
      !account.ok ||
      account.value.id !== userId ||
      account.value.nutritionMarket !== null ||
      !isCurrent() ||
      pickedHere()
    )
      return;
    const before = choices.get(userId);
    const saved = await api.updateProfile({ nutritionMarket: market });
    // Picked while that was on its way: any drain may have sent the pick first,
    // and even a failed default may have arrived. Send the pick again, last.
    const picked = choices.get(userId);
    if (picked && picked !== before)
      return chooseMarket(storage, userId, picked.market);
    // A market read from the account meanwhile, perhaps this default, isn't a
    // pick made here: it is kept and never queued.
    if (!saved.ok || !isCurrent() || savedMarket(storage, userId) != null)
      return;
    const page = storage.getCachedProfilePage(userId)?.payload;
    if (page)
      storage.cacheProfilePage(userId, {
        ...page,
        profile: { ...page.profile, nutritionMarket: market },
      });
  };
  settingDefault = settingDefault.then(save).catch((err: unknown) => {
    console.warn("[foodMarket] default not saved", err);
  });
  return settingDefault;
}

/** Saves a choice on the phone and queues it for the account. */
export function chooseMarket(
  storage: StoragePort,
  userId: string,
  market: SupportedLocale,
): void {
  choices.set(userId, { market });
  updateProfileCommand({ storage, userId }, { nutritionMarket: market });
}
