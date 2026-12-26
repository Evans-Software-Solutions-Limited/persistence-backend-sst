import type { Language } from "@persistence/i18n";

import type { ReactNode } from "react";

import { useT } from "@/ui/hooks/useT";
import { ChoicePagePresenter } from "./ChoicePagePresenter";

export type LanguagePresenterProps = {
  languages: readonly Language[];
  selected: Language;
  onChoose: (language: Language) => void;
  /** A language was picked on this visit. */
  switched: boolean;
  offline: boolean;
  toast: string | null;
  onBack: () => void;
  /** `<CoachTranslationRows>`, while there is something to turn on or off. */
  children?: ReactNode;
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
  children,
}: LanguagePresenterProps) {
  const t = useT();
  const subs: Record<Language, string> = {
    en: t("account:language.englishSub"),
    de: t("account:language.germanSub"),
  };
  return (
    <ChoicePagePresenter
      testID="language"
      title={t("language.title")}
      choices={languages.map((id) => ({
        id,
        name: t(`language.${id}`),
        sub: subs[id],
      }))}
      selected={selected}
      onChoose={onChoose}
      warning={switched && offline ? t("account:language.offline") : null}
      footer={
        switched
          ? t("account:language.footerSwitched")
          : t("account:language.footer")
      }
      toast={toast}
      onBack={onBack}
    >
      {children}
    </ChoicePagePresenter>
  );
}
