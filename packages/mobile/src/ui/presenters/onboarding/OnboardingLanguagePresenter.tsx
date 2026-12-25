import type { Language } from "@persistence/i18n";
import { Text, View } from "@tamagui/core";
import { Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SupportedLocale } from "@/domain/models/mealprint";
import { Btn, HeaderBar } from "@/ui/components/foundation";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";
import { StickyActions } from "@/ui/presenters/OnboardingPresenter";

export type OnboardingLanguagePresenterProps = {
  languages: readonly Language[];
  language: Language;
  onLanguageChange: (language: Language) => void;
  countries: readonly SupportedLocale[];
  country: SupportedLocale;
  onCountryChange: (country: SupportedLocale) => void;
  /** Why a country hasn't reached the account yet, or null. */
  waiting: "offline" | "notSaved" | null;
  onContinue: () => void;
  onSkip: () => void;
};

/** Language and country (PER-242). Each shows only with more than one to pick. */
export function OnboardingLanguagePresenter({
  languages,
  language,
  onLanguageChange,
  countries,
  country,
  onCountryChange,
  waiting,
  onContinue,
  onSkip,
}: OnboardingLanguagePresenterProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const asksLanguage = languages.length > 1;
  const asksCountry = countries.length > 1;
  const both = asksLanguage && asksCountry;
  const countryNames: Record<SupportedLocale, string> = {
    "en-GB": t("account:foodMarket.uk"),
    "de-DE": t("account:foodMarket.germany"),
  };
  const countryTitle = t("account:onboarding.country.title");
  return (
    <View flex={1} paddingTop={insets.top} testID="onboarding-language">
      <HeaderBar
        large
        titleNumberOfLines={2}
        title={
          both
            ? t("account:onboarding.languageAndCountry")
            : asksLanguage
              ? t("language.title")
              : countryTitle
        }
        trailing={
          <Btn variant="ghost" tone="primary" size="md" onPress={onSkip}>
            {t("account:onboarding.skip")}
          </Btn>
        }
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 4,
          paddingBottom: 16,
          gap: 24,
        }}
      >
        {asksLanguage ? (
          <Choices
            label={both ? t("language.title") : null}
            choices={languages.map((id) => ({ id, name: t(`language.${id}`) }))}
            selected={language}
            onChange={onLanguageChange}
          />
        ) : null}
        {asksCountry ? (
          <View gap={12}>
            <Choices
              label={both ? countryTitle : null}
              choices={countries.map((id) => ({ id, name: countryNames[id] }))}
              selected={country}
              onChange={onCountryChange}
            />
            <Text
              fontSize={12.5}
              lineHeight={18}
              color="$text2"
              paddingHorizontal={4}
            >
              {t("account:onboarding.country.note")}
            </Text>
            {waiting ? (
              <Text
                fontSize={12.5}
                lineHeight={18}
                color="$warningText"
                paddingHorizontal={4}
                testID="onboarding-country-waiting"
              >
                {t(`account:foodMarket.${waiting}`)}
              </Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
      <StickyActions>
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          onPress={onContinue}
          testID="onboarding-language-continue"
        >
          {t("account:onboarding.continue")}
        </Btn>
      </StickyActions>
    </View>
  );
}

/** One question, with the answer tiles of the nutrition and training pages. */
function Choices<Id extends string>({
  label,
  choices,
  selected,
  onChange,
}: {
  label: string | null;
  choices: readonly { id: Id; name: string }[];
  selected: Id;
  onChange: (id: Id) => void;
}) {
  const { pick } = usePalette();
  return (
    <View gap={12} accessibilityRole="radiogroup">
      {label ? (
        <Text
          fontFamily="$display"
          fontSize={17}
          fontWeight="700"
          color="$text"
          paddingHorizontal={4}
          accessibilityRole="header"
        >
          {label}
        </Text>
      ) : null}
      {choices.map(({ id, name }) => {
        const on = id === selected;
        return (
          <Pressable
            key={id}
            onPress={() => onChange(id)}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: on }}
            testID={`onboarding-choice-${id}`}
          >
            <View
              padding={16}
              borderRadius={16}
              borderWidth={on ? 2 : 1}
              borderColor={on ? "$primaryLine" : pick("$border", "$border2")}
              backgroundColor={
                on ? pick("$surface2", "$primaryDim") : "$cardRaised"
              }
              flexDirection="row"
              alignItems="center"
              gap={12}
            >
              <View
                width={20}
                height={20}
                borderRadius={10}
                borderWidth={2}
                borderColor={
                  on ? "$primaryLine" : pick("$border2", "$controlLine")
                }
                alignItems="center"
                justifyContent="center"
              >
                {on ? (
                  <View
                    width={10}
                    height={10}
                    borderRadius={5}
                    backgroundColor="$primaryLine"
                  />
                ) : null}
              </View>
              <Text
                flex={1}
                fontFamily="$display"
                fontSize={16}
                fontWeight="700"
                color="$text"
              >
                {name}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
