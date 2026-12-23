/**
 * What callers of the translator need without importing it: nothing here can
 * reach the Claude API.
 */

/** The longest text translated, in characters. */
export const MAX_TRANSLATABLE_CHARS = 3_000;

export type TranslationFailure =
  /** The switch is off, or there is no key. */
  | "not_available"
  /** The provider failed or was too slow: trying later may work. */
  | "provider"
  /** The model declined, or its answer can't be used. */
  | "unusable";

export class TranslationError extends Error {
  readonly reason: TranslationFailure;
  readonly status: number | null;

  constructor(reason: TranslationFailure, status: number | null = null) {
    super(`translation failed: ${reason}${status ? ` (${status})` : ""}`);
    this.name = "TranslationError";
    this.reason = reason;
    this.status = status;
  }
}

const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
export const linksIn = (text: string) =>
  (text.match(LINK) ?? []).map((l) =>
    l.replace(/[.,;:!?]+$/, "").toLowerCase(),
  );

/** Whether there is anything to translate: a letter outside links and mentions. */
export function hasWords(text: string): boolean {
  return /\p{L}/u.test(text.replace(LINK, " ").replace(/[@#]\S+/g, " "));
}

const MONTHS = ["en", "de"].flatMap((language) =>
  (["long", "short"] as const).flatMap((month) => {
    const f = new Intl.DateTimeFormat(language, { month, timeZone: "UTC" });
    return Array.from({ length: 12 }, (_, m) => f.format(Date.UTC(2026, m)));
  }),
);
const DAYS = ["en", "de"].flatMap((language) =>
  (["long", "short"] as const).flatMap((weekday) => {
    const f = new Intl.DateTimeFormat(language, { weekday, timeZone: "UTC" });
    return Array.from({ length: 7 }, (_, d) => f.format(Date.UTC(2026, 0, d)));
  }),
);
const UNITS =
  "kg g mg lb lbs cm mm m km h min s kcal cal kj ml l bpm rpe rir x am pm uhr st nd rd th";
const words = (text: string) =>
  text.toLocaleLowerCase("de").match(/\p{L}+/gu) ?? [];
/** Words that say nothing on their own beside a number: "80 kg", "3. März". */
const WITH_NUMBERS = new Set(
  [...MONTHS, ...DAYS, UNITS].flatMap((text) => words(text)),
);

/**
 * A client's whole answer is only a name, a date or a number, so it reads the
 * same in both languages and isn't sent. `names` are the client's and their
 * coach's: nobody else's name can be told from a word like "Knie".
 */
export function isBareAnswer(text: string, names: readonly string[]): boolean {
  const said = words(text);
  if (/\d/.test(text)) return said.every((w) => WITH_NUMBERS.has(w));
  const known = new Set(names.flatMap(words));
  return said.length > 0 && said.every((w) => known.has(w));
}
