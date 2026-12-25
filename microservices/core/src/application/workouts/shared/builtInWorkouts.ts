import german from "@persistence/seed/data/workouts.de.json";
import { SUPPORTED_LANGUAGES, type Language } from "@persistence/i18n";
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

/** `sent` is `stored`, as shown in any language. */
export const isBuiltInText = (
  sent: string | null,
  stored: string | null,
  createdBy: string | null,
): boolean =>
  SUPPORTED_LANGUAGES.some(
    (language) =>
      builtInText(stored, createdBy, language)?.trim() === sent?.trim(),
  );

/**
 * A built-in workout is shown in the coach's language, and an editor sends its
 * notes back that way. One they didn't touch keeps the text it is stored with:
 * a copy is never translated again, whoever reads it. `createdBy` and
 * `exercises` are those of the workout that was shown, as stored.
 */
export function storedNotes(
  createdBy: string | null,
  exercises: readonly { exerciseId: string; notes: string | null }[],
) {
  return (exerciseId: string, sent: string | null | undefined) => {
    if (!sent?.trim()) return null;
    const same = exercises.filter(
      (e) => e.notes !== null && isBuiltInText(sent, e.notes, createdBy),
    );
    // The same exercise first; one swapped in has the note of the one it replaced.
    const from = same.find((e) => e.exerciseId === exerciseId) ?? same[0];
    return from?.notes ?? sent;
  };
}
