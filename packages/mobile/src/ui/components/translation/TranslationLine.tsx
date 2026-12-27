import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import type { Language } from "@persistence/i18n";

import { IconLanguage } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

export type TranslationLineState =
  | { kind: "translated"; from: Language | null; showsOriginal: boolean }
  | { kind: "failed"; asking: boolean };

/**
 * H9 (PER-246): under what a client wrote, for their coach, while the client
 * hasn't turned translation on. Nothing to press: only the client can.
 */
export function NotTranslatedLine(p: { ruled?: boolean; testID: string }) {
  const t = useT();
  return (
    <LineRow ruled={p.ruled} testID={p.testID}>
      <LineText>{t("together:chat.translation.off")}</LineText>
    </LineRow>
  );
}

function LineRow(p: { ruled?: boolean; testID: string; children: ReactNode }) {
  const { color, line } = usePalette();
  return (
    <View
      flexDirection="row"
      flexWrap="wrap"
      alignItems="center"
      columnGap={6}
      rowGap={2}
      {...(p.ruled
        ? {
            minHeight: 22,
            paddingTop: 6,
            borderTopWidth: 1,
            borderTopColor: line(0.07),
          }
        : {})}
      testID={p.testID}
    >
      <IconLanguage size={13} color={color.$text3} />
      {p.children}
    </View>
  );
}

function LineText(p: { children: string }) {
  return (
    <Text
      fontFamily="$body"
      fontWeight="500"
      fontSize={11.5}
      lineHeight={16}
      color="$text3"
    >
      {p.children}
    </Text>
  );
}

/** The quiet line under translated text (PER-246: M1, M2, M4 and M8). */
export function TranslationLine(p: {
  line: TranslationLineState;
  onToggleOriginal(): void;
  /** Only chat can ask again; coaching text is retried by the server. */
  onTryAgain?(): void;
  onOptions(): void;
  /** Inside a chat bubble, a hairline sets it apart from the message. */
  ruled?: boolean;
  testID: string;
  actionTestID: string;
}) {
  const t = useT();
  const { line } = p;
  const failed = line.kind === "failed";
  const says = failed
    ? t("together:chat.translation.failed")
    : line.showsOriginal
      ? t(`together:chat.translation.original.${line.from ?? "other"}`)
      : t(`together:chat.translation.from.${line.from ?? "other"}`);
  const action = failed
    ? t("tryAgain")
    : line.showsOriginal
      ? t("together:chat.translation.showTranslation")
      : t("together:chat.translation.showOriginal");
  const asking = failed && line.asking;
  return (
    <LineRow ruled={p.ruled} testID={p.testID}>
      <LineText>{says}</LineText>
      <Text
        fontFamily="$body"
        fontSize={11.5}
        lineHeight={16}
        color="$text3"
        opacity={0.5}
      >
        ·
      </Text>
      <Pressable
        onPress={failed ? p.onTryAgain : p.onToggleOriginal}
        disabled={asking}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityState={{ disabled: asking }}
        // Long press has no screen reader gesture of its own.
        accessibilityActions={
          failed
            ? undefined
            : [
                {
                  name: "options",
                  label: t("together:chat.translation.options"),
                },
              ]
        }
        onAccessibilityAction={
          failed
            ? undefined
            : (e) => {
                if (e.nativeEvent.actionName === "options") p.onOptions();
              }
        }
        testID={p.actionTestID}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={11.5}
          lineHeight={16}
          color="$primaryText"
          opacity={asking ? 0.5 : 1}
        >
          {action}
        </Text>
      </Pressable>
    </LineRow>
  );
}
