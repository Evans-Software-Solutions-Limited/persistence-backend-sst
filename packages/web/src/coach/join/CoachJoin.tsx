import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ADAPTIVE_SUITE_PLAIN,
  COACH_CLIENT_BANDS,
  catalogTier,
  recommendCoachTier,
  type CoachClientBand,
  type CoachTierId,
  type TierPricing,
} from "@persistence/subscription-catalog";
import { messageAt } from "@/lib/form";
import { fetchLiveTierPricing } from "@/lib/tierPricing";
import "../coach.css";
import {
  CoachAuthError,
  getAccessToken,
  loadSession,
  saveSession,
  signOut,
  signUpWithPassword,
} from "../api/coachAuth";
import { newIdempotencyKey } from "../api/coachApi";
import {
  checkoutRefusalCode,
  checkoutRefusalMessage,
  startCoachCheckout,
} from "../api/coachCheckout";
import { Loading, Notice } from "../ui/parts";
import { AuthBrand, AuthPage, FieldError } from "../shell/authParts";
import {
  COACH_TIER_ORDER,
  accountResolver,
  joinCallbackUrl,
  priceLabel,
  questionsResolver,
  type JoinAccountValues,
  type JoinPlanValues,
  type JoinQuestionValues,
} from "./joinLib";

/**
 * Web coach sign-up and checkout (Brad, 9 Dec 2026). No design board exists;
 * it reuses the coach sign-in's layout and fields.
 *
 *   account → two questions → plans (recommended first) → Stripe Checkout
 *
 * Pay first: no trial and no free coach tier. Stripe returns to
 * `/coach/join/done`, which waits for the plan and opens `/coach/you/setup`.
 */

const BAND_LABEL: Record<CoachClientBand, string> = {
  "1_5": "1–5 clients",
  "6_15": "6–15 clients",
  "16_30": "16–30 clients",
};

// ─── Step 1: account ─────────────────────────────────────────────────────────

export interface JoinAccountViewProps {
  values: JoinAccountValues;
  onChange: (field: keyof JoinAccountValues, value: string) => void;
  onSubmit: () => void;
  busy: boolean;
  errors: Partial<Record<keyof JoinAccountValues, string>>;
  error: string | null;
}

export function JoinAccountView({
  values,
  onChange,
  onSubmit,
  busy,
  errors,
  error,
}: JoinAccountViewProps) {
  const field = (
    name: keyof JoinAccountValues,
    label: string,
    type: string,
    autoComplete: string,
  ) => (
    <div>
      <label className="fl" htmlFor={`join-${name}`}>
        {label}
      </label>
      <input
        id={`join-${name}`}
        className="fld"
        type={type}
        autoComplete={autoComplete}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `join-${name}-err` : undefined}
        value={values[name]}
        onChange={(e) => onChange(name, e.target.value)}
      />
      {errors[name] && (
        <FieldError id={`join-${name}-err`}>{errors[name]}</FieldError>
      )}
    </div>
  );
  return (
    <AuthPage
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <AuthBrand />
      <h1 className="h1">Get a coach plan</h1>
      <p className="sub">
        Create your account, tell us how you coach, and pay by card. You'll be
        in your coach workspace in a few minutes.
      </p>
      {field("email", "Email", "email", "email")}
      {field("password", "Password", "password", "new-password")}
      {field("confirmPassword", "Confirm password", "password", "new-password")}
      {error && <Notice tone="error">{error}</Notice>}
      <button className="btn v sm" type="submit" disabled={busy}>
        {busy ? "Creating account…" : "Create account"}
      </button>
      <p className="sub">
        Already have a Persistence account?{" "}
        <Link className="lk" to="/coach/login?next=join">
          Sign in
        </Link>
      </p>
    </AuthPage>
  );
}

export function JoinCheckEmailView({
  email,
  mayAlreadyExist,
}: {
  email: string;
  mayAlreadyExist: boolean;
}) {
  return (
    <AuthPage onSubmit={(e) => e.preventDefault()}>
      <AuthBrand />
      <h1 className="h1">Check your email</h1>
      <p className="sub">
        We sent a link to <b style={{ color: "var(--ink)" }}>{email}</b>. Open
        it in this browser to confirm your email and choose your plan.
      </p>
      {mayAlreadyExist && (
        <Notice tone="info">
          If you already have an account with this email, no link was sent.{" "}
          <Link className="lk" to="/coach/login?next=join">
            Sign in instead
          </Link>
          .
        </Notice>
      )}
    </AuthPage>
  );
}

