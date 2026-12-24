import { DEFAULT_LANGUAGE, type Language } from "./languages";
import { currentLanguage, storedText } from "./translate";

/** Lower case with underscores: a code in `error`, not a sentence. */
const CODE = /^[a-z0-9]+(_[a-z0-9]+)+$/;

const text = (value: unknown) =>
  typeof value === "string" && value !== "" ? value : undefined;

/**
 * What to show for a refused request, from `errors.json` by the server's code
 * (PER-246). Null means "show what you would have shown": the language is
 * English, which the server already writes, or the code has no text here.
 *
 * Some codes cover several messages (`not_found`). Those have one text per
 * English message in the catalogue, and `other` for the rest.
 */
export function serverErrorText(
  body: unknown,
  language: Language = currentLanguage(),
): string | null {
  if (language === DEFAULT_LANGUAGE) return null;
  const { code, error, message } = (body ?? {}) as Record<string, unknown>;
  const bare = text(error);
  const said = text(message) ?? bare;
  const key =
    text(code) ??
    (bare && CODE.test(bare) ? bare : undefined) ??
    // The sign-in check answers `{ message }` only.
    (said === "Unauthorized" ? "unauthorized" : undefined);
  if (key === undefined) return null;

  const translated = storedText(language, "errors", key);
  if (translated === undefined || typeof translated === "string")
    return translated ?? null;

  const english = storedText(DEFAULT_LANGUAGE, "errors", key);
  const variant =
    typeof english === "object"
      ? Object.keys(english).find((name) => english[name] === said)
      : undefined;
  return text(translated[variant ?? "other"]) ?? null;
}
