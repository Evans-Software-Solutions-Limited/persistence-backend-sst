import { useState, useCallback } from "react";
import { Platform } from "react-native";
import { useRouter, type Href } from "expo-router";
import {
  answerFor,
  holdEmailAnswer,
} from "@/application/emailUpdates/emailUpdates";
import type { OAuthProvider } from "@/domain/ports/auth.port";
import { useAuth } from "@/ui/hooks/useAuth";
import { SignUpPresenter } from "@/ui/presenters/SignUpPresenter";
import { t } from "@persistence/i18n";

export function SignUpContainer() {
  const router = useRouter();
  const { signUp, signInWithOAuth, signInWithApple } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  // PER-266: "Email me…". Optional, and never ticked for them.
  const [emailUpdates, setEmailUpdates] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<OAuthProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);
  // Hint only — see useAuth().signUp. Swaps the confirmation copy for
  // "sign in instead" guidance; never blocks the flow.
  const [mayAlreadyExist, setMayAlreadyExist] = useState(false);

  const handleSubmit = useCallback(async () => {
    setError(null);

    if (!email.trim() || !password.trim() || !confirmPassword.trim()) {
      setError(t("account:auth.needAll"));
      return;
    }

    if (password !== confirmPassword) {
      setError(t("account:auth.passwordsDiffer"));
      return;
    }

    if (password.length < 6) {
      setError(t("account:auth.tooShort"));
      return;
    }

    setIsLoading(true);
    // Kept before signing up, so it is there when the session appears. Only
    // the email form asks: Google and Apple sign-ups get the pop-up instead.
    const forget = await holdEmailAnswer(
      email,
      answerFor(emailUpdates, "app_sign_up"),
    );
    try {
      const { confirmationRequired, mayAlreadyExist: exists } = await signUp(
        email,
        password,
      );
      // That address may be someone's account already: record nothing.
      if (exists) await forget();
      if (confirmationRequired) {
        setMayAlreadyExist(exists);
        setConfirmationSent(true);
      } else {
        // M10: post-sign-up routes through Subscription Selection so
        // the user picks a tier before landing in the app. AuthGate
        // whitelists this route for signed-in users.
        // Cast required until `.expo/types/router.d.ts` regenerates on
        // first `expo start` after the new routes landed (see M0
        // SMOKE_TEST.md § Known-acceptable failures for the same pattern).
        router.push("/(auth)/subscription-selection" as Href);
      }
    } catch (err) {
      await forget();
      setError(
        err instanceof Error ? err.message : t("account:auth.signUpFailed"),
      );
    } finally {
      setIsLoading(false);
    }
  }, [email, password, confirmPassword, emailUpdates, signUp, router]);

  const handleOAuth = useCallback(
    async (provider: OAuthProvider) => {
      setError(null);
      setOauthLoading(provider);
      try {
        // On iOS, Apple goes through the native Sign in with Apple sheet
        // (App Store requirement); everything else uses the web OAuth flow.
        if (provider === "apple" && Platform.OS === "ios") {
          await signInWithApple();
        } else {
          await signInWithOAuth(provider);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : t("account:auth.signInFailed"),
        );
      } finally {
        setOauthLoading(null);
      }
    },
    [signInWithOAuth, signInWithApple],
  );

  const handleSignIn = useCallback(() => {
    router.push("/(auth)/sign-in");
  }, [router]);

  return (
    <SignUpPresenter
      email={email}
      password={password}
      confirmPassword={confirmPassword}
      emailUpdates={emailUpdates}
      onEmailUpdatesChange={setEmailUpdates}
      onEmailChange={setEmail}
      onPasswordChange={setPassword}
      onConfirmPasswordChange={setConfirmPassword}
      onSubmit={handleSubmit}
      onOAuth={handleOAuth}
      onSignIn={handleSignIn}
      isLoading={isLoading}
      oauthLoading={oauthLoading}
      error={error}
      confirmationSent={confirmationSent}
      mayAlreadyExist={mayAlreadyExist}
    />
  );
}
