import { COACH_SIGN_IN_PATH } from "@/lib/coachPlans";
import { Link } from "react-router";
import { COMPANY, COMPANY_URL } from "./config";
import { SectionLink } from "./SectionLink";
import { CONSENT_REOPEN_EVENT } from "./ConsentBanner";
import { languagesOffered, showLanguage } from "@/lib/language";
import { useLanguage, useT } from "@/lib/useT";

export function MarketingFooter() {
  const t = useT();
  return (
    <footer>
      <div className="c">
        <div className="footer-top">
          <div>
            <Link to="/" className="logo">
              <img
                className="logo-mark"
                src="/apple-touch-icon.png"
                alt=""
                aria-hidden="true"
              />
              {t("marketing:app.name")}
            </Link>
            <div className="footer-brand-text">
              <p>{t("marketing:footer.about")}</p>
            </div>
          </div>
          <div className="footer-col">
            <h4>{t("marketing:nav.product")}</h4>
            <SectionLink hash="pillars">
              {t("marketing:footer.features")}
            </SectionLink>
            <SectionLink hash="together">
              {t("marketing:nav.together")}
            </SectionLink>
            <SectionLink hash="loadout">
              {t("marketing:nav.loadout")}
            </SectionLink>
            <SectionLink hash="mealprint">
              {t("marketing:footer.mealprint")}
            </SectionLink>
            <SectionLink hash="coach">{t("marketing:nav.coaches")}</SectionLink>
            <Link to="/pricing">{t("marketing:nav.pricing")}</Link>
            {/* A full page load, so no marketing script carries into /coach. */}
            <a href={COACH_SIGN_IN_PATH}>{t("marketing:nav.coachSignIn")}</a>
          </div>
          <div className="footer-col">
            <h4>{t("marketing:footer.company")}</h4>
            <Link to="/support">{t("marketing:footer.support")}</Link>
            <Link to="/privacy">{t("marketing:footer.privacy")}</Link>
            <Link to="/terms">{t("marketing:footer.terms")}</Link>
            <Link to="/delete-account">
              {t("marketing:footer.deleteAccount")}
            </Link>
            {/* Withdrawal route for marketing-cookie consent (spec-30 R3.5) —
                re-opens the banner so a prior choice can be changed. */}
            <button
              type="button"
              className="footer-linkbtn"
              onClick={() =>
                window.dispatchEvent(new Event(CONSENT_REOPEN_EVENT))
              }
            >
              {t("marketing:footer.cookies")}
            </button>
            <a href={COMPANY_URL} target="_blank" rel="noopener noreferrer">
              {t("marketing:footer.ess")}
            </a>
          </div>
          <LanguageLinks />
        </div>
        <div className="footer-bar">
          <span className="footer-copy">© 2026 {COMPANY}</span>
          <span className="footer-made">{t("marketing:footer.madeIn")}</span>
        </div>
      </div>
    </footer>
  );
}

/** The web's language, once there is one to choose (canvas W2, PER-246). */
function LanguageLinks() {
  const t = useT();
  const selected = useLanguage();
  const languages = languagesOffered();
  if (languages.length < 2) return null;
  return (
    <div className="footer-col">
      <h4>{t("language.title")}</h4>
      {languages.map((language) => (
        <button
          key={language}
          type="button"
          className="footer-linkbtn"
          lang={language}
          aria-pressed={language === selected}
          onClick={() => void showLanguage(language)}
        >
          {t(`language.${language}`)}
        </button>
      ))}
    </div>
  );
}
