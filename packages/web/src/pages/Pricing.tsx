import type { Translate } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
import { planText } from "@/lib/planText";
import { useLanguage, useT } from "@/lib/useT";
import { useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  annualSaving,
  ctaFor,
  monthlyEquivalent,
  staticTierPricing,
  tiersFor,
  type BillingCadence,
  type CatalogTier,
  type SubscriptionAudience,
  type TierPricing,
} from "@persistence/subscription-catalog";
import {
  IconBuildingSkyscraper,
  IconCheck,
  IconInfoCircle,
  IconSparkles,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { MarketingLayout } from "@/marketing/MarketingLayout";
import { downloadSectionPath } from "@/marketing/campaign";
import { TEAMS_MAILTO } from "@/marketing/config";
import { useMedia, useReveal } from "@/marketing/hooks";
import { PEOPLE } from "@/marketing/phone/data";
import { useSeo } from "@/marketing/seo";
import {
  COACH_CANCEL_PATH,
  COACH_JOIN_PATH,
  COACH_SIGN_IN_PATH,
} from "@/lib/coachPlans";
import { fetchLiveTierPricing } from "@/lib/tierPricing";

const audienceTabs = (
  t: Translate,
): readonly {
  id: SubscriptionAudience;
  label: string;
  eyebrow: string;
  title: string;
  description: string;
}[] => [
  {
    id: "consumer",
    label: t("marketing:pricing.tab.consumer.label"),
    eyebrow: t("marketing:pricing.tab.consumer.eyebrow"),
    title: t("marketing:pricing.tab.consumer.title"),
    description: t("marketing:pricing.tab.consumer.body"),
  },
  {
    id: "coach",
    label: t("marketing:pricing.tab.coach.label"),
    eyebrow: t("marketing:pricing.tab.coach.eyebrow"),
    title: t("marketing:pricing.tab.coach.title"),
    description: t("marketing:pricing.tab.coach.body"),
  },
  {
    id: "org",
    label: t("marketing:pricing.tab.org.label"),
    eyebrow: t("marketing:pricing.tab.org.eyebrow"),
    title: t("marketing:pricing.tab.org.title"),
    description: t("marketing:pricing.tab.org.body"),
  },
];

function Price({
  tier,
  pricing = staticTierPricing(tier),
  cadence = "monthly",
  compact = false,
  monthlyEquivalentOnly = false,
}: {
  tier: CatalogTier;
  pricing?: TierPricing;
  cadence?: BillingCadence;
  compact?: boolean;
  monthlyEquivalentOnly?: boolean;
}) {
  const t = useT();
  // "£4.99", and "4,99 £" in German.
  const poundFirst = useLanguage() === "en";
  if (tier.invoiced) {
    return (
      <span className="catalog-price invoiced">
        {t("marketing:pricing.invoiced")}
      </span>
    );
  }

  const annual = cadence === "annual" && pricing.annual !== null;
  const value = monthlyEquivalentOnly
    ? monthlyEquivalent(pricing)
    : annual
      ? pricing.annual
      : pricing.monthly;
  const provisional = annual ? tier.provisionalAnnual : tier.provisionalMonthly;

  if (value === null) {
    return (
      <span className="catalog-price unavailable">
        {t("marketing:pricing.unavailable")}
      </span>
    );
  }

  const formatted = value.toLocaleString(displayLocale("en-GB"), {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  });

  return (
    <span
      className={`catalog-price${compact ? " compact" : ""}${
        provisional ? " provisional" : ""
      }`}
      title={provisional ? t("marketing:pricing.provisional") : undefined}
    >
      {poundFirst && <span className="currency">£</span>}
      <span className="amount">
        {formatted}
        {provisional && <sup>*</sup>}
      </span>
      {!poundFirst && <span className="currency">{"\u00a0£"}</span>}
      {value !== 0 && (
        <span className="unit">
          {annual && !monthlyEquivalentOnly
            ? t("marketing:pricing.perYear")
            : t("marketing:pricing.perMonth")}
        </span>
      )}
    </span>
  );
}

function CadenceToggle({
  cadence,
  onChange,
}: {
  cadence: BillingCadence;
  onChange: (cadence: BillingCadence) => void;
}) {
  const t = useT();
  return (
    <div
      className="catalog-cadence"
      aria-label={t("marketing:pricing.cadence")}
    >
      {(["monthly", "annual"] as const).map((value) => (
        <button
          key={value}
          type="button"
          className={cadence === value ? "active" : undefined}
          onClick={() => onChange(value)}
        >
          {value === "monthly"
            ? t("marketing:pricing.monthly")
            : t("marketing:pricing.annual")}
          {value === "annual" && <span>{t("marketing:pricing.save")}</span>}
        </button>
      ))}
    </div>
  );
}

function SuiteLine({ included }: { included: boolean }) {
  const t = useT();
  return (
    <div className={`suite-line ${included ? "included" : "excluded"}`}>
      {included ? <IconSparkles size={16} /> : <IconX size={16} />}
      <span>
        {included
          ? t("marketing:pricing.includesSuite")
          : t("marketing:pricing.noSuite")}
      </span>
    </div>
  );
}

function IapCta({ tier }: { tier: CatalogTier }) {
  const t = useT();
  return (
    <Link
      to={downloadSectionPath("/pricing")}
      className={`btn btn-block ${tier.highlight ? "btn-accent" : "btn-line"}`}
    >
      {t("marketing:store.getApp")}
    </Link>
  );
}

/** The button on a plan sold on the web. `ctaFor` picks which one. */
function webCtaText(tier: CatalogTier, t: Translate): string {
  const cta = ctaFor(tier);
  if (cta.kind === "contact") return t("marketing:pricing.talkToUs");
  if (cta.kind === "trial") return t("marketing:pricing.startTrial");
  if (cta.kind === "buy") return t("marketing:pricing.buy");
  return cta.label;
}

function WebCta({ tier }: { tier: CatalogTier }) {
  const t = useT();
  return (
    <a
      href={TEAMS_MAILTO}
      className={`btn btn-block ${tier.highlight ? "btn-accent" : "btn-line"}`}
    >
      {webCtaText(tier, t)}
    </a>
  );
}

/**
 * The personal plans' cards lead with what sets each one apart, in words of
 * their own. Everywhere else a plan is described as the app describes it.
 */
function cardText(tier: CatalogTier, t: Translate) {
  if (tier.id === "free") {
    return {
      ...planText(tier, t),
      tagline: t("marketing:pricing.card.free"),
    };
  }
  if (tier.id === "premium") {
    return {
      tagline: t("marketing:pricing.card.premium"),
      highlight: {
        title: t("marketing:nav.together"),
        body: t("marketing:home.hero.step.togetherBody"),
        faces: true,
      },
      features: [
        t("marketing:plans.premium.feature1"),
        t("marketing:plans.premium.feature2"),
        t("marketing:plans.premium.feature3"),
      ],
    };
  }
  if (tier.id === "premium_plus") {
    return {
      tagline: t("marketing:pricing.card.premiumPlus"),
      highlight: {
        title: t("marketing:pricing.card.suite"),
        body: t("marketing:pricing.card.suiteBody"),
        faces: false,
      },
      features: [
        t("marketing:pricing.card.allPremium"),
        t("marketing:plans.premium_plus.feature2"),
        t("marketing:plans.premium_plus.feature3"),
      ],
    };
  }
  return planText(tier, t);
}

function PlanFeature({ children }: { children: ReactNode }) {
  return (
    <li>
      <IconCheck className="chk" size={17} />
      <span>{children}</span>
    </li>
  );
}

function PlanCard({
  tier,
  pricing,
  cadence,
}: {
  tier: CatalogTier;
  pricing: TierPricing;
  cadence: BillingCadence;
}) {
  const t = useT();
  const text = cardText(tier, t);
  const highlight = "highlight" in text ? text.highlight : null;
  const saving = annualSaving(pricing);
  const equivalent = monthlyEquivalent(pricing);
  const isAnnual = cadence === "annual" && pricing.annual !== null;

  return (
    <article
      className={`plan catalog-plan${tier.highlight ? " flagship" : ""}${
        tier.audience === "coach" ? " coach" : ""
      }${highlight?.faces ? " together" : ""}`}
      data-testid={`pricing-tier-${tier.id}`}
    >
      {tier.highlight && (
        <span
          className={`plan-ribbon ${tier.audience === "org" ? "cyan" : "gold"}`}
        >
          {tier.audience === "consumer"
            ? t("marketing:pricing.mostComplete")
            : t("marketing:pricing.recommended")}
        </span>
      )}
      <div className="plan-name-row">
        <div>
          <div className="plan-name">{tier.name}</div>
          <div className="plan-status">{text.tagline}</div>
        </div>
        {tier.clients !== null && (
          <span className="seats">
            <IconUsers size={15} />
            {typeof tier.clients === "number"
              ? t("marketing:pricing.upTo", { number: tier.clients })
              : tier.clients}
          </span>
        )}
      </div>

      <Price tier={tier} pricing={pricing} cadence={cadence} />
      <div className="plan-sub">
        {tier.invoiced ? (
          t("marketing:pricing.custom")
        ) : isAnnual && equivalent !== null ? (
          <>
            <Price
              tier={tier}
              pricing={pricing}
              cadence="annual"
              compact
              monthlyEquivalentOnly
            />{" "}
            {t("marketing:pricing.billedAnnually")}
            {saving
              ? ` · ${t("marketing:pricing.savePercent", { percent: saving })}`
              : ""}
          </>
        ) : tier.id === "free" ? (
          t("marketing:pricing.freeForever")
        ) : pricing.monthly === null ? (
          t("marketing:pricing.noLivePrice")
        ) : (
          t("marketing:pricing.billedMonthly")
        )}
      </div>

      {tier.audience !== "consumer" && <SuiteLine included={tier.suite} />}
      {highlight && (
        <div className="plan-highlight">
          {highlight.faces && (
            <span className="plan-faces" aria-hidden="true">
              {Object.values(PEOPLE).map(({ initials, color }) => (
                <i key={initials} style={{ borderColor: color }}>
                  {initials}
                </i>
              ))}
            </span>
          )}
          <span>
            <b>{highlight.title}</b>
            {highlight.body}
          </span>
        </div>
      )}
      <ul className="plan-feats">
        {text.features.map((feature) => (
          <PlanFeature key={feature}>{feature}</PlanFeature>
        ))}
      </ul>

      {tier.rail === "web" ? <WebCta tier={tier} /> : <IapCta tier={tier} />}
    </article>
  );
}

const matrixRows = (
  t: Translate,
): readonly {
  label: string;
  value: (tier: CatalogTier) => string | boolean;
}[] => [
  {
    label: t("marketing:pricing.row.tracking"),
    value: () => true,
  },
  // Every paid plan lifts the Free cap of 3 custom workouts, lets you build
  // your own meal plans (PER-133) and opens Train Together (server:
  // `togetherEligibility`).
  {
    label: t("marketing:pricing.row.unlimited"),
    value: (tier) => tier.id !== "free",
  },
  {
    label: t("marketing:pricing.row.mealPlans"),
    value: (tier) => tier.id !== "free",
  },
  {
    label: t("marketing:pricing.row.together"),
    value: (tier) => tier.id !== "free",
  },
  // PER-103: Premium has no AI. Premium+ and every coach plan carry
  // `ai_access`, including Start Up Coach, which has no adaptive suite.
  {
    label: t("marketing:pricing.row.ai"),
    value: (tier) => tier.id === "premium_plus" || tier.audience === "coach",
  },
  {
    label: t("marketing:pricing.row.suite"),
    value: (tier) => tier.suite,
  },
  {
    label: t("marketing:pricing.row.coach"),
    value: (tier) => tier.audience === "coach",
  },
  {
    label: t("marketing:pricing.row.capacity"),
    value: (tier) =>
      tier.audience === "coach" && tier.clients !== null
        ? String(tier.clients)
        : "—",
  },
];

function MatrixValue({ value }: { value: string | boolean }) {
  const t = useT();
  if (value === true) {
    return <IconCheck aria-label={t("marketing:pricing.included")} size={17} />;
  }
  if (value === false) {
    return <span aria-label={t("marketing:pricing.notIncluded")}>—</span>;
  }
  return value;
}

/** On a phone, one plan at a time instead of a table to scroll sideways. */
function PlanPicker({ tiers }: { tiers: readonly CatalogTier[] }) {
  const t = useT();
  const [picked, setPicked] = useState(
    () => tiers.find((tier) => tier.id === "premium") ?? tiers[0]!,
  );
  return (
    <>
      <div
        className="plan-picker"
        role="group"
        aria-labelledby="tier-matrix-title"
      >
        {tiers.map((tier) => (
          <button
            key={tier.id}
            type="button"
            aria-pressed={tier.id === picked.id}
            onClick={() => setPicked(tier)}
          >
            {tier.name}
          </button>
        ))}
      </div>
      <dl className="plan-picked" aria-live="polite">
        {matrixRows(t).map((row) => {
          const value = row.value(picked);
          const included = value !== false && value !== "—";
          return (
            <div key={row.label} className={included ? undefined : "no"}>
              <dt>{row.label}</dt>
              <dd>
                {included ? (
                  <MatrixValue value={value} />
                ) : (
                  t("marketing:pricing.notIncluded")
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </>
  );
}

function TierMatrix() {
  const t = useT();
  const onePlan = useMedia("(max-width: 760px)");
  const tiers = [...tiersFor("consumer"), ...tiersFor("coach")];
  return (
    <section
      className="catalog-matrix-section"
      aria-labelledby="tier-matrix-title"
    >
      <div className="sec-head center">
        <span className="kicker c-accent center">
          {t("marketing:pricing.compare")}
        </span>
        <h2 className="disp" id="tier-matrix-title">
          {t("marketing:pricing.ladder")}{" "}
          <span className="it">{t("marketing:pricing.clearly")}</span>
        </h2>
      </div>
      {onePlan ? (
        <PlanPicker tiers={tiers} />
      ) : (
        <div className="catalog-matrix-wrap">
          <table className="catalog-matrix">
            <thead>
              <tr>
                <th>{t("marketing:pricing.feature")}</th>
                {tiers.map((tier) => (
                  <th key={tier.id}>{tier.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrixRows(t).map((row) => (
                <tr key={row.label}>
                  <th>{row.label}</th>
                  {tiers.map((tier) => {
                    return (
                      <td key={tier.id}>
                        <MatrixValue value={row.value(tier)} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/**
 * `?for=coaches` opens the Coaches tab directly (PER-146: the coach plans
 * page). Anything else opens Individuals, as before.
 */
function audienceFromSearch(value: string | null): SubscriptionAudience {
  return value === "coaches" ? "coach" : "consumer";
}

export function Pricing() {
  const t = useT();
  const revealRef = useReveal<HTMLDivElement>();
  const [searchParams] = useSearchParams();
  // Sent here by /coach without coach access (PER-146).
  const fromCoachPlatform = searchParams.get("from") === "coach";
  const [audience, setAudience] = useState<SubscriptionAudience>(() =>
    audienceFromSearch(searchParams.get("for")),
  );
  const [cadence, setCadence] = useState<BillingCadence>("annual");
  const tabs = audienceTabs(t);
  const active = tabs.find((tab) => tab.id === audience)!;
  const tiers = useMemo(() => tiersFor(audience), [audience]);
  const livePricingQuery = useQuery({
    queryKey: ["public-subscription-tier-pricing"],
    queryFn: fetchLiveTierPricing,
    staleTime: 5 * 60 * 1000,
  });
  const provisionalAnnuals = tiers.some((tier) => tier.provisionalAnnual);

  useSeo({
    title: t("marketing:pricing.seo.title"),
    description: t("marketing:pricing.seo.description"),
    path: "/pricing",
  });

  return (
    <MarketingLayout current="pricing">
      <div ref={revealRef} className="catalog-page">
        <section className="ph catalog-hero">
          <div className="c">
            <span className="kicker c-accent center">
              {t("marketing:pricing.kicker")}
            </span>
            <h1 className="disp">
              {t("marketing:pricing.titleBefore")}{" "}
              <span className="it">{t("marketing:pricing.titleAccent")}</span>{" "}
              {t("marketing:pricing.titleAfter")}
            </h1>
            <p className="ph-sub">{t("marketing:pricing.body")}</p>

            <div
              className="catalog-tabs"
              role="tablist"
              aria-label={t("marketing:pricing.audience")}
            >
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={audience === tab.id}
                  className={audience === tab.id ? "active" : undefined}
                  onClick={() => setAudience(tab.id)}
                >
                  {tab.id === "org" && <IconBuildingSkyscraper size={16} />}
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="sec-pad catalog-plans" id={audience}>
          <div className="c">
            <div className="catalog-section-head">
              <div className="sec-head">
                <span className="kicker c-accent">{active.eyebrow}</span>
                <h2 className="disp">{active.title}</h2>
                <p>{active.description}</p>
              </div>
              {audience !== "org" && (
                <CadenceToggle cadence={cadence} onChange={setCadence} />
              )}
            </div>

            {fromCoachPlatform && audience === "coach" && (
              <div className="catalog-note coach-access-note" role="status">
                <IconInfoCircle size={18} />
                <span>
                  <b>{t("marketing:pricing.needsPlan")}</b>{" "}
                  <a href={COACH_JOIN_PATH}>
                    {t("marketing:pricing.chooseHere")}
                  </a>{" "}
                  {t("marketing:pricing.payOr")}{" "}
                  <a href={COACH_SIGN_IN_PATH}>
                    {t("marketing:pricing.signInAgain")}
                  </a>
                  .{" "}
                  <a href={COACH_CANCEL_PATH}>
                    {t("marketing:pricing.cancelCard")}
                  </a>
                </span>
              </div>
            )}

            {audience === "coach" && !fromCoachPlatform && (
              <div className="catalog-note coach-join-note">
                <IconInfoCircle size={18} />
                <span>
                  <b>{t("marketing:pricing.fromComputer")}</b>{" "}
                  <a href={COACH_JOIN_PATH}>
                    {t("marketing:pricing.getOnWeb")}
                  </a>{" "}
                  {t("marketing:pricing.payOrApp")}
                </span>
              </div>
            )}

            {audience !== "consumer" && (
              <div className="suite-definition">
                <IconSparkles size={17} />
                <span>
                  <b>{t("marketing:pricing.suite")}</b>{" "}
                  {t("marketing:pricing.suiteIs")}
                </span>
              </div>
            )}

            <div className={`plans catalog-grid ${audience}`}>
              {tiers.map((tier) => (
                <PlanCard
                  key={tier.id}
                  tier={tier}
                  pricing={
                    tier.rail === "iap"
                      ? (livePricingQuery.data?.[tier.id] ??
                        staticTierPricing(tier))
                      : staticTierPricing(tier)
                  }
                  cadence={cadence}
                />
              ))}
            </div>

            {provisionalAnnuals && (
              <p className="catalog-provisional-note">
                {t("marketing:pricing.provisionalNote")}
              </p>
            )}

            <div className="catalog-note">
              <IconInfoCircle size={18} />
              <span>
                <b>{t("marketing:pricing.nutrition")}</b>{" "}
                {t("marketing:pricing.nutritionBody")}
              </span>
            </div>

            {audience === "org" && import.meta.env.DEV && (
              <p className="catalog-admin-link">
                {t("marketing:pricing.managing")}{" "}
                <Link to="/org-admin">{t("marketing:pricing.openAdmin")}</Link>
              </p>
            )}
          </div>
        </section>

        <div className="c">
          <TierMatrix />
        </div>

        <section className="sec-pad faq" id="faq">
          <div className="c">
            <div className="sec-head center">
              <h2 className="disp">
                {t("marketing:pricing.faq.before")}{" "}
                <span className="it">{t("marketing:pricing.faq.accent")}</span>
              </h2>
            </div>
            <div className="faq-grid">
              <div className="faq-item">
                <h4>{t("marketing:pricing.faq.suite")}</h4>
                <p>{t("marketing:pricing.faq.suiteBody")}</p>
              </div>
              <div className="faq-item">
                <h4>{t("marketing:pricing.faq.buy")}</h4>
                <p>
                  {t("marketing:pricing.faq.buyBefore")}{" "}
                  <a href={COACH_JOIN_PATH}>
                    {t("marketing:pricing.faq.buyLink")}
                  </a>{" "}
                  {t("marketing:pricing.faq.buyAfter")}
                </p>
              </div>
              <div className="faq-item">
                <h4>{t("marketing:pricing.faq.private")}</h4>
                <p>{t("marketing:pricing.faq.privateBody")}</p>
              </div>
              <div className="faq-item">
                <h4>{t("marketing:pricing.faq.addOn")}</h4>
                <p>{t("marketing:pricing.faq.addOnBody")}</p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </MarketingLayout>
  );
}

export default Pricing;
