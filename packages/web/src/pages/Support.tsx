import { useT } from "@/lib/useT";
import { Link } from "react-router";
import { COACH_CANCEL_PATH, COACH_SIGN_IN_PATH } from "@/lib/coachPlans";
import type { CSSProperties } from "react";
import { MarketingLayout } from "@/marketing/MarketingLayout";
import { useReveal } from "@/marketing/hooks";
import { useSeo } from "@/marketing/seo";
import { MailIcon, LifeBuoyIcon } from "@/marketing/icons";
import {
  CONTACT_EMAIL,
  SUPPORT_MAILTO,
  appStoreLive,
  playStoreLive,
} from "@/marketing/config";

const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

const APPLE_SUBSCRIPTIONS = "https://apps.apple.com/account/subscriptions";
const GOOGLE_PLAY_SUBSCRIPTIONS =
  "https://play.google.com/store/account/subscriptions";

export function Support() {
  const t = useT();
  const revealRef = useReveal<HTMLDivElement>();
  useSeo({
    title: t("marketing:support.seo.title"),
    description: t("marketing:support.seo.description"),
    path: "/support",
  });

  return (
    <MarketingLayout>
      <div ref={revealRef}>
        {/* ── Header ── */}
        <section className="ph">
          <div className="c">
            <span className="kicker c-accent center" data-reveal>
              {t("marketing:support.kicker")}
            </span>
            <h1 className="disp" data-reveal style={d(100)}>
              {t("marketing:support.titleBefore")}{" "}
              <span className="it">{t("marketing:support.titleAccent")}</span>
            </h1>
            <p className="ph-sub" data-reveal style={d(180)}>
              {t("marketing:support.body")}
            </p>
          </div>
        </section>

        {/* ── Contact + quick links ── */}
        <section className="sec-pad" style={{ paddingTop: 20 }}>
          <div className="c">
            <div className="support-grid">
              <div className="support-card" data-reveal>
                <h3>
                  <MailIcon />
                  {t("marketing:support.contact")}
                </h3>
                <p>{t("marketing:support.contactBody")}</p>
                <a href={SUPPORT_MAILTO} className="support-email">
                  <MailIcon width={16} height={16} />
                  {CONTACT_EMAIL}
                </a>
              </div>
              <div className="support-card" data-reveal style={d(100)}>
                <h3>
                  <LifeBuoyIcon />
                  {t("marketing:support.links")}
                </h3>
                <div className="support-links">
                  <a
                    href={APPLE_SUBSCRIPTIONS}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("marketing:support.manageApple")}{" "}
                    <span className="arw">↗</span>
                  </a>
                  <a
                    href={GOOGLE_PLAY_SUBSCRIPTIONS}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("marketing:support.manageGoogle")}{" "}
                    <span className="arw">↗</span>
                  </a>
                  <Link to="/pricing">
                    {t("marketing:support.plans")}{" "}
                    <span className="arw">→</span>
                  </Link>
                  <Link to="/privacy">
                    {t("marketing:cookies.policy")}{" "}
                    <span className="arw">→</span>
                  </Link>
                  <Link to="/terms">
                    {t("marketing:support.terms")}{" "}
                    <span className="arw">→</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Common questions ── */}
        <section className="sec-pad faq" id="faq">
          <div className="c">
            <div className="sec-head center" data-reveal>
              <h2 className="disp" style={{ marginTop: 0 }}>
                {t("marketing:support.commonBefore")}{" "}
                <span className="it">
                  {t("marketing:support.commonAccent")}
                </span>
              </h2>
            </div>
            <div className="faq-grid" data-reveal style={d(80)}>
              {(["how", "who", "see"] as const).map((question) => (
                <div className="faq-item" key={question}>
                  <h4>{t(`marketing:support.together.${question}`)}</h4>
                  <p>{t(`marketing:support.together.${question}Body`)}</p>
                </div>
              ))}
              <div className="faq-item">
                <h4>{t("marketing:support.coachSignIn.title")}</h4>
                <p>
                  {t("marketing:support.coachSignIn.before")}{" "}
                  {/* A full page load, so no marketing script carries over. */}
                  <a href={COACH_SIGN_IN_PATH}>
                    {t("marketing:nav.coachSignIn")}
                  </a>
                  .
                </p>
              </div>
              <div className="faq-item">
                <h4>{t("marketing:support.cancel.title")}</h4>
                <p>
                  {t("marketing:support.cancel.before")}{" "}
                  <a
                    href={APPLE_SUBSCRIPTIONS}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("marketing:support.cancel.apple")}
                  </a>
                  {t("marketing:support.cancel.android")}{" "}
                  <a
                    href={GOOGLE_PLAY_SUBSCRIPTIONS}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("marketing:support.cancel.google")}
                  </a>
                  {t("marketing:support.cancel.after")}
                </p>
                <p>
                  {t("marketing:support.cancel.web")}{" "}
                  <a href={COACH_CANCEL_PATH}>
                    {t("marketing:support.cancel.webLink")}
                  </a>
                  .
                </p>
              </div>
              <div className="faq-item">
                <h4 id="delete-account">
                  {t("marketing:support.delete.title")}
                </h4>
                <p>
                  {t("marketing:support.delete.before")}{" "}
                  <Link to="/delete-account">
                    {t("marketing:support.delete.link")}
                  </Link>{" "}
                  {t("marketing:support.delete.after")}
                </p>
              </div>
              <div className="faq-item">
                <h4>{t("marketing:support.report.title")}</h4>
                <p>
                  {t("marketing:support.report.before")}{" "}
                  <a href={SUPPORT_MAILTO}>{CONTACT_EMAIL}</a>{" "}
                  {t("marketing:support.report.after")}
                </p>
              </div>
              <div className="faq-item">
                <h4>{t("marketing:support.android.title")}</h4>
                {/*
                 * Driven off config, not hardcoded. This answer read "launching
                 * on Google Play alongside the iPhone release … both are coming
                 * soon" for five days after the 15 Aug App Store launch — by
                 * which point iPhone had shipped and Play had not, so it was
                 * wrong in both halves. Reading the store state from the same
                 * source as every CTA means it cannot drift again.
                 */}
                <p>
                  {appStoreLive()
                    ? t("marketing:support.android.ios")
                    : t("marketing:support.android.iosSoon")}{" "}
                  {/*
                   * Deliberately vague about WHERE in Google's pipeline the
                   * build is. `playStore.available` encodes live/not-live only —
                   * it cannot represent rejected, withdrawn, or not-yet-
                   * submitted, so "is in review" would become the same species
                   * of stale factual claim this file is fixing the moment Play
                   * rejects a build, and every test would still pass. The iOS
                   * pre-launch branch above is vague for the same reason.
                   *
                   * No "too" in the Play-live string: with the App Store pulled
                   * and Play live it would assert the iPhone availability the
                   * preceding clause just denied.
                   */}
                  {playStoreLive()
                    ? t(
                        appStoreLive()
                          ? "marketing:support.android.both"
                          : "marketing:support.android.only",
                      )
                    : t("marketing:support.android.soon")}
                </p>
              </div>
              <div className="faq-item">
                <h4>{t("marketing:support.data.title")}</h4>
                <p>
                  {t("marketing:support.data.before")}{" "}
                  <Link to="/privacy">{t("marketing:cookies.policy")}</Link>.
                </p>
              </div>
              <div className="faq-item">
                <h4>{t("marketing:support.which.title")}</h4>
                <p>
                  {t("marketing:support.which.before")}{" "}
                  <Link to="/pricing">{t("marketing:support.which.link")}</Link>
                  .
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </MarketingLayout>
  );
}

export default Support;
