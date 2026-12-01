import { useState, type FormEvent } from "react";
import { Type } from "@sinclair/typebox";
import { useForm } from "react-hook-form";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { messageAt, schemaResolver, trimmed } from "@/lib/form";
import {
  CoachAuthError,
  getAccessToken,
  loadSession,
  sendPasswordReset,
  updatePassword,
} from "../api/coachAuth";
import { Notice } from "../ui/parts";
import { AuthBrand, AuthPage, FieldError } from "./authParts";

/**
 * Forgot password on the coach website (PER-162): the app's flow and copy
 * (ForgotPasswordPresenter, SetNewPasswordPresenter). The reset email's link
 * returns to `/coach/callback`, which sends a reset link on to
 * `/coach/reset-password` to choose the new password.
 */

// ─── /coach/forgot-password ─────────────────────────────────────────────────

export interface CoachForgotPasswordViewProps {
  email: string;
  onEmail: (v: string) => void;
  onSubmit: () => void;
  sending: boolean;
  sent: boolean;
  emailError: string | null;
  error: string | null;
}

export function CoachForgotPasswordView({
  email,
  onEmail,
  onSubmit,
  sending,
  sent,
  emailError,
  error,
}: CoachForgotPasswordViewProps) {
  return (
    <AuthPage
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <AuthBrand />
      <h1 className="h1">Reset Password</h1>
      <p className="sub">
        {sent
          ? "Check your email for a reset link"
          : "Enter your email and we’ll send you a reset link"}
      </p>
      {sent ? (
        <>
          <p className="sub" role="status">
            We&apos;ve sent a password reset link to your email address.
          </p>
          <Link className="btn ghost sm" to="/coach/login" style={linkButton}>
            Back to Sign In
          </Link>
        </>
      ) : (
        <>
          <div>
            <label className="fl" htmlFor="coach-reset-email">
              Email
            </label>
            <input
              id="coach-reset-email"
              className="fld"
              type="email"
              autoComplete="email"
              placeholder="your@email.com"
              aria-invalid={emailError ? true : undefined}
              aria-describedby={
                emailError ? "coach-reset-email-err" : undefined
              }
              value={email}
              onChange={(e) => onEmail(e.target.value)}
            />
            {emailError && (
              <FieldError id="coach-reset-email-err">{emailError}</FieldError>
            )}
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <button className="btn v sm" type="submit" disabled={sending}>
            {sending ? "Sending..." : "Send Reset Link"}
          </button>
          <Link
            className="lk"
            to="/coach/login"
            style={{ alignSelf: "center" }}
          >
            ← Back to Sign In
          </Link>
        </>
      )}
    </AuthPage>
  );
}

/** A Link styled as a button: centred text, no underline. */
const linkButton = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  textDecoration: "none",
} as const;

const forgotResolver = schemaResolver<{ email: string }>(
  Type.Object({
    email: Type.String({
      pattern: String.raw`^[^\s@]+@[^\s@]+\.[^\s@]+$`,
      maxLength: 320,
      errorMessage: "Please enter your email address",
    }),
  }),
  { prepare: trimmed },
);

export function CoachForgotPassword() {
  const location = useLocation();
  const typed = (location.state as { email?: unknown } | null)?.email;
  const form = useForm<{ email: string }>({
    resolver: forgotResolver,
    defaultValues: { email: typeof typed === "string" ? typed : "" },
  });
  const email = form.watch("email");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = form.handleSubmit(async (values) => {
    setSending(true);
    setError(null);
    try {
      await sendPasswordReset(
        values.email.trim(),
        `${window.location.origin}/coach/callback`,
      );
      setSent(true);
    } catch (e) {
      if (e instanceof CoachAuthError && e.field === "email") {
        form.setError("email", { type: "server", message: e.message });
      } else {
        setError(e instanceof Error ? e.message : "Failed to send reset link");
      }
    } finally {
      setSending(false);
    }
  });
  return (
    <CoachForgotPasswordView
      email={email}
      onEmail={(v) => form.setValue("email", v, { shouldDirty: true })}
      onSubmit={() => void submit()}
      sending={sending}
      sent={sent}
      emailError={messageAt(form.formState.errors, "email") ?? null}
      error={error}
    />
  );
}

// ─── /coach/reset-password ──────────────────────────────────────────────────

export interface CoachSetPasswordViewProps {
  password: string;
  confirmPassword: string;
  onPassword: (v: string) => void;
  onConfirmPassword: (v: string) => void;
  onSubmit: () => void;
  saving: boolean;
  saved: boolean;
  passwordError: string | null;
  confirmError: string | null;
  error: string | null;
}

