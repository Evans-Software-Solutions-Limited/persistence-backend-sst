import {
  currentLanguage,
  editTypedNumber as edit,
  parseTypedNumber as parse,
} from "@persistence/i18n";

/**
 * The one reading of a number someone typed (PER-246): "82,5" and "82.5" are
 * both 82.5, "1,000" is a thousand in English and one in German, and anything
 * else is null instead of a part of it. Use it for every number field; `parseFloat("82,5")` is 82.
 */
export function parseTypedNumber(text: string): number | null {
  return parse(text, currentLanguage());
}

/** For whole-number fields such as reps: "8" → 8, "8,5" → 8, "1,000" → 1000. */
export function parseTypedInteger(text: string): number | null {
  const n = parseTypedNumber(text);
  return n === null ? null : Math.trunc(n);
}

/** One edit to a number-valued field; see `useNumberText`. */
export function editTypedNumber(text: string) {
  return edit(text, currentLanguage());
}

/** Whether two field texts mean the same number: "82.40" and "82.4" do. */
export function sameTypedNumber(a: string, b: string): boolean {
  if (a === b) return true;
  const value = parseTypedNumber(a);
  return value !== null && value === parseTypedNumber(b);
}
