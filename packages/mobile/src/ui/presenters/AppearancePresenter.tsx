import { useT } from "@/ui/hooks/useT";
import type { ThemePreference } from "@/ui/theme";
import { ChoicePagePresenter } from "./ChoicePagePresenter";

export const APPEARANCE_NAMES = {
  system: "account:appearance.automatic",
  light: "account:appearance.light",
  dark: "account:appearance.dark",
} as const satisfies Record<ThemePreference, string>;

const ORDER = ["system", "light", "dark"] as const;

export type AppearancePresenterProps = {
  selected: ThemePreference;
  onChoose: (preference: ThemePreference) => void;
  onBack: () => void;
};

/** The Appearance setting (PER-261, canvas LM3c). */
export function AppearancePresenter({
  selected,
  onChoose,
  onBack,
}: AppearancePresenterProps) {
  const t = useT();
  return (
    <ChoicePagePresenter
      testID="appearance"
      title={t("account:appearance.title")}
      choices={ORDER.map((id) => ({ id, name: t(APPEARANCE_NAMES[id]) }))}
      selected={selected}
      onChoose={onChoose}
      warning={null}
      toast={null}
      onBack={onBack}
    />
  );
}
