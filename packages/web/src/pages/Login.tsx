import { useT } from "@/lib/useT";
import { COACH_SIGN_IN_PATH } from "@/lib/coachPlans";
import { Link } from "react-router";
import { MarketingLayout } from "@/marketing/MarketingLayout";
import { downloadSectionPath } from "@/marketing/campaign";
import { appStoreLive, playStoreLive } from "@/marketing/config";
import { useSeo } from "@/marketing/seo";

/**
 * Where to sign in: the app for your own training, the browser for coaches.
 * There is no sign-in form here. Nothing links to this page, but people type
 * its address or arrive from an old link.
 */
const Login = () => {
  const t = useT();
  useSeo({
    title: t("marketing:login.seo.title"),
    description: t("marketing:login.seo.description"),
    path: "/login",
  });
  return (
    <MarketingLayout>
      <section className="ph signin">
        <div className="c">
          <h1 className="disp">{t("marketing:login.title")}</h1>
          <div className="signin-ways">
            <div>
              <span className="kicker c-accent">
                {t("marketing:home.two.you.kicker")}
              </span>
              <h2>{t("marketing:login.app")}</h2>
              {/* Names both stores only when the app is in both. */}
              <p>
                {appStoreLive() && playStoreLive()
                  ? t("marketing:login.live")
                  : appStoreLive() || playStoreLive()
                    ? t("marketing:login.inApp")
                    : t("marketing:login.soon")}
              </p>
              <Link to={downloadSectionPath("/login")} className="btn btn-fill">
                {t("marketing:store.getApp")}
              </Link>
            </div>
            <div className="coach">
              <span className="kicker c-violet">
                {t("marketing:nav.coaches")}
              </span>
              <h2>{t("marketing:login.coach")}</h2>
              <p>{t("marketing:login.coachBody")}</p>
              {/* A full page load, so no marketing script carries over. */}
              <a href={COACH_SIGN_IN_PATH} className="btn btn-line">
                {t("marketing:nav.coachSignIn")} <span className="arw">→</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </MarketingLayout>
  );
};

export default Login;
