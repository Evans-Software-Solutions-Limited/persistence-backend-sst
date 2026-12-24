import { type ReactNode, useState } from "react";
import { useLanguage } from "@/lib/useT";
import type { TextTranslation } from "../api/types";
import { TranslationLine } from "./TranslationLine";

/** What a client wrote, and its translation if the server sent one. */
export interface TextPart {
  original: string;
  translation?: TextTranslation | null;
}

/**
 * The text to show for parts that share one line, and that line: null when
 * none is translated, and then every part is just as the client wrote it. A
 * translation out of the language on screen is ignored, as the coach reads the
 * original.
 */
export function useTranslatedText(
  parts: readonly TextPart[],
  className = "under",
): { texts: string[]; line: ReactNode } {
  const language = useLanguage();
  const [showsOriginal, setShowsOriginal] = useState(false);
  const usable = parts.map(({ translation: tr }) =>
    tr && tr.sourceLanguage !== language ? tr : null,
  );
  const first = usable.find((tr) => tr !== null);
  if (!first) return { texts: parts.map((p) => p.original), line: null };
  const from = first.sourceLanguage;
  return {
    texts: parts.map((p, i) =>
      showsOriginal ? p.original : (usable[i]?.text ?? p.original),
    ),
    line: (
      <TranslationLine
        className={className}
        line={{
          kind: "translated",
          from: from === "de" || from === "en" ? from : null,
          showsOriginal,
        }}
        onToggleOriginal={() => setShowsOriginal((on) => !on)}
      />
    ),
  };
}