export function CoachSetPasswordView({
  password,
  confirmPassword,
  onPassword,
  onConfirmPassword,
  onSubmit,
  saving,
  saved,
  passwordError,
  confirmError,
  error,
}: CoachSetPasswordViewProps) {
  // As on the app: the confirm field says whether the two match as you type.
  const mismatch = confirmPassword.length > 0 && password !== confirmPassword;
  const confirmMessage =
    confirmError ?? (mismatch ? "Passwords do not match" : null);
  return (
    <AuthPage
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <AuthBrand />
      <h1 className="h1">Set a New Password</h1>
      <p className="sub" role={saved ? "status" : undefined}>
        {saved
          ? "Password updated — signing you in"
          : "Choose a new password for your account"}
      </p>
      {error && <Notice tone="error">{error}</Notice>}
      <div>
        <label className="fl" htmlFor="coach-new-password">
          New password
        </label>
        <input
          id="coach-new-password"
          className="fld"
          type="password"
          autoComplete="new-password"
          placeholder="Enter a new password"
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={
            passwordError ? "coach-new-password-err" : undefined
          }
          value={password}
          onChange={(e) => onPassword(e.target.value)}
        />
        {passwordError && (
          <FieldError id="coach-new-password-err">{passwordError}</FieldError>
        )}
      </div>
      <div>
        <label className="fl" htmlFor="coach-confirm-password">
          Confirm password
        </label>
        <input
          id="coach-confirm-password"
          className="fld"
          type="password"
          autoComplete="new-password"
          placeholder="Re-enter your new password"
          aria-invalid={confirmMessage ? true : undefined}
          aria-describedby={
            confirmMessage ? "coach-confirm-password-err" : undefined
          }
          value={confirmPassword}
          onChange={(e) => onConfirmPassword(e.target.value)}
        />
        {confirmMessage ? (
          <FieldError id="coach-confirm-password-err">
            {confirmMessage}
          </FieldError>
        ) : (
          confirmPassword.length > 0 && (
            <span className="hint">Passwords match</span>
          )
        )}
      </div>
      <button className="btn v sm" type="submit" disabled={saving || saved}>
        {saving ? "Saving..." : "Save Password"}
      </button>
    </AuthPage>
  );
}

interface SetPasswordValues {
  password: string;
  confirmPassword: string;
}

/** The app's rules: both fields, at least 6 characters, and they match. */
const setPasswordResolver = schemaResolver<SetPasswordValues>(
  Type.Object({
    password: Type.String({
      minLength: 6,
      pattern: String.raw`\S`,
      errorMessage: {
        StringMinLength: "Password must be at least 6 characters",
        StringPattern: "Please fill in both fields",
      },
    }),
    confirmPassword: Type.String({
      pattern: String.raw`\S`,
      errorMessage: "Please fill in both fields",
    }),
  }),
  {
    refine: (v: SetPasswordValues) => ({
      confirmPassword:
        v.password !== v.confirmPassword ? "Passwords do not match" : undefined,
    }),
  },
);

export function CoachSetPassword() {
  const navigate = useNavigate();
  const form = useForm<SetPasswordValues>({
    resolver: setPasswordResolver,
    defaultValues: { password: "", confirmPassword: "" },
  });
  const password = form.watch("password");
  const confirmPassword = form.watch("confirmPassword");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedIn] = useState(() => loadSession() !== null);

  const submit = form.handleSubmit(async (values) => {
    setSaving(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        void navigate("/coach/forgot-password", { replace: true });
        return;
      }
      await updatePassword(token, values.password);
      setSaved(true);
      // The reset link's session is already live: straight into the platform.
      void navigate("/coach/today", { replace: true });
    } catch (e) {
      if (e instanceof CoachAuthError && e.field === "password") {
        form.setError("password", { type: "server", message: e.message });
      } else {
        setError(e instanceof Error ? e.message : "Failed to set new password");
      }
    } finally {
      setSaving(false);
    }
  });

  // Reached without a reset link's session: ask for a new link.
  if (!signedIn) return <Navigate to="/coach/forgot-password" replace />;

  const errors = form.formState.errors;
  return (
    <CoachSetPasswordView
      password={password}
      confirmPassword={confirmPassword}
      onPassword={(v) => form.setValue("password", v, { shouldDirty: true })}
      onConfirmPassword={(v) =>
        form.setValue("confirmPassword", v, { shouldDirty: true })
      }
      onSubmit={() => void submit()}
      saving={saving}
      saved={saved}
      passwordError={messageAt(errors, "password") ?? null}
      confirmError={messageAt(errors, "confirmPassword") ?? null}
      error={error}
    />
  );
}
