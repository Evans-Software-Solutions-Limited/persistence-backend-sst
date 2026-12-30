import { t } from "@persistence/i18n";
import { useEffect, useRef, useState } from "react";
import { sendEmailChoice, signInFromForm } from "@/lib/emailChoice";
import { useEmailChoice } from "@/lib/useEmailChoice";
import * as auth from "./auth";
import { voucherApi, type Challenge, type Redemption } from "./api";
import {
  clearDraft,
  loadDraft,
  saveDraft,
  type RedemptionDraft,
} from "./draft";

export function useRedemption() {
  const [draft, setDraft] = useState(loadDraft);
  const [eligibilityCode, setEligibilityCode] = useState<string | null>(null);
  const requiresEligibilityEmail = eligibilityCode === draft.code.trim();
  const [account, setAccount] = useState<auth.MembershipAccount | null>(null);
  const [stage, setStage] = useState<
    "details" | "account" | "verify" | "confirm" | "complete"
  >("details");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [result, setResult] = useState<Redemption | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retryableSignIn, setRetryableSignIn] = useState(false);
  // The opt-in box sits on the account form, and on the confirm step for
  // anyone who never saw that (PER-266).
  const emailChoice = useEmailChoice(
    "voucher_redeem",
    stage === "account" ? "account" : stage === "confirm" ? "pay" : null,
    // The account form is for whoever signs in next, not who is signed in.
    stage === "account" ? undefined : account?.id,
  );
  const startup = useRef<Promise<auth.MembershipAccount | null> | null>(null);
  const [callback] = useState(() =>
    window.location.pathname.replace(/\/+$/, "") === "/redeem/callback"
      ? { hash: window.location.hash, search: window.location.search }
      : null,
  );

  useEffect(() => {
    let alive = true;
    // Remove credentials before any provider/API requests or navigation.
    if (window.location.pathname.replace(/\/+$/, "") === "/redeem/callback")
      window.history.replaceState(null, "", "/redeem/callback");
    startup.current ??= callback?.search
      ? auth.completeAppleCallback(callback.search, callback.hash)
      : callback?.hash
        ? auth.completeCallback(callback.hash)
        : auth.currentAccount();
    startup.current
      .then((a) => {
        if (alive) {
          setAccount(a);
          if (a)
            setDraft((current) => ({
              ...current,
              accountEmail: a.email,
            }));
        }
      })
      .catch((e) => {
        if (alive) {
          const retryable = auth.isRetryableAuthError(e);
          setRetryableSignIn(retryable);
          if (!retryable) auth.signOut();
          setError(
            retryable && e instanceof Error
              ? e.message
              : t("marketing:redeem.error.notVerified"),
          );
        }
      })
      .finally(() => {
        if (alive) setBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [callback]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : t("common:somethingWentWrongRetry"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function prepare(next: RedemptionDraft) {
    const proof = await voucherApi.prepare(
      next.code.trim(),
      next.eligibilityEmail.trim().toLowerCase() || undefined,
    );
    setChallenge(proof);
    setStage(proof.verified ? "confirm" : "verify");
  }

  const details = () =>
    run(async () => {
      const code = draft.code.trim();
      const checked = await voucherApi.check(code);
      setEligibilityCode(checked.requiresEligibilityEmail ? code : null);
      if (
        checked.requiresEligibilityEmail &&
        (!requiresEligibilityEmail || !draft.eligibilityEmail.trim())
      )
        return;
      const next = {
        ...draft,
        code,
        eligibilityEmail: checked.requiresEligibilityEmail
          ? draft.eligibilityEmail.trim().toLowerCase()
          : "",
        accountEmail: draft.accountEmail.trim().toLowerCase(),
      };
      // An email-specific preflight also prevents duplicate/ineligible attempts before auth.
      await voucherApi.check(
        next.code,
        next.eligibilityEmail || account?.email || undefined,
      );
      saveDraft(next);
      setDraft(next);
      setChallenge(null);
      if (account?.email.toLowerCase() === next.accountEmail)
        await prepare(next);
      else {
        // The opt-in starts unticked every time the account form opens: an
        // earlier tick may be someone else's, and ticked means subscribe.
        emailChoice.reset();
        setStage("account");
      }
    });

  async function recheckBeforeAuth(apple = false) {
    try {
      await voucherApi.check(
        draft.code,
        draft.eligibilityEmail ||
          (apple ? undefined : draft.accountEmail || undefined),
      );
    } catch (e) {
      setStage("details");
      throw e;
    }
  }

  const fromForm = <T>(signIn: () => Promise<T>) =>
    signInFromForm("voucher_redeem", signIn, auth.isRetryableAuthError);

  const apple = () =>
    run(async () => {
      await recheckBeforeAuth(true);
      saveDraft(draft);
      const url = await fromForm(() => auth.appleOAuthUrl());
      setAccount(null);
      setChallenge(null);
      window.location.assign(url);
    });

  const retrySignIn = () =>
    run(async () => {
      try {
        const a = await auth.currentAccount();
        setAccount(a);
        if (a) setDraft((current) => ({ ...current, accountEmail: a.email }));
        setRetryableSignIn(false);
      } catch (e) {
        const retryable = auth.isRetryableAuthError(e);
        setRetryableSignIn(retryable);
        if (!retryable) auth.signOut();
        throw e;
      }
    });

  const authenticate = (mode: "signin" | "signup", password: string) =>
    run(async () => {
      if (!draft.accountEmail.trim())
        throw new Error(t("marketing:redeem.error.enterEmail"));
      saveDraft(draft);
      await recheckBeforeAuth();
      const address = draft.accountEmail.trim().toLowerCase();
      const a = await fromForm(() =>
        mode === "signup"
          ? auth.signUp(address, password)
          : auth.signIn(address, password),
      );
      if (!a) {
        setNotice(t("marketing:redeem.error.checkEmail"));
        return;
      }
      setAccount(a);
      setDraft((current) => ({ ...current, accountEmail: a.email }));
      // Show authenticated identity before allowing any grant to that account.
      setStage("details");
      setNotice(t("marketing:redeem.error.signedIn", { email: a.email }));
    });

  const emailLink = () =>
    run(async () => {
      if (!draft.accountEmail.trim())
        throw new Error(t("marketing:redeem.error.enterEmail"));
      saveDraft(draft);
      await recheckBeforeAuth();
      await fromForm(() =>
        auth.sendSignInLink(draft.accountEmail.trim().toLowerCase()),
      );
      setNotice(t("marketing:redeem.error.linkOnWay"));
    });

  const verify = (otp: string) =>
    run(async () => {
      if (!challenge) return;
      const proof = await voucherApi.verify(challenge.challengeId, otp.trim());
      setChallenge(proof);
      if (proof.verified) setStage("confirm");
    });
  const redeem = () =>
    run(async () => {
      if (!challenge?.verified) return;
      const completed = await voucherApi.redeem(challenge.challengeId);
      clearDraft();
      setResult(completed);
      setStage("complete");
      // Redeemed: a ticked box counts now. Never awaited.
      void sendEmailChoice(
        "voucher_redeem",
        async () => (await auth.activeSession()).accessToken,
      );
    });
  const restart = () => {
    setChallenge(null);
    setError("");
    setNotice("");
    setStage("details");
  };
  const changeAccount = () => {
    auth.signOut();
    emailChoice.reset();
    setRetryableSignIn(false);
    setAccount(null);
    setDraft((current) => ({ ...current, accountEmail: "" }));
    restart();
  };
  return {
    draft,
    setDraft,
    emailChoice,
    requiresEligibilityEmail,
    account,
    stage,
    challenge,
    result,
    busy,
    error,
    notice,
    details,
    authenticate,
    emailLink,
    apple,
    retrySignIn,
    retryableSignIn,
    verify,
    redeem,
    restart,
    changeAccount,
  };
}
