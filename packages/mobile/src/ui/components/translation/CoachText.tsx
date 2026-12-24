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
 * Which text to show for something a coach wrote: its translation, or the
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
  coachName: string | null,
): void {
  useCoachTranslations.getState().openOptions({
    line: shown.line,
    shown: shown.texts.filter(Boolean).join("\n"),
    coachName,
  });
}

/** M8's line on its own, for a row that handles its own long press. */
export function CoachTextLine(p: {
  shown: TranslatedCoachText;
  coachName: string | null;
}) {
  const toggleOriginal = useCoachTranslations((s) => s.toggleOriginal);
  const { line } = p.shown;
  const key = lineKey(line);
  return (
    <TranslationLine
      line={{ kind: "translated", ...line }}
      onToggleOriginal={() => toggleOriginal(line)}
      onOptions={() => openCoachTextOptions(p.shown, p.coachName)}
      testID={`coach-translation-${key}`}
      actionTestID={`coach-translation-action-${key}`}
    />
  );
}

/**
 * Text a coach wrote, with the line under it while it is translated. With no
 * translation this is `children` and nothing else.
 */
export function CoachText(p: {
  shown: ShownCoachText;
  coachName: string | null;
  children: ReactNode;
}) {
  const { shown, coachName } = p;
  if (!shown.line) return <>{p.children}</>;
  return (
    <View>
      {/* Not one element to a screen reader: the text inside stays as it was. */}
      <Pressable
        accessible={false}
        onLongPress={() => openCoachTextOptions(shown, coachName)}
        testID={`coach-translated-${lineKey(shown.line)}`}
      >
        {p.children}
      </Pressable>
      <View marginTop={6}>
        <CoachTextLine shown={shown} coachName={coachName} />
      </View>
    </View>
  );
}
