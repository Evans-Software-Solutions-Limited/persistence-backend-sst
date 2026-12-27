import type { Translate } from "@persistence/i18n";
import {
  catalogTier,
  tiersFor,
  type CatalogTierId,
} from "@persistence/subscription-catalog";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { COACH_PLANS_PATH } from "@/lib/coachPlans";
import { displayLocale } from "@/lib/locale";
import { fetchLiveTierPricing } from "@/lib/tierPricing";
import { useLanguage, useT } from "@/lib/useT";
import { MarketingLayout } from "@/marketing/MarketingLayout";
import { HeroPhone } from "@/marketing/home/HeroPhone";
import { TrainTogether } from "@/marketing/home/TrainTogether";
import { PhonePair } from "@/marketing/home/PhonePair";
import { CoachWindow } from "@/marketing/home/CoachWindow";
import { Phone } from "@/marketing/phone/Phone";
import { useReveal } from "@/marketing/hooks";
import { useSeo } from "@/marketing/seo";
import { appStoreLive, playStoreLive } from "@/marketing/config";
import { WaitlistForm, CoachEnquiryForm } from "@/marketing/LeadForms";
import { AppStoreCta } from "@/marketing/AppStoreCta";
import { PlayStoreCta } from "@/marketing/PlayStoreCta";
import { StoreOfferCta } from "@/marketing/StoreOfferCta";
import { CheckIcon, WifiOffIcon } from "@/marketing/icons";
import "@/marketing/home/home.css";

interface Row {
  title: string;
  body: string;
  /** The plan it takes, when it isn't free. */
  tag?: string;
  /** An anchor other pages and the footer link to. */
  id?: string;
}

function Rows({ rows, columns }: { rows: Row[]; columns?: boolean }) {
  return (
    <dl className={`hm-rows${columns ? " hm-cols" : ""}`} data-reveal>
      {rows.map(({ title, body, tag, id }) => (
        <div key={title} id={id}>
          <dt>
            {title}
            {tag && <i>{tag}</i>}
          </dt>
          <dd>{body}</dd>
        </div>
      ))}
    </dl>
  );
}

function Title({ title, accent }: { title: string; accent: string }) {
  return (
    <h2 className="disp hm-h">
      {title} <span className="it">{accent}</span>
    </h2>
  );
}

/**
 * The plans at a glance. Names and client limits come from the subscription
 * catalogue, and paid prices from the same live rows as the pricing page.
 */
function PlanPrices() {
  const t = useT();
  const language = useLanguage();
  const { data, isError } = useQuery({
    queryKey: ["public-subscription-tier-pricing"],
    queryFn: fetchLiveTierPricing,
    staleTime: 5 * 60 * 1000,
  });

  // "£4.99", and "4,99 £" in German.
  const pounds = (value: number) => {
    const amount = value.toLocaleString(displayLocale("en-GB"), {
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
    });
    return language === "en" ? `£${amount}` : `${amount}\u00a0£`;
  };
  const monthly = (id: CatalogTierId) => data?.[id]?.monthly ?? null;
  const coachPrices = tiersFor("coach")
    .map(({ id }) => monthly(id))
    .filter((price) => price !== null);

  const paid = (price: number | null, from?: boolean) => {
    if (price === null)
      return isError || data ? t("marketing:pricing.unavailable") : "\u2026";
    return (
      <>
        {from && `${t("marketing:home.download.from")} `}
        <b>{pounds(price)}</b> {t("marketing:home.download.aMonth")}
      </>
    );
  };

  return (
    <dl className="hm-price" data-reveal>
      <div>
        <dt>{catalogTier("free").name}</dt>
        <dd>
          <b>{pounds(catalogTier("free").monthly!)}</b>
        </dd>
        <dd>{t("marketing:home.download.free")}</dd>
      </div>
      <div>
        <dt>{catalogTier("premium").name}</dt>
        <dd>{paid(monthly("premium"))}</dd>
        <dd>{t("marketing:home.download.premium")}</dd>
      </div>
      <div>
        <dt>{catalogTier("premium_plus").name}</dt>
        <dd>{paid(monthly("premium_plus"))}</dd>
        <dd>{t("marketing:home.download.premiumPlus")}</dd>
      </div>
      <div className="violet">
        <dt>{t("marketing:home.download.coachPlans")}</dt>
        <dd>
          {paid(coachPrices.length ? Math.min(...coachPrices) : null, true)}
        </dd>
        <dd>
          {t("marketing:home.download.coachBody", {
            number: Math.max(
              ...tiersFor("coach").map(({ clients }) => Number(clients)),
            ),
          })}
        </dd>
      </div>
    </dl>
  );
}

/** What the store section says under its buttons, from config alone. */
function storeLine(t: Translate): string {
  return appStoreLive() || playStoreLive()
    ? t("marketing:home.download.startFree")
    : t("marketing:home.store.soon");
}

