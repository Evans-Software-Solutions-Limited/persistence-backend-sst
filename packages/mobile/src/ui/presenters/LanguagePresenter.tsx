import type { Language } from "@persistence/i18n";
import { Text, View } from "@tamagui/core";
import type { ReactNode } from "react";
import { Pressable, ScrollView } from "react-native";

import { ScreenShell } from "@/ui/components/ScreenShell";
import { IconLanguage, IconWifiOff } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { color } from "@/ui/theme/tokens";
import { TogetherToast } from "./TogetherToast";

const HAIRLINE = "rgba(255,255,255,0.08)";

export type LanguagePresenterProps = {
  languages: readonly Language[];
  selected: Language;
  onChoose: (language: Language) => void;
  /** A language was picked on this visit. */
  switched: boolean;
  offline: boolean;
  toast: string | null;
  onBack: () => void;
};

/** The Language setting (canvas L2–L4). */
export function LanguagePresenter({
  languages,
  selected,
  onChoose,
  switched,
  offline,
  toast,
  onBack,
}: LanguagePresenterProps) {
  const t = useT();
  const subs: Record<Language, string> = {
    en: t("account:language.englishSub"),
    de: t("account:language.germanSub"),
  };
  return (
    <ScreenShell
      template="pushed"
      title={t("language.title")}
      onBack={onBack}
      testID="language-screen"
    >
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 12 }}
      >
        {switched && offline ? (
          <Note
            borderColor="rgba(251,146,60,0.35)"
            icon={
              <IconWifiOff size={16} color={color.$ember} strokeWidth={1.75} />
            }
            testID="language-offline"
          >
            {t("account:language.offline")}
          </Note>
        ) : null}
        <View accessibilityRole="radiogroup">
          {languages.map((language, i) => (
            <Pressable
              key={language}
              onPress={() => onChoose(language)}
              accessibilityRole="radio"
              accessibilityState={{ checked: language === selected }}
              accessibilityLabel={`${t(`language.${language}`)}, ${subs[language]}`}
              testID={`language-${language}`}
            >
              <View
                flexDirection="row"
                alignItems="center"
                gap={12}
                paddingVertical={12}
                minHeight={52}
                borderTopWidth={i === 0 ? 0 : 1}
                borderColor={HAIRLINE}
              >
                <View flex={1} gap={2}>
                  <Text
                    fontFamily="$body"
                    fontSize={14}
                    lineHeight={18}
                    fontWeight="600"
                    color="$text"
                  >
                    {t(`language.${language}`)}
                  </Text>
                  <Text
                    fontFamily="$body"
                    fontSize={12}
                    lineHeight={17}
                    color="$text3"
                  >
                    {subs[language]}
                  </Text>
                </View>
                <Radio on={language === selected} />
              </View>
            </Pressable>
          ))}
        </View>
        <Note
          borderColor={HAIRLINE}
          icon={
            <IconLanguage size={16} color={color.$primary} strokeWidth={1.75} />
          }
        >
          {t("account:language.note")}
        </Note>
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={17}
          color="$text3"
          testID="language-footer"
        >
          {switched
            ? t("account:language.footerSwitched")
            : t("account:language.footer")}
        </Text>
      </ScrollView>
      <TogetherToast message={toast} borderHex="rgba(52,211,153,0.35)" />
    </ScreenShell>
  );
}

function Radio({ on }: { on: boolean }) {
  return (
    <View
      width={22}
      height={22}
      borderRadius={11}
      borderWidth={1.5}
      borderColor={on ? "$primary" : "$text4"}
      alignItems="center"
      justifyContent="center"
    >
      {on ? (
        <View
          width={10}
          height={10}
          borderRadius={5}
          backgroundColor="$primary"
        />
      ) : null}
    </View>
  );
}

function Note({
  icon,
  borderColor,
  children,
  testID,
}: {
  icon: ReactNode;
  borderColor: string;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View
      flexDirection="row"
      alignItems="flex-start"
      gap={10}
      padding={12}
      borderRadius={12}
      borderWidth={1}
      borderColor={borderColor}
      backgroundColor="$surface"
      testID={testID}
    >
      <View marginTop={1}>{icon}</View>
      <Text
        flex={1}
        fontFamily="$body"
        fontSize={12.5}
        lineHeight={18}
        color="$text2"
      >
        {children}
      </Text>
    </View>
  );
}
