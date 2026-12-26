import { useRouter } from "expo-router";

import { AppearancePresenter } from "@/ui/presenters/AppearancePresenter";
import { chooseAppearance, useAppearance } from "@/ui/theme/appearance";

/**
 * The Appearance setting (PER-261, canvas LM3). Works offline: the choice is
 * kept on this phone and never sent anywhere.
 */
export function AppearanceContainer() {
  const router = useRouter();
  const selected = useAppearance((s) => s.preference);
  return (
    <AppearancePresenter
      selected={selected}
      onChoose={chooseAppearance}
      onBack={() => router.back()}
    />
  );
}