export function Home() {
  const t = useT();
  const revealRef = useReveal<HTMLDivElement>();
  const [enquiring, setEnquiring] = useState(false);
  useSeo({
    title: t("marketing:home.seo.title"),
    description: t("marketing:home.seo.description"),
    path: "/",
  });
  const premiumPlus = catalogTier("premium_plus").name;

  return (
    <MarketingLayout>
      <div ref={revealRef}>
        {/* ── Hero ── */}
        <section className="hero hm-hero">
          <div className="c">
            <div className="hero-grid">
              {/* Not faded in: it is the first thing people wait for. */}
              <div className="hero-text">
                <span className="kicker c-accent">
                  {t("marketing:home.hero.kicker")}
                </span>
                <h1>
                  {t("marketing:home.hero.line1")}
                  <br />
                  {t("marketing:home.hero.line2")}
                  <br />
                  <span className="it">{t("marketing:home.hero.line3")}</span>
                </h1>
                <p className="hm-payoff">{t("marketing:home.hero.payoff")}</p>
                <p className="hero-sub">{t("marketing:home.hero.body")}</p>
                <div className="hero-ctas">
                  <AppStoreCta variant="hero" />
                  <PlayStoreCta variant="hero" />
                  <a href="#together" className="btn btn-line">
                    {t("marketing:home.hero.seeTogether")}
                  </a>
                  <a href="#coach" className="btn btn-line">
                    {t("marketing:nav.coaches")}
                  </a>
                </div>
                {/*
                 * Renders nothing unless the route's campaign is in
                 * STORE_OFFER_CAMPAIGNS, the visitor is on iOS/Android, AND
                 * that platform's redemption URL is configured — so on `/` and
                 * on every print slug this is inert. See StoreOfferCta.
                 */}
                <StoreOfferCta variant="hero" />
                <div className="hero-proof">
                  <span className="proof-chip">
                    <CheckIcon />
                    <b>{t("marketing:home.hero.free")}</b>{" "}
                    {t("marketing:home.hero.freeAfter")}
                  </span>
                  <div className="proof-div" />
                  <span className="proof-chip">
                    <WifiOffIcon />
                    <b>{t("marketing:home.hero.offline")}</b>{" "}
                    {t("marketing:home.hero.offlineAfter")}
                  </span>
                </div>
              </div>
              <HeroPhone />
            </div>
          </div>
        </section>

        {/* ── Train ── */}
        <section className="hm-sec" id="train">
          <div className="c hm-split">
            <div>
              <Title
                title={t("marketing:home.train.title")}
                accent={t("marketing:home.train.accent")}
              />
              <p className="hm-sec-lead">{t("marketing:home.train.body")}</p>
              <Rows
                rows={[
                  {
                    title: t("marketing:home.train.last"),
                    body: t("marketing:home.train.lastBody"),
                  },
                  {
                    title: t("marketing:home.train.rest"),
                    body: t("marketing:home.train.restBody"),
                  },
                  {
                    title: t("marketing:home.train.gym"),
                    body: t("marketing:home.train.gymBody"),
                    tag: premiumPlus,
                    id: "loadout",
                  },
                ]}
              />
            </div>
            <div className="hm-close" data-reveal>
              <div className="hm-glow" />
              <div className="hm-zoom">
                <Phone screen="workout" />
              </div>
              <Phone className="hm-inset" screen="loadout" />
            </div>
          </div>
        </section>

        <TrainTogether />

        {/* ── Fuel ── */}
        <section className="hm-sec" id="fuel">
          <div className="c">
            <div className="hm-top" data-reveal>
              <div>
                <Title
                  title={t("marketing:home.fuel.title")}
                  accent={t("marketing:home.fuel.accent")}
                />
              </div>
              <p className="hm-stat">
                <b>{t("marketing:home.fuel.stat")}</b>
                {t("marketing:home.fuel.statBody")}
              </p>
            </div>
            <div className="hm-three">
              <div data-reveal>
                <div className="hm-crop">
                  <Phone screen="scanned" />
                </div>
                <h3>{t("marketing:home.fuel.scan")}</h3>
                <p>{t("marketing:home.fuel.scanBody")}</p>
              </div>
              <div data-reveal>
                <div className="hm-crop">
                  <Phone screen="snap" />
                </div>
                <h3>
                  {t("marketing:home.fuel.snap")} <i>{premiumPlus}</i>
                </h3>
                <p>{t("marketing:home.fuel.snapBody")}</p>
              </div>
              <div id="mealprint" data-reveal>
                <div className="hm-crop">
                  <Phone screen="mealprint" />
                </div>
                <h3>
                  {t("marketing:home.fuel.plan")} <i>{premiumPlus}</i>
                </h3>
                <p>{t("marketing:home.fuel.planBody")}</p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Track ── */}
        <section className="hm-sec" id="track">
          <div className="c hm-split flip">
            <PhonePair front="history" behind="record" />
            <div>
              <Title
                title={t("marketing:home.track.title")}
                accent={t("marketing:home.track.accent")}
              />
              <p className="hm-sec-lead">{t("marketing:home.track.body")}</p>
              <Rows
                rows={(
                  ["records", "history", "measures", "health"] as const
                ).map((key) => ({
                  title: t(`marketing:home.track.${key}`),
                  body: t(`marketing:home.track.${key}Body`),
                }))}
              />
            </div>
          </div>
        </section>

        {/* ── Consistency ── */}
        <section className="hm-sec" id="consistent">
          <div className="c">
            <div className="hm-mid" data-reveal>
              <Title
                title={t("marketing:home.consistent.title")}
                accent={t("marketing:home.consistent.accent")}
              />
              <p className="hm-sec-lead">
                {t("marketing:home.consistent.body")}
              </p>
            </div>
            <Rows
              columns
              rows={(["habits", "streaks", "corner"] as const).map((key) => ({
                title: t(`marketing:home.consistent.${key}`),
                body: t(`marketing:home.consistent.${key}Body`),
              }))}
            />
          </div>
        </section>

        {/* ── Coach ── */}
        <section className="hm-sec coach" id="coach">
          <div className="c">
            <div className="hm-top" data-reveal>
              <div>
                <span className="kicker c-violet">
                  {t("marketing:nav.coaches")}
                </span>
                <Title
                  title={t("marketing:home.coach.title")}
                  accent={t("marketing:home.coach.accent")}
                />
              </div>
              <div>
                <p className="hm-sec-lead">{t("marketing:home.coach.body")}</p>
                <div className="hm-btns">
                  <Link to={COACH_PLANS_PATH} className="btn btn-fill">
                    {t("marketing:home.coach.plans")}{" "}
                    <span className="arw">→</span>
                  </Link>
                  <button
                    type="button"
                    className="btn btn-line"
                    aria-expanded={enquiring}
                    aria-controls="coach-enquiry"
                    onClick={() => setEnquiring((open) => !open)}
                  >
                    {t("marketing:home.coach.talk")}
                  </button>
                </div>
              </div>
            </div>
            <div
              className="coach-enquiry"
              id="coach-enquiry"
              hidden={!enquiring}
            >
              <p className="coach-enquiry-lead">
                {t("marketing:home.coach.enquiry")}
              </p>
              <CoachEnquiryForm />
            </div>
            <div className="hm-coach-pictures" data-reveal>
              <div className="hm-glow violet" />
              <CoachWindow />
              <Phone screen="coach" />
            </div>
            <Rows
              columns
              rows={(["build", "need", "bring"] as const).map((key) => ({
                title: t(`marketing:home.coach.${key}`),
                body: t(`marketing:home.coach.${key}Body`),
              }))}
            />
          </div>
        </section>

        {/* ── App store ── */}
        <section className="hm-sec hm-end" id="download">
          <div className="c">
            <div className="hm-mid" data-reveal>
              <Title
                title={t("marketing:home.download.title")}
                accent={t("marketing:home.download.accent")}
              />
            </div>
            <div className="store-btns" data-reveal>
              <AppStoreCta variant="store" />
              <PlayStoreCta />
            </div>
            <StoreOfferCta variant="store" />
            <p className="hm-free">{storeLine(t)}</p>
            {/*
             * The launch waitlist, repurposed rather than removed.
             *
             * It offered a bare email field and "Notify me at launch" with no
             * context, directly beneath a LIVE App Store button — so from 15 Aug
             * it invited people to wait for something that had already shipped.
             * The only launch still ahead is Google Play, so it now says so, and
             * it removes itself when `playStore.available` flips instead of
             * going stale a third time.
             *
             * ⚠ Sign-ups still POST /leads/waitlist and land in the ATHLETES
             * Resend audience. That endpoint accepts a `source` field but never
             * reads it (the audience and the `lead_captured` event are both
             * hardcoded), so these Android sign-ups CANNOT be told apart from
             * the original pre-launch list without a backend change.
             */}
            {!playStoreLive() && (
              <div
                className="store-waitlist"
                data-reveal
                style={{ margin: "34px auto 0" }}
              >
                <p className="store-sub" style={{ marginBottom: 10 }}>
                  {t("marketing:home.store.androidNext")}
                </p>
                <WaitlistForm />
              </div>
            )}
            <PlanPrices />
            <Link to="/pricing" className="hm-link">
              {t("marketing:home.download.compare")}{" "}
              <span className="arw">→</span>
            </Link>
          </div>
        </section>
      </div>
    </MarketingLayout>
  );
}

export default Home;