// ─── Step 2: two questions ───────────────────────────────────────────────────

export interface JoinQuestionsViewProps {
  values: JoinQuestionValues;
  onChange: <K extends keyof JoinQuestionValues>(
    field: K,
    value: JoinQuestionValues[K],
  ) => void;
  onSubmit: () => void;
  errors: Partial<Record<keyof JoinQuestionValues, string>>;
  email: string | null;
  onSignOut: () => void;
  notice: string | null;
}

function Choice({
  name,
  value,
  checked,
  label,
  onSelect,
}: {
  name: string;
  value: string;
  checked: boolean;
  label: string;
  onSelect: () => void;
}) {
  return (
    <label className={`chip${checked ? " on" : ""}`}>
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onSelect}
        style={{ position: "absolute", opacity: 0, pointerEvents: "none" }}
      />
      {label}
    </label>
  );
}

function SignedInAs({
  email,
  onSignOut,
}: {
  email: string | null;
  onSignOut: () => void;
}) {
  if (!email) return null;
  return (
    <p className="sub">
      Signed in as <b style={{ color: "var(--ink)" }}>{email}</b> ·{" "}
      <button type="button" className="lk" onClick={onSignOut}>
        Not you?
      </button>
    </p>
  );
}

export function JoinQuestionsView({
  values,
  onChange,
  onSubmit,
  errors,
  email,
  onSignOut,
  notice,
}: JoinQuestionsViewProps) {
  return (
    <AuthPage
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <AuthBrand />
      <h1 className="h1">How do you coach?</h1>
      <SignedInAs email={email} onSignOut={onSignOut} />
      {notice && <Notice tone="info">{notice}</Notice>}
      <fieldset
        style={{ border: 0, padding: 0, margin: 0 }}
        aria-describedby={errors.band ? "join-band-err" : undefined}
      >
        <legend className="fl">How many clients do you coach?</legend>
        <div className="chips">
          {COACH_CLIENT_BANDS.map((band) => (
            <Choice
              key={band}
              name="band"
              value={band}
              checked={values.band === band}
              label={BAND_LABEL[band]}
              onSelect={() => onChange("band", band)}
            />
          ))}
        </div>
        {errors.band && (
          <FieldError id="join-band-err">{errors.band}</FieldError>
        )}
      </fieldset>
      <fieldset
        style={{ border: 0, padding: 0, margin: 0 }}
        aria-describedby={errors.trainsSelf ? "join-trains-err" : undefined}
      >
        <legend className="fl">Will you train with the app yourself?</legend>
        <div className="chips">
          <Choice
            name="trainsSelf"
            value="yes"
            checked={values.trainsSelf === "yes"}
            label="Yes"
            onSelect={() => onChange("trainsSelf", "yes")}
          />
          <Choice
            name="trainsSelf"
            value="no"
            checked={values.trainsSelf === "no"}
            label="No"
            onSelect={() => onChange("trainsSelf", "no")}
          />
        </div>
        {errors.trainsSelf && (
          <FieldError id="join-trains-err">{errors.trainsSelf}</FieldError>
        )}
      </fieldset>
      <button className="btn v sm" type="submit">
        See my plan
      </button>
    </AuthPage>
  );
}

// ─── Step 3: plans ───────────────────────────────────────────────────────────

export interface JoinPlansViewProps {
  recommended: CoachTierId;
  values: JoinPlanValues;
  onChange: <K extends keyof JoinPlanValues>(
    field: K,
    value: JoinPlanValues[K],
  ) => void;
  pricing: Readonly<Record<string, TierPricing>> | undefined;
  pricingFailed: boolean;
  onBack: () => void;
  onSubmit: () => void;
  busy: boolean;
  error: string | null;
  /** The refusal is "already a coach": offer the workspace. */
  alreadyCoach: boolean;
  email: string | null;
  onSignOut: () => void;
}

