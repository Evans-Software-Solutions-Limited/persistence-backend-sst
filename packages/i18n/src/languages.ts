/**
 * The languages a person can choose (PER-246). `profiles.language` stores one
 * of these; its CHECK constraint lists the same values.
 */
export const SUPPORTED_LANGUAGES = ["en", "de"] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

/** Used for everyone who has not chosen a language. */
export const DEFAULT_LANGUAGE: Language = "en";

const LOCALES: Record<Language, string> = { en: "en-GB", de: "de-DE" };

/** Every language but English, which is always loaded as the fallback. */
export type OtherLanguage = Exclude<Language, "en">;
export const OTHER_LANGUAGES = SUPPORTED_LANGUAGES.filter(
  (language): language is OtherLanguage => language !== "en",
);

/** The BCP 47 locale that `Intl` formats a language with. */
export function localeOf(language: Language): string {
  return LOCALES[language];
}

export function isLanguage(value: unknown): value is Language {
  return SUPPORTED_LANGUAGES.some((l) => l === value);
}

/**
 * The language for a device's preferred locales, best first: "de-AT" → de.
 * A list with nothing we support → English.
 */
export function languageFromLocales(locales: readonly string[]): Language {
  for (const locale of locales) {
    const base = locale.toLowerCase().split(/[-_]/)[0];
    if (isLanguage(base)) return base;
  }
  return DEFAULT_LANGUAGE;
}
