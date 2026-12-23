import { translator } from "@persistence/i18n";
import { useLanguage } from "@/lib/useT";
import { useEffect, useState, type ReactNode } from "react";

/** A marketing pixel loaded on a previous SPA route cannot be unloaded.
 * Enter redemption in a fresh document before showing any sensitive inputs. */
export function RedemptionBoundary({ children }: { children: ReactNode }) {
  const language = useLanguage();
  // The founding member page stays in English (PER-246).
  const founding = window.location.href.includes("/founding/");
  const t = translator(founding ? "en" : language);
  const [needsFreshDocument] = useState(() => typeof window.fbq === "function");
  useEffect(() => {
    if (needsFreshDocument) window.location.replace(window.location.href);
  }, [needsFreshDocument]);
  return needsFreshDocument ? <p>{t("marketing:redeem.opening")}</p> : children;
}