export function JoinPlansView({
  recommended,
  values,
  onChange,
  pricing,
  pricingFailed,
  onBack,
  onSubmit,
  busy,
  error,
  alreadyCoach,
  email,
  onSignOut,
}: JoinPlansViewProps) {
  const order = [
    recommended,
    ...COACH_TIER_ORDER.filter((tier) => tier !== recommended),
  ];
  const selectedPrice = priceLabel(pricing?.[values.tier], values.cadence);
  return (
    <AuthPage
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <AuthBrand />
      <h1 className="h1">Choose your coach plan</h1>
      <SignedInAs email={email} onSignOut={onSignOut} />
      <div className="seg" role="radiogroup" aria-label="Billing">
        {(["monthly", "annual"] as const).map((cadence) => (
          <button
            key={cadence}
            type="button"
            role="radio"
            aria-checked={values.cadence === cadence}
            className={values.cadence === cadence ? "on" : undefined}
            onClick={() => onChange("cadence", cadence)}
          >
            {cadence === "annual" ? "Yearly" : "Monthly"}
          </button>
        ))}
      </div>
      {pricingFailed && (
        <Notice tone="error">
          We couldn't load prices. You'll see the price before you pay.
        </Notice>
      )}
      <div
        role="radiogroup"
        aria-label="Coach plans"
        style={{ display: "flex", flexDirection: "column", gap: 10 }}
      >
        {order.map((id) => {
          const tier = catalogTier(id);
          const selected = values.tier === id;
          const price = priceLabel(pricing?.[id], values.cadence);
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`join-plan-${id}`}
              onClick={() => onChange("tier", id)}
              className="card"
              style={{
                textAlign: "left",
                padding: 14,
                borderRadius: 12,
                border: `1px solid ${selected ? "var(--violet, #8b5cf6)" : "var(--line-2)"}`,
                background: "transparent",
                color: "inherit",
                cursor: "pointer",
              }}
            >
              {id === recommended && (
                <span className="pl plV" style={{ fontSize: 10 }}>
                  RECOMMENDED FOR YOU
                </span>
              )}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 8,
                  marginTop: id === recommended ? 6 : 0,
                }}
              >
                <b>{tier.name}</b>
                <span>{price ?? "—"}</span>
              </div>
              <span className="sub" style={{ display: "block" }}>
                Up to {tier.clients} clients
                {tier.suite ? ` · ${ADAPTIVE_SUITE_PLAIN}` : ""}
              </span>
              {id === recommended && (
                <ul
                  className="sub"
                  style={{ margin: "6px 0 0", paddingLeft: 18 }}
                >
                  {tier.features.map((feature) => (
                    <li key={feature}>{feature}</li>
                  ))}
                </ul>
              )}
            </button>
          );
        })}
      </div>
      {error && (
        <Notice tone="error">
          {error}
          {alreadyCoach && (
            <>
              {" "}
              <Link className="lk" to="/coach/today">
                Open your workspace
              </Link>
            </>
          )}
        </Notice>
      )}
      <button className="btn v sm" type="submit" disabled={busy}>
        {busy
          ? "Opening secure payment…"
          : `Continue to payment${selectedPrice ? ` · ${selectedPrice}` : ""}`}
      </button>
      <p className="sub">
        Paid by card through Stripe. Renews until you cancel. No trial.
      </p>
      <button type="button" className="btn ghost sm" onClick={onBack}>
        Back
      </button>
    </AuthPage>
  );
}

// ─── Container ───────────────────────────────────────────────────────────────

type Stage =
  | { kind: "checking" }
  | { kind: "account" }
  | { kind: "checkEmail"; email: string; mayAlreadyExist: boolean }
  | { kind: "questions" }
  | { kind: "plans"; recommended: CoachTierId };

