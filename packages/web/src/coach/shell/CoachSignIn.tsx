import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { useForm, type Resolver } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";
import { messageAt, schemaResolver, trimmed } from "@/lib/form";
import {
  COACH_JOIN_PATH,
  afterCallback,
  afterSignIn,
  forgetJoinReturn,
  rememberJoinReturn,
} from "@/lib/coachPlans";
import { useT } from "@/lib/useT";
import "../coach.css";
import {
  CoachAuthError,
  parseCallbackHash,
  saveSession,
  sendMagicLink,
  signInWithPassword,
} from "../api/coachAuth";
import { Notice } from "../ui/parts";
import { AuthBrand, AuthPage, Divider, FieldError } from "./authParts";
import { discardUnclaimedEmailChoice } from "@/lib/emailChoice";

/**
 * Coach sign-in (PER-124, password added in PER-162). No canvas board exists
 * for it; it reuses the K layout's type and fields. Email and password as on
 * the app (same copy, "Forgot password?" included), or a magic link to an
 * existing account.
 */
export type CoachSignInState = "idle" | "signingIn" | "sending" | "sent";

export interface CoachSignInViewProps {
  email: string;
  password: string;
  onEmail: (v: string) => void;
  onPassword: (v: string) => void;
  /** Sign in with the password (the form's submit). */
  onSubmit: () => void;
  /** Email a magic link instead. */
  onSendLink: () => void;
  state: CoachSignInState;
  emailError: string | null;
  passwordError: string | null;
  /** A refusal that belongs to no one field. */
  error: string | null;
}

export function CoachSignInView({
  email,
  password,
  onEmail,
  onPassword,
  onSubmit,
  onSendLink,
  state,
  emailError,
  passwordError,
  error,
}: CoachSignInViewProps) {
  const t = useT();
  const busy = state === "signingIn" || state === "sending";
  return (
    <AuthPage
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <AuthBrand />
      <h1 className="h1">{t("webCoach:auth.signIn")}</h1>
      {state === "sent" ? (
        <p className="sub">
          {t("webCoach:auth.linkSent")}{" "}
          <b style={{ color: "var(--ink)" }}>{email}</b>.
        </p>
      ) : (
        <>
          <div>
            <label className="fl" htmlFor="coach-email">
              {t("webCoach:auth.email")}
            </label>
            <input
              id="coach-email"
              className="fld"
              type="email"
              autoComplete="email"
              placeholder={t("webCoach:auth.emailPlaceholder")}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? "coach-email-err" : undefined}
              value={email}
              onChange={(e) => onEmail(e.target.value)}
            />
            {emailError ? (
              <FieldError id="coach-email-err">{emailError}</FieldError>
            ) : (
              <span className="hint">{t("webCoach:auth.emailHint")}</span>
            )}
          </div>
          <div>
            <label className="fl" htmlFor="coach-password">
              {t("webCoach:auth.password")}
            </label>
            <input
              id="coach-password"
              className="fld"
              type="password"
              autoComplete="current-password"
              placeholder={t("webCoach:auth.passwordPlaceholder")}
              aria-invalid={passwordError ? true : undefined}
              aria-describedby={
                passwordError ? "coach-password-err" : undefined
              }
              value={password}
              onChange={(e) => onPassword(e.target.value)}
            />
            {passwordError && (
              <FieldError id="coach-password-err">{passwordError}</FieldError>
            )}
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                marginTop: 8,
              }}
            >
              <Link
                className="lk"
                to="/coach/forgot-password"
                state={{ email: email.trim() }}
              >
                {t("webCoach:auth.forgotPassword")}
              </Link>
            </div>
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <button className="btn v sm" type="submit" disabled={busy}>
            {state === "signingIn"
              ? t("webCoach:auth.signingIn")
              : t("webCoach:auth.signIn")}
          </button>
          <Divider />
          <button
            className="btn ghost sm"
            type="button"
            disabled={busy || !email.trim()}
            onClick={onSendLink}
          >
            {state === "sending"
              ? t("webCoach:say.sending")
              : t("webCoach:auth.emailLink")}
          </button>
          <p className="sub" style={{ textAlign: "center" }}>
            {t("webCoach:auth.newToCoaching")}{" "}
            <Link className="lk" to={COACH_JOIN_PATH}>
              {t("webCoach:auth.getPlan")}
            </Link>
          </p>
        </>
      )}
    </AuthPage>
  );
}

interface SignInValues {
  email: string;
  password: string;
}

/** The email must look like one (PER-147); the browser checks it too. */
const emailField = Type.String({
  pattern: String.raw`^[^\s@]+@[^\s@]+\.[^\s@]+$`,
  maxLength: 320,
  errorMessage: () => t("webCoach:auth.enterCoachEmail"),
});

