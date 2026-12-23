import type { Translate } from "@persistence/i18n";
import { useT } from "@/lib/useT";
import { Link } from "react-router";
import type { CSSProperties, PointerEvent } from "react";
import { MarketingLayout } from "@/marketing/MarketingLayout";
import { PhoneMock } from "@/marketing/PhoneMock";
import { PhoneDevice } from "@/marketing/PhoneDevice";
import { CoachHomeScreen } from "@/marketing/screens/CoachHomeScreen";
import { ClientsScreen } from "@/marketing/screens/ClientsScreen";
import { ClientDetailScreen } from "@/marketing/screens/ClientDetailScreen";
import { useReveal } from "@/marketing/hooks";
import { useSeo } from "@/marketing/seo";
import {
  appStoreLive,
  playStoreLive,
  heroScreenshot,
} from "@/marketing/config";
import { WaitlistForm, CoachEnquiryForm } from "@/marketing/LeadForms";
import { AppStoreCta } from "@/marketing/AppStoreCta";
import { PlayStoreCta } from "@/marketing/PlayStoreCta";
import { StoreOfferCta } from "@/marketing/StoreOfferCta";
import {
  CheckIcon,
  DumbbellIcon,
  FlameIcon,
  TrendIcon,
  UsersIcon,
  FileIcon,
  BarsIcon,
  PinIcon,
  WifiOffIcon,
  MarqueeIcon,
} from "@/marketing/icons";

const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/**
 * Which platforms the store section claims, from config alone. Both live is the
 * post-Android-launch state; neither is a pulled listing, where "Coming soon"
 * is the honest heading.
 */
function storeKicker(t: Translate): string {
  const ios = appStoreLive();
  const play = playStoreLive();
  if (ios && play) return t("marketing:home.available.both");
  if (play) return t("marketing:home.available.android");
  if (ios) return t("marketing:home.available.ios");
  return t("marketing:home.available.soon");
}

const marquee = (t: Translate): { d: string; label: string }[] => [
  { d: "M9 11l3 3L22 4", label: t("marketing:home.strip.offline") },
  { d: "M3 3v18h18", label: t("marketing:home.strip.foods") },
  { d: "M12 2v20M2 12h20", label: t("marketing:home.strip.barcode") },
  { d: "M20 6L9 17l-5-5", label: t("marketing:home.strip.prs") },
  { d: "M22 12h-4l-3 9L9 3l-3 9H2", label: t("marketing:home.strip.health") },
  { d: "M17 21v-2a4 4 0 0 0-4-4H5", label: t("marketing:home.strip.coach") },
  {
    d: "M13 2L3 14h9l-1 8 10-12h-9z",
    label: t("marketing:home.strip.haptics"),
  },
  { d: "M18 20V10M12 20V4M6 20v-6", label: t("marketing:home.strip.charts") },
];

