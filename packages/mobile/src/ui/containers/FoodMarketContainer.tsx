import { useRouter } from "expo-router";
import { useCallback } from "react";

import { DEFAULT_MARKET, marketsOffered } from "@/application/foodMarket";
import type { SupportedLocale } from "@/domain/models/mealprint";
import { useFoodMarketChoice } from "@/ui/hooks/useFoodMarketChoice";
import { useTogetherToast } from "@/ui/hooks/useTogetherToast";
import { FoodMarketPresenter } from "@/ui/presenters/FoodMarketPresenter";
import { t } from "@persistence/i18n";

/** The Country setting (PER-246): whose foods search and Mealprint use. */
export function FoodMarketContainer() {
  const router = useRouter();
  const [toast, showToast] = useTogetherToast();
  const country = useFoodMarketChoice(
    DEFAULT_MARKET,
    useCallback(
      (market: SupportedLocale) =>
        showToast(
          t(
            market === "de-DE"
              ? "account:foodMarket.switchedGermany"
              : "account:foodMarket.switchedUk",
          ),
        ),
      [showToast],
    ),
  );

  return (
    <FoodMarketPresenter
      markets={marketsOffered()}
      selected={country.selected}
      onChoose={country.choose}
      waiting={country.waiting}
      toast={toast}
      onBack={() => router.back()}
    />
  );
}
