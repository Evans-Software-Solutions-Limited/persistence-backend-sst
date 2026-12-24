import { marketsOffered, phoneMarket } from "@/application/foodMarket";
import { languagesOffered } from "@/application/language";
import { useFoodMarketChoice } from "@/ui/hooks/useFoodMarketChoice";
import { useLanguageChoice } from "@/ui/hooks/useLanguageChoice";
import { useLanguage } from "@/ui/hooks/useT";
import { OnboardingLanguagePresenter } from "@/ui/presenters/onboarding/OnboardingLanguagePresenter";

/**
 * The first onboarding page: language and country (PER-242). A tap is saved at
 * once, as in the settings. Continue saves nothing: what was preselected is a
 * default, and a default never replaces a choice made on another phone. The
 * root layout gives the phone's language and country to an account with none.
 */
export function OnboardingLanguageContainer({
  onContinue,
  onSkip,
}: {
  onContinue: () => void;
  onSkip: () => void;
}) {
  const language = useLanguage();
  const chooseLanguage = useLanguageChoice();
  const country = useFoodMarketChoice(phoneMarket());

  return (
    <OnboardingLanguagePresenter
      languages={languagesOffered()}
      language={language}
      onLanguageChange={chooseLanguage}
      countries={marketsOffered()}
      country={country.selected}
      onCountryChange={country.choose}
      waiting={country.waiting}
      onContinue={onContinue}
      onSkip={onSkip}
    />
  );
}
