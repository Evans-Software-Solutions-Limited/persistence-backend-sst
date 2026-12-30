import { displayLocale } from "@/lib/locale";
import { useT } from "@/lib/useT";
import { membershipTierLabel, isCoachMembership } from "@/lib/membershipTier";
import { useOpenApp } from "@/lib/useOpenApp";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { EmailChoiceBox } from "@/components/EmailChoiceBox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  IconArrowRight,
  IconBrandApple,
  IconCheck,
  IconShieldCheck,
  IconTicket,
} from "@tabler/icons-react";
import type { EmailChoiceControl } from "@/lib/useEmailChoice";
import { useRedemption } from "./useRedemption";
import "./redemption.css";

function Field({
  label,
  id,
  children,
}: {
  label: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <div className="redeem-field">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function AccountForm({
  email,
  busy,
  authenticate,
  emailLink,
  apple,
  setEmail,
  emailChoice,
}: {
  email: string;
  busy: boolean;
  authenticate: (mode: "signin" | "signup", password: string) => Promise<void>;
  emailLink: () => Promise<void>;
  apple: () => Promise<void>;
  setEmail: (email: string) => void;
  emailChoice: EmailChoiceControl;
}) {
  const t = useT();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (mode === "signup" && !consent) return;
    void authenticate(mode, password).finally(() => setPassword(""));
  }
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => void apple()}
      >
        <IconBrandApple size={20} aria-hidden="true" />
        {t("marketing:redeem.apple")}
      </Button>
      <p className="redeem-small">
        {t("marketing:redeem.appleBefore")}{" "}
        <a href="/terms" target="_blank" rel="noreferrer">
          {t("marketing:redeem.terms")}
        </a>{" "}
        {t("marketing:redeem.acknowledge")}{" "}
        <a href="/privacy" target="_blank" rel="noreferrer">
          {t("marketing:redeem.privacy")}
        </a>
        {t("marketing:redeem.privacyAfter")}
      </p>
      <p className="redeem-small">{t("marketing:redeem.orEmail")}</p>
      <div
        className="redeem-segments"
        role="group"
        aria-label={t("marketing:redeem.options")}
      >
        <button
          type="button"
          aria-pressed={mode === "signin"}
          disabled={busy}
          onClick={() => {
            setMode("signin");
            setPassword("");
          }}
        >
          {t("marketing:redeem.signIn")}
        </button>
        <button
          type="button"
          aria-pressed={mode === "signup"}
          disabled={busy}
          onClick={() => {
            setMode("signup");
            setPassword("");
          }}
        >
          {t("marketing:redeem.create")}
        </button>
      </div>
      <form onSubmit={submit}>
        <Field id="account-email" label={t("marketing:redeem.accountEmail")}>
          <Input
            id="account-email"
            type="email"
            required
            autoComplete="email"
            maxLength={254}
            value={email}
            disabled={busy}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field
          id="redeem-password"
          label={
            mode === "signup"
              ? t("marketing:redeem.createPassword")
              : t("marketing:redeem.password")
          }
        >
          <Input
            id="redeem-password"
            type="password"
            required
            minLength={mode === "signup" ? 8 : 1}
            autoComplete={
              mode === "signup" ? "new-password" : "current-password"
            }
            value={password}
            disabled={busy}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {mode === "signup" && (
          <p className="redeem-small">{t("marketing:redeem.passwordHint")}</p>
        )}
        {mode === "signup" && (
          <label className="redeem-check">
            <input
              type="checkbox"
              checked={consent}
              required
              disabled={busy}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span>
              {t("marketing:redeem.agree")}{" "}
              <a href="/terms" target="_blank" rel="noreferrer">
                {t("marketing:redeem.terms")}
              </a>{" "}
              {t("marketing:redeem.agreeAcknowledge")}{" "}
              <a href="/privacy" target="_blank" rel="noreferrer">
                {t("marketing:redeem.privacy")}
              </a>
              {t("marketing:redeem.privacyAfter")}
            </span>
          </label>
        )}
        {emailChoice.show && (
          <EmailChoiceBox
            variant="offer"
            label={t("marketing:redeem.emailUpdatesBox")}
            checked={emailChoice.ticked}
            disabled={busy}
            onChange={emailChoice.setTicked}
          />
        )}
        <Button type="submit" disabled={busy}>
          {busy
            ? t("marketing:redeem.wait")
            : mode === "signup"
              ? t("marketing:redeem.createMine")
              : t("marketing:redeem.signIn")}
          <IconArrowRight size={18} />
        </Button>
      </form>
      {mode === "signin" && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void emailLink()}
        >
          {t("marketing:redeem.emailLink")}
        </Button>
      )}
      <p className="redeem-small">{t("marketing:redeem.sameAccount")}</p>
    </>
  );
}