/** Cursor-following spotlight on the pillar cards. */
function onPillarMove(e: PointerEvent<HTMLDivElement>) {
  const card = e.currentTarget;
  const r = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${e.clientX - r.left}px`);
  card.style.setProperty("--my", `${e.clientY - r.top}px`);
}

export function Home() {
  const t = useT();
  const revealRef = useReveal<HTMLDivElement>();
  useSeo({
    title: t("marketing:home.seo.title"),
    description: t("marketing:home.seo.description"),
    path: "/",
  });

  return (
    <MarketingLayout>
      <div ref={revealRef}>
        {/* ── Hero ── */}
        <section className="hero">
          <div className="c">
            <div className="hero-grid">
              <div className="hero-text">
                <span className="kicker c-accent" data-reveal style={d(40)}>
                  {t("marketing:home.hero.kicker")}
                </span>
                <h1 data-reveal style={d(120)}>
                  {t("marketing:home.hero.line1")}
                  <br />
                  {t("marketing:home.hero.line2")}
                  <br />
                  <span className="it">{t("marketing:home.hero.line3")}</span>
                </h1>
                <p className="hero-sub" data-reveal style={d(220)}>
                  {t("marketing:home.hero.body")}
                </p>
                <div className="hero-ctas" data-reveal style={d(300)}>
                  <AppStoreCta variant="hero" />
                  <PlayStoreCta variant="hero" />
                  <Link to="/pricing" className="btn btn-line">
                    {t("marketing:home.hero.plans")}
                  </Link>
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
                <div className="hero-proof" data-reveal style={d(380)}>
                  <span className="proof-chip">
                    <WifiOffIcon />
                    <b>{t("marketing:home.strip.offline")}</b>{" "}
                    {t("marketing:home.hero.offlineAfter")}
                  </span>
                  <div className="proof-div" />
                  <span className="proof-chip">
                    <CheckIcon />
                    <b>{t("marketing:home.hero.free")}</b>{" "}
                    {t("marketing:home.hero.freeAfter")}
                  </span>
                </div>
              </div>
              <PhoneMock screenshot={heroScreenshot} />
            </div>
          </div>
        </section>

        {/* ── Marquee ── */}
        <div className="strip">
          <div className="strip-mask">
            <div className="marquee">
              {[...marquee(t), ...marquee(t)].map((m, i) => (
                <span className="m-item" key={i}>
                  <MarqueeIcon d={m.d} />
                  {m.label}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* ── Pillars ── */}
        <section className="sec-pad" id="pillars">
          <div className="c">
            <div className="sec-head">
              <div>
                <span className="kicker" data-reveal>
                  {t("marketing:home.system.kicker")}
                </span>
                <h2
                  className="disp"
                  data-reveal
                  style={{ ...d(80), marginTop: 20 }}
                >
                  {t("marketing:home.system.line1")}
                  <br />
                  <span className="it">{t("marketing:home.system.line2")}</span>
                </h2>
              </div>
              <p data-reveal style={d(160)}>
                {t("marketing:home.system.body")}
              </p>
            </div>
            <div className="pillars">
              <div
                className="pillar"
                data-reveal
                style={{ "--glow": "79,227,240" } as CSSProperties}
                onPointerMove={onPillarMove}
              >
                <span className="pillar-num">01</span>
                <div className="pillar-icon cyan">
                  <DumbbellIcon />
                </div>
                <h3>{t("marketing:home.train.title")}</h3>
                <p>{t("marketing:home.train.body")}</p>
                <ul>
                  <li>
                    <CheckIcon />
                    {t("marketing:home.train.timers")}
                  </li>
                  <li>
                    <CheckIcon />
                    {t("marketing:home.train.prs")}
                  </li>
                  <li>
                    <CheckIcon />
                    {t("marketing:home.train.templates")}
                  </li>
                </ul>
              </div>
              <div
                className="pillar"
                data-reveal
                style={{ ...d(120), "--glow": "255,154,90" } as CSSProperties}
                onPointerMove={onPillarMove}
              >
                <span className="pillar-num">02</span>
                <div className="pillar-icon ember">
                  <FlameIcon />
                </div>
                <h3>{t("marketing:home.fuel.title")}</h3>
                <p>{t("marketing:home.fuel.body")}</p>
                <ul>
                  <li>
                    <CheckIcon />
                    {t("marketing:home.fuel.database")}
                  </li>
                  <li>
                    <CheckIcon />
                    {t("marketing:home.fuel.scanning")}
                  </li>
                  <li>
                    <CheckIcon />
                    {t("marketing:home.fuel.snap")}
                  </li>
                </ul>
              </div>
              <div
                className="pillar"
                data-reveal
                style={{ ...d(240), "--glow": "242,201,76" } as CSSProperties}
                onPointerMove={onPillarMove}
              >
                <span className="pillar-num">03</span>
                <div className="pillar-icon gold">
                  <TrendIcon />
                </div>
                <h3>{t("marketing:home.progress.title")}</h3>
                <p>{t("marketing:home.progress.body")}</p>
                <ul>
                  <li>
                    <CheckIcon />
                    {t("marketing:home.progress.trends")}
                  </li>
                  <li>
                    <CheckIcon />
                    {t("marketing:home.progress.composition")}
                  </li>
                  <li>
                    <CheckIcon />
                    {t("marketing:home.progress.health")}
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ── Loadout ── */}
        <section className="sec-pad adapt" id="loadout">
          <div className="c">
            <div className="adapt-grid">
              <div className="adapt-left">
                {/*
                 * No "Coming soon" badge: Loadout is SHIPPED and Premium+ is
                 * purchasable. Verified 2026-08-21 against the production DB —
                 * `subscription_tiers` has `premium_plus` (plus `coach`,
                 * `coach_pro`, `start_up_coach_plus`) at `is_active = true`
                 * with `loadout_access = true` — and Brad ran the flow on
                 * staging, which carries the same code and schema.
                 *
                 * ⚠ STATE.md's 2026-08-02 "Premium+ launch is a BUNDLE" entry
                 * says premium_plus waits on Loadout Phase 4 + Mealprint + M21.
                 * That is STALE: migration
                 * `20260805180000_activate_iap_coach_ladder.sql` activated it
                 * on 5 Aug. Trust the DB over that entry.
                 *
                 * Which tiers include Loadout is deliberately NOT restated
                 * here — the kicker names Premium+ and /pricing carries each
                 * tier's own feature list, so this section has no tier copy to
                 * drift out of step with the catalog.
                 */}
                <span className="kicker c-accent" data-reveal>
                  {t("marketing:home.loadout.kicker")}
                </span>
                <h2 className="disp" data-reveal style={d(80)}>
                  {t("marketing:home.loadout.line1")}
                  <br />
                  <span className="it">
                    {t("marketing:home.loadout.line2")}
                  </span>
                </h2>
                <p data-reveal style={d(160)}>
                  {t("marketing:home.loadout.body")}
                </p>
                <div className="adapt-steps" data-reveal style={d(220)}>
                  <div className="adaptstep">
                    <span className="adaptstep-n">1</span>
                    <div>
                      <b>{t("marketing:home.loadout.scan")}</b>
                      <span>{t("marketing:home.loadout.scanBody")}</span>
                    </div>
                  </div>
                  <div className="adaptstep">
                    <span className="adaptstep-n">2</span>
                    <div>
                      <b>{t("marketing:home.loadout.adapts")}</b>
                      <span>{t("marketing:home.loadout.adaptsBody")}</span>
                    </div>
                  </div>
                  <div className="adaptstep">
                    <span className="adaptstep-n">3</span>
                    <div>
                      <b>{t("marketing:home.loadout.stay")}</b>
                      <span>{t("marketing:home.loadout.stayBody")}</span>
                    </div>
                  </div>
                </div>
                <Link
                  to="/pricing#teams"
                  className="adapt-b2b"
                  data-reveal
                  style={d(300)}
                >
                  <span>
                    {t("marketing:home.loadout.teams")}{" "}
                    <b>{t("marketing:home.loadout.teamsMove")}</b>
                  </span>
                  <span className="go">
                    {t("marketing:home.loadout.teamsLink")}{" "}
                    <span className="arw">→</span>
                  </span>
                </Link>
              </div>
              <div className="adaptmock" data-reveal style={d(200)}>
                <div className="adaptmock-head">
                  <span className="lbl">
                    {t("marketing:home.loadout.today")}
                  </span>
                  <span className="loc">
                    <PinIcon width={12} height={12} />
                    {t("marketing:home.loadout.hotel")}
                  </span>
                </div>
                <div className="adaptchips">
                  <div className="adaptchip">
                    <CheckIcon />
                    {t("marketing:home.loadout.dumbbells")}
                  </div>
                  <div className="adaptchip">
                    <CheckIcon />
                    {t("marketing:home.loadout.bench")}
                  </div>
                  <div className="adaptchip">
                    <CheckIcon />
                    {t("marketing:home.loadout.cable")}
                  </div>
                  <div className="adaptchip off">
                    {t("marketing:home.loadout.noBarbell")}
                  </div>
                  <div className="adaptchip off">
                    {t("marketing:home.loadout.noLegPress")}
                  </div>
                </div>
                <div className="adaptdivide">
                  <span className="ln" />
                  <span className="tx">
                    {t("marketing:home.loadout.adapted")}
                  </span>
                  <span className="ln" />
                </div>
                <div className="adaptworkout">
                  <div className="adaptex">
                    <span className="ix">
                      {t("marketing:home.loadout.slotA1")}
                    </span>
                    <span className="nm">
                      {t("marketing:home.loadout.ex1")}
                    </span>
                    <span className="st">4 × 8</span>
                  </div>
                  <div className="adaptex">
                    <span className="ix">
                      {t("marketing:home.loadout.slotA2")}
                    </span>
                    <span className="nm">
                      {t("marketing:home.loadout.ex2")}
                    </span>
                    <span className="st">4 × 10</span>
                  </div>
                  <div className="adaptex">
                    <span className="ix">
                      {t("marketing:home.loadout.slotB1")}
                    </span>
                    <span className="nm">
                      {t("marketing:home.loadout.ex3")}
                    </span>
                    <span className="swap">{t("marketing:home.swapped")}</span>
                    <span className="st">3 × 12</span>
                  </div>
                  <div className="adaptex">
                    <span className="ix">
                      {t("marketing:home.loadout.slotB2")}
                    </span>
                    <span className="nm">
                      {t("marketing:home.loadout.ex4")}
                    </span>
                    <span className="st">3 × 15</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Mealprint ── */}
        <section className="sec-pad adapt" id="mealprint">
          <div className="c">
            <div className="adapt-grid">
              <div className="adapt-left">
                <span className="kicker c-accent" data-reveal>
                  {t("marketing:home.mealprint.kicker")}
                </span>
                <h2 className="disp" data-reveal style={d(80)}>
                  {t("marketing:home.mealprint.line1")}
                  <br />
                  <span className="it">
                    {t("marketing:home.mealprint.line2")}
                  </span>
                </h2>
                <p data-reveal style={d(160)}>
                  {t("marketing:home.mealprint.body")}
                </p>
                <div className="adapt-steps" data-reveal style={d(220)}>
                  <div className="adaptstep">
                    <span className="adaptstep-n">1</span>
                    <div>
                      <b>{t("marketing:home.mealprint.tastes")}</b>
                      <span>{t("marketing:home.mealprint.tastesBody")}</span>
                    </div>
                  </div>
                  <div className="adaptstep">
                    <span className="adaptstep-n">2</span>
                    <div>
                      <b>{t("marketing:home.mealprint.plans")}</b>
                      <span>{t("marketing:home.mealprint.plansBody")}</span>
                    </div>
                  </div>
                  <div className="adaptstep">
                    <span className="adaptstep-n">3</span>
                    <div>
                      <b>{t("marketing:home.mealprint.eat")}</b>
                      <span>{t("marketing:home.mealprint.eatBody")}</span>
                    </div>
                  </div>
                </div>
                <Link
                  to="/pricing#athletes"
                  className="adapt-b2b"
                  data-reveal
                  style={d(300)}
                >
                  <span>
                    {t("marketing:home.mealprint.partOf")}{" "}
                    <b>{t("marketing:home.mealprint.premiumPlus")}</b>{" "}
                    {t("marketing:home.mealprint.withLoadout")}
                  </span>
                  <span className="go">
                    {t("marketing:home.mealprint.plansPricing")}{" "}
                    <span className="arw">→</span>
                  </span>
                </Link>
              </div>
              <div className="adaptmock" data-reveal style={d(200)}>
                <div className="adaptmock-head">
                  <span className="lbl">
                    {t("marketing:home.mealprint.tomorrow")}
                  </span>
                  <span className="loc">
                    <PinIcon width={12} height={12} />
                    {t("marketing:home.mealprint.supermarket")}
                  </span>
                </div>
                <div className="adaptchips">
                  <div className="adaptchip">
                    <CheckIcon />
                    {t("marketing:home.mealprint.vegetarian")}
                  </div>
                  <div className="adaptchip">
                    <CheckIcon />
                    {t("marketing:home.mealprint.fourMeals")}
                  </div>
                  <div className="adaptchip off">
                    {t("marketing:home.mealprint.noPeanuts")}
                  </div>
                  <div className="adaptchip off">
                    {t("marketing:home.mealprint.noMushrooms")}
                  </div>
                </div>
                <div className="adaptdivide">
                  <span className="ln" />
                  <span className="tx">
                    {t("marketing:home.mealprint.planned")}
                  </span>
                  <span className="ln" />
                </div>
                <div className="adaptworkout">
                  <div className="adaptex">
                    <span className="ix">
                      {t("marketing:home.mealprint.breakfast")}
                    </span>
                    <span className="nm">
                      {t("marketing:home.mealprint.meal1")}
                    </span>
                    <span className="st">
                      {t("marketing:home.mealprint.kcal1")}
                    </span>
                  </div>
                  <div className="adaptex">
                    <span className="ix">
                      {t("marketing:home.mealprint.lunch")}
                    </span>
                    <span className="nm">
                      {t("marketing:home.mealprint.meal2")}
                    </span>
                    <span className="st">
                      {t("marketing:home.mealprint.kcal2")}
                    </span>
                  </div>
                  <div className="adaptex">
                    <span className="ix">
                      {t("marketing:home.mealprint.snack")}
                    </span>
                    <span className="nm">
                      {t("marketing:home.mealprint.meal3")}
                    </span>
                    <span className="swap">{t("marketing:home.swapped")}</span>
                    <span className="st">
                      {t("marketing:home.mealprint.kcal3")}
                    </span>
                  </div>
                  <div className="adaptex">
                    <span className="ix">
                      {t("marketing:home.mealprint.dinner")}
                    </span>
                    <span className="nm">
                      {t("marketing:home.mealprint.meal4")}
                    </span>
                    <span className="st">
                      {t("marketing:home.mealprint.kcal4")}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Coach ── */}
        <section className="sec-pad coach" id="coach">
          <div className="c">
            <div className="coach-card" data-reveal>
              <div className="coach-grid">
                <div className="coach-left">
                  <span className="kicker c-violet">
                    {t("marketing:home.coach.kicker")}
                  </span>
                  <h2 className="disp">
                    {t("marketing:home.coach.line1")}
                    <br />
                    {t("marketing:home.coach.line2")}
                    <br />
                    <span className="it">
                      {t("marketing:home.coach.line3")}
                    </span>
                  </h2>
                  <p>{t("marketing:home.coach.body")}</p>
                  <div className="coach-feats">
                    <div className="coach-feat">
                      <span className="dot">
                        <UsersIcon width={15} height={15} />
                      </span>
                      <div>
                        <b>{t("marketing:home.coach.roster")}</b>
                        <span>{t("marketing:home.coach.rosterBody")}</span>
                      </div>
                    </div>
                    <div className="coach-feat">
                      <span className="dot">
                        <FileIcon width={15} height={15} />
                      </span>
                      <div>
                        <b>{t("marketing:home.coach.assignment")}</b>
                        <span>{t("marketing:home.coach.assignmentBody")}</span>
                      </div>
                    </div>
                    <div className="coach-feat">
                      <span className="dot">
                        <BarsIcon width={15} height={15} />
                      </span>
                      <div>
                        <b>{t("marketing:home.coach.visibility")}</b>
                        <span>{t("marketing:home.coach.visibilityBody")}</span>
                      </div>
                    </div>
                  </div>
                  <Link to="/pricing#coaches" className="coach-cta">
                    {t("marketing:home.coach.plans")}{" "}
                    <span className="arw">→</span>
                  </Link>
                  <div className="coach-enquiry" style={{ marginTop: 24 }}>
                    <p className="coach-enquiry-lead">
                      {t("marketing:home.coach.enquiry")}
                    </p>
                    <CoachEnquiryForm />
                  </div>
                </div>
                <div className="coach-right">
                  <PhoneDevice
                    outerClassName="hero-phone coach-phone"
                    haloColor="rgba(183,160,255,0.18)"
                    screens={[
                      <CoachHomeScreen key="ch" />,
                      <ClientsScreen key="cl" />,
                      <ClientDetailScreen key="cd" />,
                    ]}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── App store ── */}
        <section className="sec-pad store" id="download">
          <div className="c">
            {/*
             * Config-driven: hardcoded, this section would be headed "Available
             * on iPhone" with a live Google Play button inside it the day Play
             * launches — the same copy drift this section's paragraph was fixed
             * for, one element up.
             */}
            <span className="kicker c-accent center" data-reveal>
              {storeKicker(t)}
            </span>
            <h2
              className="disp"
              data-reveal
              style={{ ...d(80), marginTop: 22 }}
            >
              {t("marketing:home.store.line1")}
              <br />
              <span className="it">{t("marketing:home.store.line2")}</span>
            </h2>
            {/*
             * Driven off `appStore.available` rather than hardcoded: this
             * paragraph still read "Coming to iPhone — the App Store link lands
             * here the day it goes live" for four days after the 15 Aug launch,
             * directly beneath an "Available on iPhone" kicker and above a
             * working Download button. Reading it from config means the copy
             * cannot fall out of step with the CTA again.
             */}
            <p className="store-sub" data-reveal style={d(140)}>
              {t("marketing:home.store.body")}{" "}
              {appStoreLive() && playStoreLive()
                ? t("marketing:home.store.both")
                : appStoreLive()
                  ? t("marketing:home.store.ios")
                  : playStoreLive()
                    ? t("marketing:home.store.android")
                    : t("marketing:home.store.soon")}
            </p>
            <div className="store-btns" data-reveal style={d(200)}>
              <AppStoreCta variant="store" />
              <PlayStoreCta />
            </div>
            <StoreOfferCta variant="store" />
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
                style={{ ...d(230), margin: "6px auto 34px" }}
              >
                <p className="store-sub" style={{ marginBottom: 10 }}>
                  {t("marketing:home.store.androidNext")}
                </p>
                <WaitlistForm />
              </div>
            )}
            <ul className="feat-grid" data-reveal style={d(260)}>
              <li>
                <CheckIcon />
                {t("marketing:home.feature.offline")}
              </li>
              <li>
                <CheckIcon />
                {t("marketing:home.feature.barcode")}
              </li>
              <li>
                <CheckIcon />
                {t("marketing:home.feature.health")}
              </li>
              <li>
                <CheckIcon />
                {t("marketing:home.feature.prs")}
              </li>
              <li>
                <CheckIcon />
                {t("marketing:home.feature.timer")}
              </li>
              <li>
                <CheckIcon />
                {t("marketing:home.fuel.snap")}
              </li>
              <li>
                <CheckIcon />
                {t("marketing:home.feature.coach")}
              </li>
              <li>
                <CheckIcon />
                {t("marketing:home.feature.subscription")}
              </li>
            </ul>
          </div>
        </section>
      </div>
    </MarketingLayout>
  );
}

export default Home;
