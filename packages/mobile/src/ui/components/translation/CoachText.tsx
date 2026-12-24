import { type ReactNode, useCallback } from "react";
import { Pressable } from "react-native";
import { View } from "@tamagui/core";

import {
  type CoachTextPart,
  lineKey,
  type ShownCoachText,
  shownCoachText,
  type TranslatedCoachText,
} from "@/domain/services/coachText.service";
import { useCoachTranslations } from "@/state/coach-translations";
import { useLanguage } from "@/ui/hooks/useT";
import { TranslationLine } from "./TranslationLine";

/**
 * Which text to show for something a coach wrote, or a client for their coach: its translation, or the
 * original when there is none or the reader asked for it. For display only:
 * whatever is edited, sent or copied into a form is the original.
 */
export function useCoachText(): (
  ...parts: readonly CoachTextPart[]
) => ShownCoachText {
  const language = useLanguage();
  const originals = useCoachTranslations((s) => s.originals);
  return useCallback(
    (...parts) => shownCoachText(parts, language, originals),
    [language, originals],
  );
}

/** Holding translated text, or a screen reader's action on its line. */
export function openCoachTextOptions(
  shown: TranslatedCoachText,
  authorName: string | null,
): void {
  useCoachTranslations.getState().openOptions({
    line: shown.line,
    shown: shown.texts.filter(Boolean).join("\n"),
    authorName,
  });
}

/** M8's line on its own, for a row that handles its own long press. */
export function CoachTextLine(p: {
  shown: TranslatedCoachText;
  authorName: string | null;
}) {
  const toggleOriginal = useCoachTranslations((s) => s.toggleOriginal);
  const { line } = p.shown;
  const key = lineKey(line);
  return (
    <TranslationLine
      line={{ kind: "translated", ...line }}
      onToggleOriginal={() => toggleOriginal(line)}
      onOptions={() => openCoachTextOptions(p.shown, p.authorName)}
      testID={`coach-translation-${key}`}
      actionTestID={`coach-translation-action-${key}`}
    />
  );
}

/**
 * Text a coach or client wrote, with the line under it while it is translated. With no
 * translation this is `children` and nothing else.
 */
export function CoachText(p: {
  shown: ShownCoachText;
  authorName: string | null;
  children: ReactNode;
}) {
  const { shown, authorName } = p;
  if (!shown.line) return <>{p.children}</>;
  return (
    <View>
      {/* Not one element to a screen reader: the text inside stays as it was. */}
      <Pressable
        accessible={false}
        onLongPress={() => openCoachTextOptions(shown, authorName)}
        testID={`coach-translated-${lineKey(shown.line)}`}
      >
        {p.children}
      </Pressable>
      <View marginTop={6}>
        <CoachTextLine shown={shown} authorName={authorName} />
      </View>
    </View>
  );
}
