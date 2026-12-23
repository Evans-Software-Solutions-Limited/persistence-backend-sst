import { type Language, localeOf } from "./languages";

/**
 * Numbers, measures, money, dates and times in a person's language. Each one
 * takes the language, so the server can format for a recipient too.
 *
 * Units are not chosen here: kg or lb is the person's own setting, and the
 * unit's label comes from the caller.
 */
export function formatNumber(
  value: number,
  language: Language,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(localeOf(language), options).format(value);
}

/** A number and its unit: "82.5 kg", "82,5 kg". */
export function formatMeasure(
  value: number,
  unit: string,
  language: Language,
  options?: Intl.NumberFormatOptions,
): string {
  return `${formatNumber(value, language, options)} ${unit}`;
}

/** Money from integer minor units: 999 GBP → "£9.99", "9,99 £". */
export function formatMoney(
  minorUnits: number,
  currency: string,
  language: Language,
): string {
  return formatNumber(minorUnits / 100, language, {
    style: "currency",
    currency,
  });
}

/** A date: with day and short month, "16 Dec" and "16. Dez.". */
export function formatDate(
  date: Date,
  language: Language,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(localeOf(language), options).format(date);
}

/** A 24-hour clock time in both languages: "07:00". */
export function formatTime(
  date: Date,
  language: Language,
  timeZone?: string,
): string {
  return formatDate(date, language, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
}
