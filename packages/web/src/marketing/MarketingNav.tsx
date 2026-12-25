import { useT } from "@/lib/useT";
import { COACH_SIGN_IN_PATH } from "@/lib/coachPlans";
import { Link, useLocation } from "react-router";
import { downloadSectionPath } from "./campaign";
import { useScrolled } from "./hooks";
import { useTheme } from "@/components/theme-provider";
import { SunIcon, MoonIcon } from "./icons";
import { SectionLink } from "./SectionLink";

/** Wordmark + gradient "P" glyph, links to home. */
function Logo() {
  const t = useT();
  return (
    <Link to="/" className="logo">
      <img
        className="logo-mark"
        src="/apple-touch-icon.png"
        alt=""
        aria-hidden="true"
      />
      {t("marketing:app.name")}
    </Link>
  );
}

/**
 * Fixed marketing nav. Section links resolve to in-page hash anchors when
 * already on the home route, or to `/#anchor` (navigate home, then scroll)
 * otherwise. The primary CTA lands on the cross-platform download section so
 * visitors can choose their store.
 */
export function MarketingNav({ current }: { current?: "pricing" }) {
  const t = useT();
  const { pathname } = useLocation();
  const scrolled = useScrolled();
  const { theme, setTheme } = useTheme();

  const isDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  return (
    <nav className={`nav${scrolled ? " scrolled" : ""}`}>
      <div className="nav-c">
        <Logo />
        <div className="nav-r">
          <div className="nav-links">
            <SectionLink hash="pillars">
              {t("marketing:nav.product")}
            </SectionLink>
            <SectionLink hash="together">
              {t("marketing:nav.together")}
            </SectionLink>
            <SectionLink hash="coach">{t("marketing:nav.coaches")}</SectionLink>
            <Link
              to="/pricing"
              className={current === "pricing" ? "current" : undefined}
            >
              {t("marketing:nav.pricing")}
            </Link>
            {/* A full page load, so no marketing script carries into /coach. */}
            <a href={COACH_SIGN_IN_PATH}>{t("marketing:nav.coachSignIn")}</a>
          </div>
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme(isDark ? "light" : "dark")}
            aria-label={
              isDark ? t("marketing:nav.light") : t("marketing:nav.dark")
            }
          >
            {isDark ? <SunIcon /> : <MoonIcon />}
          </button>
          <Link to={downloadSectionPath(pathname)} className="nav-btn">
            {t("marketing:store.getApp")}
          </Link>
        </div>
      </div>
    </nav>
  );
}
