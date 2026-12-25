import { Redirect, useRouter } from "expo-router";

import { HOME_ROUTE } from "@/application/notifications/deep-link";
import { AppearancePresenter } from "@/ui/presenters/AppearancePresenter";
import {
  chooseAppearance,
  isAppearanceOffered,
  useAppearance,
} from "@/ui/theme/appearance";

/**
 * The Appearance setting (PER-261, canvas LM3). Works offline: the choice is
 * kept on this phone and never sent anywhere.
 */
export function AppearanceContainer() {
  const router = useRouter();
  const selected = useAppearance((s) => s.preference);
  if (!isAppearanceOffered()) return <Redirect href={HOME_ROUTE} />;
  return (
    <AppearancePresenter
      selected={selected}
      onChoose={chooseAppearance}
      onBack={() => router.back()}
    />
  );
}
