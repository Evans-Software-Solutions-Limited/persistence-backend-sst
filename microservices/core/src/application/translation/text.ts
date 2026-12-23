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
