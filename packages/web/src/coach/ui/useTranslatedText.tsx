import { type ReactNode, useState } from "react";
import { useLanguage } from "@/lib/useT";
import type { TextTranslation } from "../api/types";
import { hasWords } from "../chat/chatTranslation";
import { useClientConsent } from "../translation/TranslationConsents";
import { NotTranslatedLine, TranslationLine } from "./TranslationLine";

/** What a client wrote, and its translation if the server sent one. */
export interface TextPart {
  original: string;
  translation?: TextTranslation | null;
  /** The client's own words in `original`, if any (H9). */
  typed?: string | null;
}

/**
 * The text to show for parts that share one line, and that line: null when
 * none is translated, and then every part is just as the client wrote it. A
 * translation out of the language on screen is ignored, as the coach reads the
 * original. Without the client's agreement (H9) nothing is translated, and the
 * line says so under words of theirs.
 */
export function useTranslatedText(
  parts: readonly TextPart[],
  clientId: string | null | undefined,
  className = "under",
): { texts: string[]; line: ReactNode } {
  const language = useLanguage();
  const [showsOriginal, setShowsOriginal] = useState(false);
  const consent = useClientConsent(clientId);
  const usable = parts.map(({ translation: tr }) =>
    consent === "on" && tr && tr.sourceLanguage !== language ? tr : null,
  );
  const first = usable.find((tr) => tr !== null);
  if (!first) {
    const says =
      consent === "off" && parts.some((p) => p.typed && hasWords(p.typed));
    return {
      texts: parts.map((p) => p.original),
      line: says ? <NotTranslatedLine className={className} /> : null,
    };
  }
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
