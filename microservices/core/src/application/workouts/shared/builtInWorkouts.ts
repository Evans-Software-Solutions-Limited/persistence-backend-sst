import german from "@persistence/seed/data/workouts.de.json";
import type { Language } from "@persistence/i18n";
import { SYSTEM_USER_ID } from "../../repositories/exerciseRepository";

const TEXT: Record<Exclude<Language, "en">, Record<string, string>> = {
  de: german.text,
};

/**
 * A name, description or note of a workout, in the reader's language when the
 * workout is one of the built-in ones (PER-246). They are matched on their
 * English text, so one edited in the database stays English until its German
 * is updated. Anyone else's workout, a copy of a built-in one included, is
 * their own words and is never changed.
 */
export function builtInText<T extends string | null>(
  text: T,
  createdBy: string | null,
  language: Language,
): T | string {
  if (
    text === null ||
    language === "en" ||
    createdBy !== SYSTEM_USER_ID ||
    !Object.hasOwn(TEXT[language], text)
  )
    return text;
  return TEXT[language][text];
}
