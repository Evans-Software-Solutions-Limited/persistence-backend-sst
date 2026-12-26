import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";

import { BottomSheet } from "@/ui/components/foundation";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";
import { QuietButton } from "../ConsentSheet";

/** H8 (PER-246): what turning translation off does, and two buttons. */
export function TurnOffTranslationSheet(p: {
  visible: boolean;
  onTurnOff(): void;
  onClose(): void;
}) {
  const t = useT();
  const { color, pick } = usePalette();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      title={t("account:translationConsent.turnOff.title")}
      height="content"
      testID="translation-off-sheet"
    >
      <View gap={14}>
        <Text fontFamily="$body" fontSize={14} lineHeight={20} color="$text2">
          {t("account:translationConsent.turnOff.body")}
        </Text>
        <View marginTop={6}>
          <Pressable
            onPress={p.onTurnOff}
            accessibilityRole="button"
            testID="translation-off-confirm"
          >
            <View
              height={52}
              borderRadius={14}
              backgroundColor="$error"
              alignItems="center"
              justifyContent="center"
              {...pick(
                {},
                {
                  outlineWidth: 1,
                  outlineColor: color.$errorEdge,
                  outlineOffset: -1,
                },
              )}
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={15}
                lineHeight={18}
                color="$ink"
              >
                {t("account:translationConsent.turnOff.confirm")}
              </Text>
            </View>
          </Pressable>
          <QuietButton onPress={p.onClose} testID="translation-off-keep">
            {t("account:translationConsent.turnOff.keep")}
          </QuietButton>
        </View>
      </View>
    </BottomSheet>
  );
}
