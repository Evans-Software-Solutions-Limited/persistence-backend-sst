import {
  DEFAULT_LANGUAGE,
  type Language,
  SUPPORTED_LANGUAGES,
  isLanguage,
  languageFromLocales,
} from "./languages";
import release from "./release.json";

/**
 * Whether German is out yet (PER-246). `release.json` is the one switch: until
 * it is on, production has English only, and German shows on every other stage
 * so it can be reviewed. The app, the web and the server all ask here, and
 * `packages/mobile/app.config.ts` reads the same file for the permission
 * prompts.
 *
 * Say `production: true` whenever the stage isn't known.
 */
export function offeredLanguages(
  production: boolean,
  germanInProduction: boolean = release.germanInProduction,
): readonly Language[] {
  return production && !germanInProduction
    ? [DEFAULT_LANGUAGE]
    : SUPPORTED_LANGUAGES;
}

/**
 * Whether Germany can be picked as the food market (PER-246). Not the same
 * switch as the text: it needs the German foods loaded in production first.
 * Say `production: true` whenever the stage isn't known.
 */
export function germanFoodsOffered(
  production: boolean,
  inProduction: boolean = release.germanFoodsInProduction,
): boolean {
  return !production || inProduction;
}

/**
 * The language to write to someone in, from what their profile says. Anything
 * that isn't on offer reads as English, so a stored `de` shows no German while
 * it is hidden. Server text must use this, never `profiles.language` itself.
 */
export function languageToUse(
  saved: unknown,
  offered: readonly Language[],
): Language {
  return isLanguage(saved) && offered.includes(saved)
    ? saved
    : DEFAULT_LANGUAGE;
}

/**
 * What to do with an account's language when the app or the web opens:
 * `use` it, and `save` it when the account has none yet. Nothing is saved
 * while there is no choice of language, so switching German on later still
 * finds the account unset and follows the phone.
 */
export function languageOnOpen(
  saved: string | null | undefined,
  deviceLocales: readonly string[],
  offered: readonly Language[],
): { use: Language; save: boolean } {
  if (offered.length < 2) return { use: DEFAULT_LANGUAGE, save: false };
  if (saved != null) return { use: languageToUse(saved, offered), save: false };
  return { use: languageFromLocales(deviceLocales), save: saved === null };
}
