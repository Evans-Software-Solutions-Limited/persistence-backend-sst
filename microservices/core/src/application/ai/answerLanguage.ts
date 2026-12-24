import { DEFAULT_LANGUAGE, type Language } from "@persistence/i18n";
import { recipientLanguage } from "../notifications/text/recipientLanguage";

/**
 * The language of AI answers (PER-246): the reader's own. An English reader's
 * request is exactly what it was before there was another language, so the
 * measured English prompts still hold. `englishRequests.json` proves it.
 */

/** How the model is told each language. A new language must be added here. */
const LANGUAGE_IN_PROMPT: Record<Exclude<Language, "en">, string> = {
  de: 'German (informal "du", never "Sie")',
};

/** What a model call takes. Absent means English. */
export type AnswerLanguage = { language?: Language };

/**
 * The language of the person who will READ the answer, to spread into a model
 * call. For text a coach has written for a client, pass the client's id. Empty
 * for English, and nothing is read while English is the only language on offer.
 */
export async function answerLanguageFor(
  readerId: string,
): Promise<AnswerLanguage> {
  const language = await recipientLanguage(readerId);
  return language === DEFAULT_LANGUAGE ? {} : { language };
}

/**
 * `prompt`, asking for `fields` (the text a person reads) in `language`.
 * Everything the code checks stays as the prompt says. `extra` is for a rule
 * only one answer needs.
 */
export function answerIn(
  language: Language | undefined,
  prompt: string,
  fields: string,
  extra?: string,
): string {
  if (language === undefined || language === "en") return prompt;
  return [
    prompt,
    "",
    `ANSWER LANGUAGE: ${LANGUAGE_IN_PROMPT[language]}. Write ${fields} in this language, as a native speaker would and no longer than asked for above, even where the data is in another language.`,
    "Everything else stays exactly as described above, in English: ids, field names, fixed values, numbers, and the units g and ml.",
    ...(extra ? [extra] : []),
  ].join("\n");
}
