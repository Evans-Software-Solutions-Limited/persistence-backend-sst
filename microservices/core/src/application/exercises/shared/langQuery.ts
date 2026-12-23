import { t } from "elysia";
import { SUPPORTED_LANGUAGES } from "@persistence/i18n";

/**
 * `?lang=` on the exercise reads (PER-246). Left out, as every app before 1.4.0
 * does, the exercises come back in English exactly as before.
 */
export const langQuery = t.Optional(
  t.Union(SUPPORTED_LANGUAGES.map((language) => t.Literal(language))),
);
