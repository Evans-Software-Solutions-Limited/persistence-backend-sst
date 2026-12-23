import { COACH_SIGN_IN_PATH } from "@/lib/coachPlans";
import { Link } from "react-router";
import { COMPANY, COMPANY_URL } from "./config";
import { SectionLink } from "./SectionLink";
import { CONSENT_REOPEN_EVENT } from "./ConsentBanner";
import { languagesOffered, showLanguage } from "@/lib/language";
import { useLanguage, useT } from "@/lib/useT";

export function MarketingFooter() {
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
              Persistence
            </Link>
            <div className="footer-brand-text">
              <p>
                The training and nutrition companion for serious athletes and
                the coaches who guide them.
              </p>
            </div>
          </div>
          <div className="footer-col">
            <h4>Product</h4>
            <SectionLink hash="pillars">Features</SectionLink>
            <SectionLink hash="loadout">Loadout</SectionLink>
            <SectionLink hash="mealprint">Mealprint</SectionLink>
            <SectionLink hash="coach">For coaches</SectionLink>
            <Link to="/pricing">Pricing</Link>
            {/* A full page load, so no marketing script carries into /coach. */}
            <a href={COACH_SIGN_IN_PATH}>Coach sign in</a>
          </div>
          <div className="footer-col">
            <h4>Company</h4>
            <Link to="/support">Support</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/delete-account">Delete account</Link>
            {/* Withdrawal route for marketing-cookie consent (spec-30 R3.5) —
                re-opens the banner so a prior choice can be changed. */}
            <button
              type="button"
              className="footer-linkbtn"
              onClick={() =>
                window.dispatchEvent(new Event(CONSENT_REOPEN_EVENT))
              }
            >
              Cookie settings
            </button>
            <a href={COMPANY_URL} target="_blank" rel="noopener noreferrer">
              Evans Software Solutions ↗
            </a>
          </div>
          <LanguageLinks />
        </div>
        <div className="footer-bar">
          <span className="footer-copy">© 2026 {COMPANY}</span>
          <span className="footer-made">Built in Nottingham, UK</span>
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
