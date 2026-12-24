import { t } from "elysia";
import {
  type Language,
  languageToUse,
  offeredLanguages,
  SUPPORTED_LANGUAGES,
} from "@persistence/i18n";

/**
 * `?lang=` on the exercise reads (PER-246). Left out, as every app before 1.4.0
 * does, the exercises come back in English exactly as before.
 */
export const langQuery = t.Optional(
  t.Union(SUPPORTED_LANGUAGES.map((language) => t.Literal(language))),
);

/**
 * The language to answer in. English while the one asked for is still hidden on
 * this stage, so production sends no German before its release.
 */
export function exerciseLanguage(asked: Language | undefined): Language {
  return languageToUse(
    asked,
    offeredLanguages(process.env.SHOW_UNRELEASED_LANGUAGES !== "1"),
  );
}
