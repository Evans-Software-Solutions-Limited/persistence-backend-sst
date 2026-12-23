import { DEFAULT_LANGUAGE, type Language } from "./languages";

const GROUP_SEPARATOR: Record<Language, "," | "."> = { en: ",", de: "." };

/** "1,000" or "12.345.678": a first group that isn't 0, then groups of three. */
const isGrouped = (text: string, separator: string) => {
  const [first = "", ...rest] = text.split(separator);
  return (
    /^[1-9]\d{0,2}$/.test(first) &&
    rest.length > 0 &&
    rest.every((group) => /^\d{3}$/.test(group))
  );
};

/**
 * A number a person typed, or null when it is blank or isn't one number.
 *
 * A comma and a point both work as the decimal mark in every language, because
 * the phone's keyboard follows the device, not the app: "82,5" and "82.5" are
 * 82.5. The one text that could mean two things is a single separator before
 * exactly three digits, and there the language decides: "1,000" is a thousand
 * in English and one in German, "1.000" the other way round.
 *
 * Unlike `parseFloat`, it never reads part of the text: "1,2,3" is null, not 1.
 */
export function parseTypedNumber(
  text: string,
  language: Language = DEFAULT_LANGUAGE,
): number | null {
  const [, sign = "", body = ""] = /^(-?)([\d.,]+)$/.exec(text.trim()) ?? [];
  if (!/\d/.test(body)) return null;

  const commas = body.split(",").length - 1;
  const points = body.split(".").length - 1;
  let plain: string;
  if (commas > 0 && points > 0) {
    // Both marks: the last one is the decimal mark, the other groups.
    const decimal = body.lastIndexOf(",") > body.lastIndexOf(".") ? "," : ".";
    const group = decimal === "," ? "." : ",";
    const [whole = "", fraction = "", ...extra] = body.split(decimal);
    if (extra.length > 0 || !isGrouped(whole, group)) return null;
    plain = `${whole.split(group).join("")}.${fraction}`;
  } else {
    const mark = commas > 0 ? "," : ".";
    const count = commas + points;
    if (count > 1 || (count === 1 && mark === GROUP_SEPARATOR[language])) {
      if (isGrouped(body, mark)) plain = body.split(mark).join("");
      else if (count > 1) return null;
      else plain = body.replace(mark, ".");
    } else {
      plain = body.replace(mark, ".");
    }
  }
  const value = Number(sign + plain);
  return Number.isFinite(value) ? value : null;
}

/**
 * One edit to a field whose value is a number: the text to show and the value
 * it means, or null when the edit should be ignored. A keystroke that breaks
 * the number ("1,2,") is ignored, a lone sign or decimal mark is the start of
 * one, and other text without digits clears the field. So the field never
 * shows a number that isn't the one saved.
 */
export function editTypedNumber(
  text: string,
  language: Language = DEFAULT_LANGUAGE,
): { text: string; value: number | null } | null {
  const value = parseTypedNumber(text, language);
  if (value !== null) return { text, value };
  if (/\d/.test(text)) return null;
  return { text: /^\s*-?[.,]?\s*$/.test(text) ? text : "", value: null };
}
