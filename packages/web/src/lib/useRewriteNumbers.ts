import { useEffect, useRef } from "react";
import { type Language, parseTypedNumber } from "@persistence/i18n";
import { plainNumber } from "./locale";
import { useLanguage } from "./useT";

/**
 * For a form that keeps typed numbers as text. When the language changes while
 * it is open, "1.125" would start to mean over a thousand, so `rewrite` is
 * called to pass each number's text through `inNewLanguage`. Text that isn't a
 * number stays as it was typed.
 */
export function useRewriteNumbers(
  rewrite: (inNewLanguage: (text: string) => string) => void,
): void {
  const language = useLanguage();
  const written = useRef<Language>(language);
  const latest = useRef(rewrite);
  useEffect(() => {
    latest.current = rewrite;
  });
  useEffect(() => {
    const from = written.current;
    if (from === language) return;
    written.current = language;
    latest.current((text) => {
      const value = parseTypedNumber(text, from);
      return value === null ? text : plainNumber(value);
    });
  }, [language]);
}
