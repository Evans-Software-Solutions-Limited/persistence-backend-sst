import { type Language, parseTypedNumber } from "@persistence/i18n";
import { useLayoutEffect, useRef } from "react";
import { plainNumber } from "@/shared/utils/locale";
import { useLanguage } from "@/ui/hooks/useT";

/**
 * For a form that keeps the text of its number fields (PER-246). When the
 * language changes while it is open, `rewrite` is called with a function that
 * writes a field's text again: "1.125" becomes "1,125", which German would
 * otherwise read as 1125. Text that isn't a complete number ("", "82,")
 * stays as typed.
 *
 * Compare such a field with `sameTypedNumber`, not by its text.
 */
export function useRewriteNumbers(
  rewrite: (again: (text: string) => string) => void,
): void {
  const language = useLanguage();
  const written = useRef<Language>(language);
  useLayoutEffect(() => {
    const from = written.current;
    if (from === language) return;
    written.current = language;
    rewrite((text) => {
      if (/[.,]\s*$/.test(text)) return text;
      const value = parseTypedNumber(text, from);
      return value === null ? text : plainNumber(value);
    });
  }, [language, rewrite]);
}
