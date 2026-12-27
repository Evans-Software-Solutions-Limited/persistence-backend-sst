import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";

import { IconLanguage } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

function PillButton(p: {
  label: string;
  look: "filled" | "soft" | "quiet";
  onPress(): void;
  testID: string;
}) {
  const quiet = p.look === "quiet";
  const { color, pick } = usePalette();
  return (
    <Pressable onPress={p.onPress} accessibilityRole="button" testID={p.testID}>
      <View
        minHeight={44}
        paddingHorizontal={quiet ? 10 : 14}
        borderRadius={10}
        backgroundColor={
          p.look === "filled"
            ? "$primary"
            : p.look === "soft"
              ? "$primaryDim"
              : "transparent"
        }
        alignItems="center"
        justifyContent="center"
        {...(p.look === "filled"
          ? pick(
              {},
              {
                outlineWidth: 1,
                outlineColor: color.$primaryEdge,
                outlineOffset: -1,
              },
            )
          : {})}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={14}
          color={
            p.look === "filled"
              ? "$primaryInk"
              : quiet
                ? "$text2"
                : "$primaryText"
          }
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

/** The band that offers translation: in a chat (H1), or above Send (H6). */
export function TranslationPrompt(p: {
  title: string;
  body: string;
  onTurnOn(): void;
  /** Only the chat asks for an answer. */
  onNotNow?(): void;
}) {
  const t = useT();
  const { color } = usePalette();
  return (
    <View
      flexDirection="row"
      alignItems="flex-start"
      gap={12}
      paddingVertical={12}
      paddingHorizontal={16}
      borderTopWidth={1}
      borderBottomWidth={1}
      borderColor="$hairline"
      testID="translation-prompt"
    >
      <IconLanguage size={16} color={color.$primaryText} strokeWidth={1.75} />
      <View flex={1} gap={3}>
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={14}
          lineHeight={18}
          color="$text"
        >
          {p.title}
        </Text>
        <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text2">
          {p.body}
        </Text>
        <View flexDirection="row" flexWrap="wrap" gap={10} marginTop={8}>
          <PillButton
            label={t("account:translationConsent.prompt.turnOn")}
            look={p.onNotNow ? "filled" : "soft"}
            onPress={p.onTurnOn}
            testID="translation-prompt-turn-on"
          />
          {p.onNotNow ? (
            <PillButton
              label={t("account:translationConsent.prompt.notNow")}
              look="quiet"
              onPress={p.onNotNow}
              testID="translation-prompt-not-now"
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** H5: all that is left after "Not now", above the message box. */
export function TranslationOffLine(p: { onTurnOn(): void }) {
  const t = useT();
  const { color } = usePalette();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      justifyContent="center"
      gap={8}
      minHeight={44}
      paddingHorizontal={16}
      testID="translation-off-line"
    >
      <IconLanguage size={14} color={color.$text3} />
      <Text fontFamily="$body" fontSize={12.5} lineHeight={17} color="$text3">
        {t("account:translationConsent.quiet.off")}
      </Text>
      <Pressable
        onPress={p.onTurnOn}
        accessibilityRole="button"
        accessibilityLabel={t("account:translationConsent.prompt.turnOn")}
        testID="translation-off-turn-on"
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={13}
          lineHeight={17}
          color="$primaryText"
          paddingVertical={12}
          paddingHorizontal={4}
        >
          {t("account:translationConsent.quiet.turnOn")}
        </Text>
      </Pressable>
    </View>
  );
}
