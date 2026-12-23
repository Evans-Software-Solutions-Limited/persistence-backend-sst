import { currentLanguage, formatNumber, localeOf } from "@persistence/i18n";

/**
 * The locale to give `toLocaleString`, `toLocaleDateString` and `Intl`
 * (PER-246). English keeps what the call had before, so its output stays the
 * same: pass that locale, or nothing for the phone's own.
 */
export function displayLocale(english?: string): string | undefined {
  const language = currentLanguage();
  return language === "en" ? english : localeOf(language);
}

/** `value.toFixed(decimals)` as the language writes it: "82.5", "82,5". */
export function fixedNumber(value: number, decimals: number): string {
  const language = currentLanguage();
  const text = value.toFixed(decimals);
  return language === "en" || !Number.isFinite(value)
    ? text
    : formatNumber(Number(text), language, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
        useGrouping: false,
      });
}

/**
 * `String(value)` as the language writes it: "82.5", "82,5". Use it for the
 * text put in a number field too: `parseTypedNumber` reads it back, while
 * "1.125" from `String` is over a thousand in German.
 */
export function plainNumber(value: number): string {
  const language = currentLanguage();
  return language === "en" || !Number.isFinite(value)
    ? String(value)
    : formatNumber(value, language, {
        maximumFractionDigits: 20,
        useGrouping: false,
      });
}
