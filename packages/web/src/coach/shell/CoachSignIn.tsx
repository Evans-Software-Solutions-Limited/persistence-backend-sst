import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Type } from "@sinclair/typebox";
import { useForm, type Resolver } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";
import { messageAt, schemaResolver, trimmed } from "@/lib/form";
import { COACH_JOIN_PATH, afterSignIn } from "@/lib/coachPlans";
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
  const busy = state === "signingIn" || state === "sending";
  return (
    <AuthPage
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <AuthBrand />
      <h1 className="h1">Sign in</h1>
      {state === "sent" ? (
        <p className="sub">
          Check your email. We sent a sign-in link to{" "}
          <b style={{ color: "var(--ink)" }}>{email}</b>.
        </p>
      ) : (
        <>
          <div>
            <label className="fl" htmlFor="coach-email">
              Email
            </label>
            <input
              id="coach-email"
              className="fld"
              type="email"
              autoComplete="email"
              placeholder="your@email.com"
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? "coach-email-err" : undefined}
              value={email}
              onChange={(e) => onEmail(e.target.value)}
            />
            {emailError ? (
              <FieldError id="coach-email-err">{emailError}</FieldError>
            ) : (
              <span className="hint">
                Use the email of the account you coach from.
              </span>
            )}
          </div>
          <div>
            <label className="fl" htmlFor="coach-password">
              Password
            </label>
            <input
              id="coach-password"
              className="fld"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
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
                Forgot password?
              </Link>
            </div>
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <button className="btn v sm" type="submit" disabled={busy}>
            {state === "signingIn" ? "Signing in..." : "Sign in"}
          </button>
          <Divider />
          <button
            className="btn ghost sm"
            type="button"
            disabled={busy || !email.trim()}
            onClick={onSendLink}
          >
            {state === "sending" ? "Sending…" : "Email me a sign-in link"}
          </button>
          <p className="sub" style={{ textAlign: "center" }}>
            New to coaching on Persistence?{" "}
            <Link className="lk" to={COACH_JOIN_PATH}>
              Get a coach plan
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
  errorMessage: "Enter the email of the account you coach from.",
});

/** Sign in: email and a password, as on the app (PER-162). */
const passwordResolver = schemaResolver<SignInValues>(
  Type.Object({
    email: emailField,
    password: Type.String({
      minLength: 1,
      errorMessage: "Please enter email and password",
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
      saveSession(session);
      void navigate(next, { replace: true });
    } catch (e) {
      refused(e, "Sign in failed");
    }
  });

  const submitLink = form.handleSubmit(async (values) => {
    setState("sending");
    setError(null);
    try {
      await sendMagicLink(
        values.email.trim(),
        `${window.location.origin}/coach/callback${joining ? "?next=join" : ""}`,
      );
      setState("sent");
    } catch (e) {
      refused(e, "Sign-in failed");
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
  const location = useLocation();
  const navigate = useNavigate();
  const parsed = useMemo(
    () => parseCallbackHash(location.hash),
    [location.hash],
  );
  const error = parsed.session ? null : parsed.error;
  useEffect(() => {
    if (!parsed.session) return;
    saveSession(parsed.session);
    void navigate(
      parsed.recovery ? "/coach/reset-password" : afterSignIn(location.search),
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
              Back to sign in
            </a>
          </>
        ) : (
          <p className="sub" role="status">
            Signing you in…
          </p>
        )}
      </main>
    </div>
  );
}
