import type { Language } from "@persistence/i18n";
import type { CoachTextTranslation } from "@/domain/models/coachText";

/** One piece of a coach's text, with its translation if it has one. */
export type CoachTextPart = {
  original: string;
  translation?: CoachTextTranslation | null;
};

/** What the line under a coach's text says and offers. */
export type CoachTextLine = {
  /** Every translation shown above the line, for swapping and reporting. */
  ids: string[];
  /** Null when the language isn't one we have a name for. */
  from: Language | null;
  showsOriginal: boolean;
};

/** Some of it has a translation, so it has a line. */
export type TranslatedCoachText = {
  /** The text to show for each part, in order. */
  texts: string[];
  line: CoachTextLine;
};

/** No line: everything shows as the coach wrote it. */
export type ShownCoachText =
  | TranslatedCoachText
  | { texts: string[]; line: null };

/** The line stands for all its parts, so the first one names it. */
export const lineKey = (line: CoachTextLine): string => line.ids[0]!;

/**
 * The text to show for parts that share one line. A translation out of the
 * language on screen is ignored: the phone changed language since it was
 * saved, and the original is what the reader wants.
 */
export function shownCoachText(
  parts: readonly CoachTextPart[],
  language: Language,
  originals: ReadonlySet<string>,
): ShownCoachText {
  const usable = parts.map(({ translation: t }) =>
    t && t.sourceLanguage !== language ? t : null,
  );
  const found = usable.filter((t) => t !== null);
  const asWritten = parts.map((p) => p.original);
  if (found.length === 0) return { texts: asWritten, line: null };
  const source = found[0]!.sourceLanguage;
  const line: CoachTextLine = {
    ids: [...new Set(found.map((t) => t.id))],
    from: source === "de" || source === "en" ? source : null,
    showsOriginal: false,
  };
  line.showsOriginal = originals.has(lineKey(line));
  return {
    texts: line.showsOriginal
      ? asWritten
      : asWritten.map((text, i) => usable[i]?.text ?? text),
    line,
  };
}
