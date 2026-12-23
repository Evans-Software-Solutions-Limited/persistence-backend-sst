import { useLanguage, useT } from "@/lib/useT";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  clearMetaCookies,
  getChoices,
  isConsentDecided,
  setConsent,
  type ConsentChoices,
} from "@/lib/consent";
import { initMetaPixel, trackPageView } from "@/lib/metaPixel";
import {
  captureTduid,
  initTradedoubler,
  teardownTradedoubler,
} from "@/lib/tradedoubler";

/**
 * Marketing-cookie consent banner (spec-30 R3.5). Rendered once from
 * `MarketingLayout`. Shows on first visit (no decision under the current
 * consent version) and whenever the footer's "Cookie settings" link re-opens it
 * — the withdrawal route, so consent is genuinely revocable.
 *
 * CATEGORY model (see lib/consent): "Accept all" / "Reject all" are one click
 * each and equally prominent (ICO expectation); "Manage" reveals per-category
 * toggles so a visitor can accept some non-essential cookies and not others.
 * Strictly-necessary cookies are always on and shown as such (no toggle). There
 * is no "X"/dismiss that could imply consent, and no consent-by-scroll. Default
 * is every non-essential category OFF until an explicit choice.
 */
export const CONSENT_REOPEN_EVENT = "persistence:consent-reopen";

export function ConsentBanner() {
  const t = useT();
  const language = useLanguage();
  // Show initially only when the visitor hasn't decided under the current
  // version. The footer link re-opens it later without disturbing the stored
  // answer until they re-choose.
  const [open, setOpen] = useState<boolean>(() => !isConsentDecided());
  const [managing, setManaging] = useState(false);
  // Draft state for the Manage panel's toggles, seeded from the stored choice
  // (all-off when undecided).
  const [advertising, setAdvertising] = useState<boolean>(
    () => getChoices().advertising,
  );
  const [affiliate, setAffiliate] = useState<boolean>(
    () => getChoices().affiliate,
  );

  useEffect(() => {
    const reopen = () => {
      // Re-seed the toggles from the current stored choice so the panel
      // reflects reality when re-opened from the footer.
      setAdvertising(getChoices().advertising);
      setAffiliate(getChoices().affiliate);
      setManaging(false);
      setOpen(true);
    };
    window.addEventListener(CONSENT_REOPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_REOPEN_EVENT, reopen);
  }, []);

  if (!open) return null;

  // Persist a final set of choices and bring each tag into line: load the
  // pixel (and fire the first PageView) when advertising is granted, or clear
  // its cookies when it isn't; keep the affiliate click id and load the
  // Tradedoubler tag when affiliate is granted, or tear it down when it
  // isn't. Then close.
  const apply = (choices: ConsentChoices) => {
    setConsent(choices);
    if (choices.advertising) {
      initMetaPixel();
      trackPageView();
    } else {
      clearMetaCookies();
    }
    if (choices.affiliate) {
      captureTduid();
      initTradedoubler();
    } else {
      teardownTradedoubler();
    }
    setManaging(false);
    setOpen(false);
  };

  return (
    <div
      className="mkt-consent"
      role="dialog"
      aria-modal="false"
      aria-label={t("marketing:cookies.label")}
    >
      <div className="mkt-consent-inner">
        <p className="mkt-consent-copy">
          {t("marketing:cookies.body")}{" "}
          <Link to="/privacy">{t("marketing:cookies.policy")}</Link>.
        </p>

        {managing && (
          <div className="mkt-consent-prefs">
            <div className="mkt-consent-cat mkt-consent-cat-locked">
              <div className="mkt-consent-cat-text">
                <span className="mkt-consent-cat-name">
                  {t("marketing:cookies.necessary")}
                </span>
                <span className="mkt-consent-cat-desc">
                  {t("marketing:cookies.necessaryBody")}
                </span>
              </div>
              <span className="mkt-consent-always">
                {t("marketing:cookies.alwaysOn")}
              </span>
            </div>
            <label className="mkt-consent-cat" htmlFor="cat-advertising">
              <div className="mkt-consent-cat-text">
                <span className="mkt-consent-cat-name">
                  {t("marketing:cookies.advertising")}
                </span>
                <span className="mkt-consent-cat-desc">
                  {t("marketing:cookies.advertisingBody")}
                </span>
              </div>
              <input
                id="cat-advertising"
                type="checkbox"
                checked={advertising}
                onChange={(e) => setAdvertising(e.target.checked)}
              />
            </label>
            <label className="mkt-consent-cat" htmlFor="cat-affiliate">
              <div className="mkt-consent-cat-text">
                <span className="mkt-consent-cat-name">
                  {t("marketing:cookies.affiliate")}
                </span>
                <span className="mkt-consent-cat-desc">
                  {t("marketing:cookies.affiliateBody")}
                </span>
              </div>
              <input
                id="cat-affiliate"
                type="checkbox"
                checked={affiliate}
                onChange={(e) => setAffiliate(e.target.checked)}
              />
            </label>
          </div>
        )}

        {/* "Accept all" and "Reject all" are equal-weight and one click each
            (ICO expectation); "Manage" is the lower-key path to per-category
            choice. In Manage mode "Save choices" applies the toggles above. */}
        <div
          className="mkt-consent-actions"
          // German buttons are too wide for one row on a phone.
          style={language === "en" ? undefined : { flexWrap: "wrap" }}
        >
          {managing ? (
            <button
              type="button"
              className="btn btn-line"
              onClick={() => apply({ advertising, affiliate })}
            >
              {t("marketing:cookies.save")}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-ghost mkt-consent-manage"
              onClick={() => setManaging(true)}
            >
              {t("marketing:cookies.manage")}
            </button>
          )}
          <button
            type="button"
            className="btn btn-line"
            onClick={() => apply({ advertising: false, affiliate: false })}
          >
            {t("marketing:cookies.reject")}
          </button>
          <button
            type="button"
            className="btn btn-line"
            onClick={() => apply({ advertising: true, affiliate: true })}
          >
            {t("marketing:cookies.accept")}
          </button>
        </div>
      </div>
    </div>
  );
}
