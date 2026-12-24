import { type Language, currentLanguage } from "@persistence/i18n";

/**
 * The `lang` query for reads that carry exercise names (PER-246). Nothing in
 * English, which is what the server sends when no language is asked for, so
 * those requests stay exactly as they were.
 */
export const langParam = (
  language: Language = currentLanguage(),
): { lang: Language } | undefined =>
  language === "en" ? undefined : { lang: language };

/** The same as the end of an address, for a request that isn't built from params. */
export const langQuery = (): string => {
  const lang = langParam()?.lang;
  return lang ? `?lang=${lang}` : "";
};
