import type { SupportedLocale } from "@/domain/models/mealprint";
import { IconBasket } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { ChoicePagePresenter } from "./ChoicePagePresenter";

export type FoodMarketPresenterProps = {
  markets: readonly SupportedLocale[];
  selected: SupportedLocale;
  onChoose: (market: SupportedLocale) => void;
  /** Why a choice hasn't reached the account yet, or null. */
  waiting: "offline" | "notSaved" | null;
  toast: string | null;
  onBack: () => void;
};

/** The Food market setting (PER-246), laid out like Language. */
export function FoodMarketPresenter({
  markets,
  selected,
  onChoose,
  waiting,
  toast,
  onBack,
}: FoodMarketPresenterProps) {
  const t = useT();
  const text: Record<SupportedLocale, { name: string; sub: string }> = {
    "en-GB": {
      name: t("account:foodMarket.uk"),
      sub: t("account:foodMarket.ukSub"),
    },
    "de-DE": {
      name: t("account:foodMarket.germany"),
      sub: t("account:foodMarket.germanySub"),
    },
  };
  return (
    <ChoicePagePresenter
      testID="food-market"
      title={t("account:foodMarket.title")}
      choices={markets.map((id) => ({ id, ...text[id] }))}
      selected={selected}
      onChoose={onChoose}
      warning={waiting && t(`account:foodMarket.${waiting}`)}
      icon={IconBasket}
      note={t("account:foodMarket.note")}
      footer={t("account:foodMarket.footer")}
      toast={toast}
      onBack={onBack}
    />
  );
}
