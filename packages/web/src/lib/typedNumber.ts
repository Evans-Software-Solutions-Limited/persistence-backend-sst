import {
  editTypedNumber as edit,
  parseTypedNumber as parse,
} from "@persistence/i18n";

/**
 * The one reading of a number someone typed (PER-246): "82,5" and "82.5" are
 * both 82.5, "1,000" is a thousand, and anything else is null. Use it for
 * every number field that isn't `type="number"`, which the browser reads.
 */
export function parseTypedNumber(text: string): number | null {
  return parse(text);
}

/** One edit to a number-valued field; see `useNumberText`. */
export function editTypedNumber(text: string) {
  return edit(text);
}
