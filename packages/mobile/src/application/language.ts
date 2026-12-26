import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  type Language,
  currentLanguage,
  isLanguage,
  languageOnOpen,
  offeredLanguages,
  setCurrentLanguage,
} from "@persistence/i18n";
import "@persistence/i18n/mobile";
import Constants from "expo-constants";
import { getLocales } from "expo-localization";

/**
 * The app's language on this phone (PER-246). The account holds the choice;
 * this keeps the last one used, so the first screen is right before sign-in
 * and offline.
 */
const STORAGE_KEY = "persistence.language";

/** Only English in production until German is released; see `release.ts`. */
export function languagesOffered(): readonly Language[] {
  const variant = Constants.expoConfig?.extra?.appVariant;
  return offeredLanguages(variant !== "staging" && variant !== "development");
}

const deviceLocales = () => getLocales().map((locale) => locale.languageTag);

/** Before the first screen: the last language used here, or the phone's. */
export async function restoreLanguage(): Promise<void> {
  const offered = languagesOffered();
  let stored: string | null = null;
  if (offered.length > 1) {
    try {
      stored = await AsyncStorage.getItem(STORAGE_KEY);
    } catch (err) {
      console.warn("[language] restore failed", err);
    }
  }
  setCurrentLanguage(
    languageOnOpen(isLanguage(stored) ? stored : null, deviceLocales(), offered)
      .use,
  );
}

/** Switches the whole app now, and remembers it for the next start. */
export function showLanguage(language: Language): void {
  if (!languagesOffered().includes(language)) return;
  setCurrentLanguage(language);
  AsyncStorage.setItem(STORAGE_KEY, language).catch((err: unknown) => {
    console.warn("[language] save failed", err);
  });
}

let pick: { userId: string; language: Language } | null = null;

export function rememberPick(userId: string, language: Language): void {
  pick = { userId, language };
}

export const pickedLanguage = (userId: string): Language | null =>
  pick?.userId === userId ? pick.language : null;

/**
 * Follows the signed-in account. Returns the language to save to it when it
 * has none yet, or null. `saved` is undefined when the server or an older
 * cache didn't say, which is not the same as none: nothing changes. `picked` is
 * the language chosen for this account since the app started.
 */
export function followAccountLanguage(
  saved: string | null | undefined,
  picked: Language | null = null,
): Language | null {
  const offered = languagesOffered();
  if (saved === undefined || offered.length < 2) return null;
  // An answer from before the pick was saved must not replace it.
  if (saved === null && picked) {
    if (picked !== currentLanguage()) showLanguage(picked);
    return picked;
  }
  const { use, save } = languageOnOpen(saved, deviceLocales(), offered);
  if (use !== currentLanguage()) showLanguage(use);
  return save ? use : null;
}