/** Sign in: email and a password, as on the app (PER-162). */
const passwordResolver = schemaResolver<SignInValues>(
  Type.Object({
    email: emailField,
    password: Type.String({
      minLength: 1,
      errorMessage: () => t("webCoach:auth.enterEmailAndPassword"),
    }),
  }),
  // A password of spaces is empty, as on the app; the typed password is sent.
  { prepare: trimmed },
);

/** Magic link: only the email matters. */
const linkResolver = schemaResolver<SignInValues>(
  Type.Object({ email: emailField, password: Type.String() }),
  { prepare: trimmed },
);

export function CoachSignIn() {
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const next = afterSignIn(location.search);
  const joining = next === COACH_JOIN_PATH;
  // Which button submitted: the form checks the password only for Sign in.
  const mode = useRef<"password" | "link">("password");
  const resolver = useMemo<Resolver<SignInValues>>(
    () => (values, context, options) =>
      (mode.current === "password" ? passwordResolver : linkResolver)(
        values,
        context,
        options,
      ),
    [],
  );
  const form = useForm<SignInValues>({
    resolver,
    defaultValues: { email: "", password: "" },
  });
  const email = form.watch("email");
  const password = form.watch("password");
  const [state, setState] = useState<CoachSignInState>("idle");
  const [error, setError] = useState<string | null>(null);

  /** Land a refusal on its field, or the banner when it names none. */
  const refused = (e: unknown, fallback: string) => {
    if (e instanceof CoachAuthError && e.field) {
      form.setError(e.field, { type: "server", message: e.message });
    } else {
      setError(e instanceof Error ? e.message : fallback);
    }
    setState("idle");
  };

  const submitPassword = form.handleSubmit(async (values) => {
    setState("signingIn");
    setError(null);
    try {
      const session = await signInWithPassword(
        values.email.trim(),
        values.password,
      );
      // Not started from the join form: its unclaimed answer is nobody's.
      discardUnclaimedEmailChoice("coach_sign_up");
      saveSession(session);
      // Signed in by password: a link asked for earlier no longer decides.
      forgetJoinReturn();
      void navigate(next, { replace: true });
    } catch (e) {
      refused(e, t("webCoach:auth.signInFailed"));
    }
  });

  const submitLink = form.handleSubmit(async (values) => {
    setState("sending");
    setError(null);
    try {
      discardUnclaimedEmailChoice("coach_sign_up");
      // The return address has no query: see `rememberJoinReturn`.
      await sendMagicLink(
        values.email.trim(),
        `${window.location.origin}/coach/callback`,
      );
      // Only once a link is really on its way: a refused request must not
      // change where a link sent earlier goes.
      if (joining) rememberJoinReturn();
      else forgetJoinReturn();
      setState("sent");
    } catch (e) {
      refused(e, t("webCoach:auth.linkSignInFailed"));
    }
  });

  const run = (next: "password" | "link") => {
    mode.current = next;
    form.clearErrors();
    void (next === "password" ? submitPassword() : submitLink());
  };

  const errors = form.formState.errors;
  return (
    <CoachSignInView
      email={email}
      password={password}
      onEmail={(v) => form.setValue("email", v, { shouldDirty: true })}
      onPassword={(v) => form.setValue("password", v, { shouldDirty: true })}
      state={state}
      emailError={messageAt(errors, "email") ?? null}
      passwordError={messageAt(errors, "password") ?? null}
      error={error}
      onSubmit={() => run("password")}
      onSendLink={() => run("link")}
    />
  );
}

/**
 * `/coach/callback`: a magic link, or a password reset link (PER-162), lands
 * here with the tokens in the hash. A reset link goes on to set a password.
 */
export function CoachCallback() {
  const t = useT();
  const location = useLocation();
  const navigate = useNavigate();
  const parsed = useMemo(
    () => parseCallbackHash(location.hash),
    [location.hash],
  );
  // Parsed again for the text: its error is made in the language on screen.
  const error = parsed.session ? null : parseCallbackHash(location.hash).error;
  useEffect(() => {
    if (!parsed.session) return;
    saveSession(parsed.session);
    void navigate(
      parsed.recovery
        ? "/coach/reset-password"
        : parsed.signup
          ? COACH_JOIN_PATH
          : afterCallback(location.search),
      { replace: true },
    );
  }, [parsed, navigate, location.search]);
  return (
    <div className="persistence-coach">
      <main
        className="center-page"
        style={{ flexDirection: "column", gap: 12 }}
      >
        {error ? (
          <>
            <Notice tone="error">{error}</Notice>
            <a className="lk" href="/coach/login">
              {t("webCoach:auth.backToSignIn")}
            </a>
          </>
        ) : (
          <p className="sub" role="status">
            {t("webCoach:auth.signingYouIn")}
          </p>
        )}
      </main>
    </div>
  );
}
