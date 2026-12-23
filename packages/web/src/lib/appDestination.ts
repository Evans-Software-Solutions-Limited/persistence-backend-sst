import { translator } from "@persistence/i18n";
import { currentPlatform } from "./platform";
import {
  appStoreLive,
  appStoreUrl,
  playStoreLive,
  playStoreUrl,
} from "@/marketing/config";

/**
 * Reuse the site's store configuration and device detection, without tracking.
 * Only the founding member page shows the label, and it stays in English
 * (PER-246).
 */
export function appDestination() {
  const t = translator("en");
  const platform = currentPlatform();
  if (platform === "ios" && appStoreLive())
    return { href: appStoreUrl()!, label: t("marketing:app.openApple") };
  if (platform === "android" && playStoreLive())
    return { href: playStoreUrl()!, label: t("marketing:app.openGoogle") };
  return { href: "/", label: t("marketing:app.goTo") };
}