export default function RedeemPage() {
  const t = useT();
  const flow = useRedemption();
  const destination = useOpenApp();
  const [otp, setOtp] = useState("");
  useEffect(() => {
    const previous = document.title;
    document.title = t("marketing:redeem.tab");
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.append(meta);
    const referrer = document.createElement("meta");
    referrer.name = "referrer";
    referrer.content = "no-referrer";
    document.head.append(referrer);
    return () => {
      document.title = previous;
      meta.remove();
      referrer.remove();
    };
  }, [t]);
  const submit = (action: () => Promise<void>) => (e: FormEvent) => {
    e.preventDefault();
    void action();
  };
  return (
    <main className="redemption-page">
      <header className="redeem-brand">
        <a href="/">
          <img
            src="/web-app-manifest-192x192.png"
            alt=""
            width={48}
            height={48}
          />
          <span>
            {t("marketing:app.name")}
            <small>{t("marketing:redeem.business")}</small>
          </span>
        </a>
      </header>
      <div className="redeem-grid">
        <section className="redeem-intro">
          <span className="redeem-eyebrow">
            {t("marketing:redeem.eyebrow")}
          </span>
          <h1>
            {t("marketing:redeem.line1")}
            <br />
            <em>{t("marketing:redeem.line2")}</em>
          </h1>
          <p>{t("marketing:redeem.intro")}</p>
          <div className="redeem-trust">
            <IconShieldCheck size={22} />
            <span>{t("marketing:redeem.trust")}</span>
          </div>
        </section>
        <section
          className="redeem-card"
          aria-label={t("marketing:redeem.region")}
          aria-busy={flow.busy}
        >
          <IconTicket size={26} className="redeem-accent" aria-hidden="true" />
          <h2>
            {flow.stage === "complete"
              ? t("marketing:redeem.title.complete")
              : flow.stage === "account"
                ? t("marketing:redeem.title.account")
                : flow.stage === "verify"
                  ? t("marketing:redeem.title.verify")
                  : flow.stage === "confirm"
                    ? t("marketing:redeem.title.confirm")
                    : t("marketing:redeem.title.details")}
          </h2>
          {flow.error && (
            <p role="alert" className="redeem-error">
              {flow.error}
            </p>
          )}
          {flow.notice && (
            <p role="status" className="redeem-notice">
              {flow.notice}
            </p>
          )}
          {flow.retryableSignIn && (
            <Button
              type="button"
              disabled={flow.busy}
              onClick={() => void flow.retrySignIn()}
            >
              {t("marketing:redeem.retry")}
            </Button>
          )}
          {flow.stage === "details" && (
            <form onSubmit={submit(flow.details)}>
              <p>{t("marketing:redeem.enterCode")}</p>
              <Field id="voucher-code" label={t("marketing:redeem.code")}>
                <Input
                  id="voucher-code"
                  required
                  maxLength={100}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  value={flow.draft.code}
                  disabled={flow.busy}
                  onChange={(e) =>
                    flow.setDraft({ ...flow.draft, code: e.target.value })
                  }
                />
              </Field>
              {flow.requiresEligibilityEmail && (
                <>
                  <Field
                    id="eligibility-email"
                    label={t("marketing:redeem.eligibilityEmail")}
                  >
                    <Input
                      id="eligibility-email"
                      type="email"
                      required
                      autoComplete="email"
                      maxLength={254}
                      value={flow.draft.eligibilityEmail}
                      disabled={flow.busy}
                      onChange={(e) =>
                        flow.setDraft({
                          ...flow.draft,
                          eligibilityEmail: e.target.value,
                        })
                      }
                    />
                  </Field>
                  <p className="redeem-small">
                    {t("marketing:redeem.restricted")}
                  </p>
                </>
              )}
              {flow.account && (
                <p className="redeem-small">
                  {t("marketing:redeem.signedInAs")}{" "}
                  <strong className="redeem-email">{flow.account.email}</strong>
                </p>
              )}
              <Button type="submit" disabled={flow.busy}>
                {flow.busy
                  ? t("marketing:redeem.wait")
                  : t("marketing:redeem.continue")}
                <IconArrowRight size={18} />
              </Button>
            </form>
          )}
          {flow.stage === "account" && (
            <AccountForm
              email={flow.draft.accountEmail}
              busy={flow.busy}
              authenticate={flow.authenticate}
              emailLink={flow.emailLink}
              apple={flow.apple}
              emailChoice={flow.emailChoice}
              setEmail={(accountEmail) =>
                flow.setDraft({ ...flow.draft, accountEmail })
              }
            />
          )}
          {flow.stage === "verify" && flow.challenge && (
            <form onSubmit={submit(() => flow.verify(otp))}>
              <p>
                {t("marketing:redeem.sentBefore")}{" "}
                <strong className="redeem-email">
                  {flow.challenge.eligibilityEmail}
                </strong>
                {t("marketing:redeem.belongsBefore")}{" "}
                <strong className="redeem-email">
                  {flow.challenge.accountEmail}
                </strong>
                .
              </p>
              <Field id="eligibility-otp" label={t("marketing:redeem.otp")}>
                <Input
                  id="eligibility-otp"
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  disabled={flow.busy}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                />
              </Field>
              <Button type="submit" disabled={flow.busy}>
                {flow.busy
                  ? t("marketing:redeem.verifying")
                  : t("marketing:redeem.verify")}
              </Button>
              <p className="redeem-small">
                {t("marketing:redeem.codeExpired")}
              </p>
            </form>
          )}
          {flow.stage === "confirm" && flow.challenge && (
            <>
              <p>{t("marketing:redeem.verified")}</p>
              <dl className="redeem-summary">
                <dt>{t("marketing:redeem.providedBy")}</dt>
                <dd>{flow.challenge.businessName}</dd>
                <dt>{t("marketing:redeem.membership")}</dt>
                <dd>
                  {membershipTierLabel(flow.challenge.tierName)} ·{" "}
                  {t("marketing:redeem.months", {
                    count: flow.challenge.months,
                  })}
                </dd>
                <dt>{t("marketing:redeem.eligibilityEmail")}</dt>
                <dd>{flow.challenge.eligibilityEmail}</dd>
                <dt>{t("marketing:redeem.account")}</dt>
                <dd>{flow.challenge.accountEmail}</dd>
              </dl>
              <p className="redeem-small">{t("marketing:redeem.startsNow")}</p>
              {isCoachMembership(flow.challenge.tierName) ? (
                <p className="redeem-small">
                  {t("marketing:redeem.coachActivates")}
                </p>
              ) : null}
              {flow.emailChoice.show && (
                <EmailChoiceBox
                  variant="offer"
                  label={t("marketing:redeem.emailUpdatesBox")}
                  checked={flow.emailChoice.ticked}
                  disabled={flow.busy}
                  onChange={flow.emailChoice.setTicked}
                />
              )}
              <Button
                type="button"
                disabled={flow.busy}
                onClick={() => void flow.redeem()}
              >
                {flow.busy
                  ? t("marketing:redeem.activating")
                  : t("marketing:redeem.activate")}
                <IconCheck size={18} />
              </Button>
            </>
          )}
          {flow.stage === "complete" && flow.result && (
            <>
              <div className="redeem-success">
                <IconCheck size={28} />
              </div>
              <p>
                {membershipTierLabel(flow.result.tierName)}{" "}
                {t("marketing:redeem.activeFor")}{" "}
                <strong className="redeem-email">
                  {flow.result.accountEmail}
                </strong>
                .
              </p>
              <p>
                {t("marketing:redeem.until")}{" "}
                {new Date(flow.result.expiresAt).toLocaleDateString(
                  displayLocale("en-GB"),
                  {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  },
                )}
                .
              </p>
              {isCoachMembership(flow.result.tierName) ? (
                <p className="redeem-small">
                  {t("marketing:redeem.coachReady")}
                </p>
              ) : null}
              <Button asChild>
                <a href={destination.href} onClick={destination.onClick}>
                  {destination.label}
                  <IconArrowRight size={18} />
                </a>
              </Button>
              <p className="redeem-small">{t("marketing:redeem.signInHint")}</p>
              <a href={destination.storeHref} className="redeem-text-link">
                {t("marketing:store.getApp")}
              </a>
            </>
          )}
          {flow.stage !== "complete" && flow.stage !== "details" && (
            <button
              type="button"
              className="redeem-text-link"
              disabled={flow.busy}
              onClick={() => {
                setOtp("");
                flow.restart();
              }}
            >
              {t("marketing:redeem.edit")}
            </button>
          )}
          {flow.account && flow.stage !== "complete" && (
            <button
              type="button"
              className="redeem-text-link"
              disabled={flow.busy}
              onClick={flow.changeAccount}
            >
              {t("marketing:redeem.change")}
            </button>
          )}
          <footer className="redeem-footer">
            {t("marketing:redeem.help")}{" "}
            <a href="/support">{t("marketing:redeem.contact")}</a>
          </footer>
        </section>
      </div>
    </main>
  );
}