export function CoachJoin() {
  const location = useLocation();
  const cancelled = new URLSearchParams(location.search).has("cancelled");
  const [stage, setStage] = useState<Stage>({ kind: "checking" });
  const [error, setError] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void getAccessToken().then((token) => {
      if (live) setStage({ kind: token ? "questions" : "account" });
    });
    return () => {
      live = false;
    };
  }, []);

  const account = useForm<JoinAccountValues>({
    resolver: accountResolver,
    defaultValues: { email: "", password: "", confirmPassword: "" },
  });
  const questions = useForm<JoinQuestionValues>({
    resolver: questionsResolver,
    defaultValues: { band: "", trainsSelf: "" },
  });
  const plans = useForm<JoinPlanValues>({
    defaultValues: { tier: "start_up_coach_plus", cadence: "annual" },
  });
  // One per Pay press, so a double click makes one Stripe Session.
  const attempt = useRef<string | null>(null);

  // Back from Stripe Checkout restores this page from the back/forward cache
  // as it was when it left: `busy` still true and the Pay button disabled.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      attempt.current = null;
      setBusy(false);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  const pricingQuery = useQuery({
    queryKey: ["public-subscription-tier-pricing"],
    queryFn: fetchLiveTierPricing,
    staleTime: 5 * 60 * 1000,
    enabled: stage.kind === "plans",
  });

  const createAccount = account.handleSubmit(async (values) => {
    setBusy(true);
    setError(null);
    try {
      const result = await signUpWithPassword(
        values.email.trim(),
        values.password,
        joinCallbackUrl(window.location.origin),
      );
      if (result.kind === "signedIn") {
        saveSession(result.session);
        setStage({ kind: "questions" });
      } else {
        setStage({
          kind: "checkEmail",
          email: values.email.trim(),
          mayAlreadyExist: result.mayAlreadyExist,
        });
      }
    } catch (e) {
      if (e instanceof CoachAuthError && e.field) {
        account.setError(e.field, { type: "server", message: e.message });
      } else {
        setError(e instanceof Error ? e.message : "Sign up failed");
      }
    } finally {
      setBusy(false);
    }
  });

  const answer = questions.handleSubmit((values) => {
    const recommended = recommendCoachTier(
      values.band === "" ? null : values.band,
      values.trainsSelf === "" ? null : values.trainsSelf === "yes",
    );
    plans.setValue("tier", recommended);
    setError(null);
    setRefusal(null);
    setStage({ kind: "plans", recommended });
  });

  const pay = plans.handleSubmit(async (values) => {
    setBusy(true);
    setError(null);
    setRefusal(null);
    attempt.current ??= newIdempotencyKey();
    try {
      const url = await startCoachCheckout({
        tier: values.tier,
        cadence: values.cadence,
        attemptId: attempt.current,
      });
      window.location.assign(url);
    } catch (e) {
      attempt.current = null;
      setRefusal(checkoutRefusalCode(e));
      setError(checkoutRefusalMessage(e));
      setBusy(false);
    }
  });

  const leave = async () => {
    await signOut();
    setError(null);
    setStage({ kind: "account" });
  };

  const email = useMemo(
    () =>
      stage.kind === "questions" || stage.kind === "plans"
        ? (loadSession()?.email ?? null)
        : null,
    [stage.kind],
  );

  switch (stage.kind) {
    case "checking":
      return (
        <div className="persistence-coach">
          <div className="center-page">
            <Loading label="Checking your session…" />
          </div>
        </div>
      );
    case "account": {
      const v = account.watch();
      const errs = account.formState.errors;
      return (
        <JoinAccountView
          values={v}
          onChange={(field, value) =>
            account.setValue(field, value, { shouldDirty: true })
          }
          onSubmit={() => void createAccount()}
          busy={busy}
          errors={{
            email: messageAt(errs, "email"),
            password: messageAt(errs, "password"),
            confirmPassword: messageAt(errs, "confirmPassword"),
          }}
          error={error}
        />
      );
    }
    case "checkEmail":
      return (
        <JoinCheckEmailView
          email={stage.email}
          mayAlreadyExist={stage.mayAlreadyExist}
        />
      );
    case "questions": {
      const errs = questions.formState.errors;
      return (
        <JoinQuestionsView
          values={questions.watch()}
          onChange={(field, value) =>
            // Typed by the view props; RHF's path generics cannot follow `K`.
            questions.setValue(field, value as never, { shouldDirty: true })
          }
          onSubmit={() => void answer()}
          errors={{
            band: messageAt(errs, "band"),
            trainsSelf: messageAt(errs, "trainsSelf"),
          }}
          email={email}
          onSignOut={() => void leave()}
          notice={
            cancelled ? "Payment cancelled. You haven't been charged." : null
          }
        />
      );
    }
    case "plans":
      return (
        <JoinPlansView
          recommended={stage.recommended}
          values={plans.watch()}
          onChange={(field, value) => {
            plans.setValue(field, value as never, { shouldDirty: true });
            attempt.current = null;
          }}
          pricing={pricingQuery.data}
          pricingFailed={pricingQuery.isError}
          onBack={() => setStage({ kind: "questions" })}
          onSubmit={() => void pay()}
          busy={busy}
          error={error}
          alreadyCoach={refusal === "already_coach"}
          email={email}
          onSignOut={() => void leave()}
        />
      );
  }
}
