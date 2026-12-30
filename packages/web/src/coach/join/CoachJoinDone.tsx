import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { sendEmailChoice } from "@/lib/emailChoice";
import { useT } from "@/lib/useT";
import { SUPPORT_MAILTO } from "@/marketing/config";
import "../coach.css";
import { getAccessToken } from "../api/coachAuth";
import { isCoachApiError } from "../api/coachApi";
import { coachCheckoutStatus } from "../api/coachCheckout";
import { Loading, Notice } from "../ui/parts";
import { AuthBrand } from "../shell/authParts";

/**
 * `/coach/join/done?session_id=…` — Stripe returns here after payment. Polls
 * the checkout until the webhook has made the account a coach, then opens
 * the setup checklist. Paid but slow is said plainly, never as a failure.
 */
export const POLL_MS = 2000;
/** After this, say it is taking longer (keep polling). */
export const SLOW_AFTER_MS = 60_000;

export type JoinDoneState =
  | "waiting"
  | "slow"
  | "expired"
  | "signedOut"
  | "notFound"
  | "missing";

export function JoinDoneView({ state }: { state: JoinDoneState }) {
  const t = useT();
  return (
    <div className="persistence-coach">
      <main
        className="center-page"
        style={{
          flexDirection: "column",
          gap: 12,
          maxWidth: 420,
          margin: "0 auto",
        }}
      >
        <AuthBrand />
        {state === "waiting" && (
          <Loading label={t("webCoachTools:join.settingUp")} />
        )}
        {state === "slow" && (
          <Notice tone="info">
            {t("webCoachTools:join.slow")}{" "}
            <a className="lk" href={SUPPORT_MAILTO}>
              {t("webCoachTools:join.contactSupport")}
            </a>
            .
          </Notice>
        )}
        {state === "expired" && (
          <>
            <Notice tone="error">{t("webCoachTools:join.expired")}</Notice>
            <Link className="lk" to="/coach/join">
              {t("webCoachTools:join.chooseAgain")}
            </Link>
          </>
        )}
        {state === "signedOut" && (
          <>
            <Notice tone="info">
              {t("webCoachTools:join.signInToFinish")}
            </Notice>
            <Link className="lk" to="/coach/login">
              {t("webCoachTools:join.signIn")}
            </Link>
          </>
        )}
        {(state === "notFound" || state === "missing") && (
          <>
            <Notice tone="error">{t("webCoachTools:join.notFound")}</Notice>
            <Link className="lk" to="/coach/login">
              {t("webCoachTools:join.signIn")}
            </Link>
          </>
        )}
      </main>
    </div>
  );
}

export function CoachJoinDone() {
  const location = useLocation();
  const navigate = useNavigate();
  const sessionId = new URLSearchParams(location.search).get("session_id");
  const [state, setState] = useState<JoinDoneState>(
    sessionId ? "waiting" : "missing",
  );
  const started = useRef<number | null>(null);
  const answerSent = useRef(false);

  const check = useCallback(async (): Promise<boolean> => {
    if (!sessionId) return false;
    try {
      const status = await coachCheckoutStatus(sessionId);
      // Paid (the plan may still be on its way): now the marketing-email
      // answer counts. Never awaited.
      if (status.status === "completed" && !answerSent.current) {
        answerSent.current = true;
        void sendEmailChoice("coach_sign_up", () => getAccessToken());
      }
      if (status.accessReady) {
        void navigate("/coach/you/setup", { replace: true });
        return false;
      }
      if (status.status === "expired") {
        setState("expired");
        return false;
      }
    } catch (e) {
      if (isCoachApiError(e) && e.status === 401) {
        setState("signedOut");
        return false;
      }
      if (isCoachApiError(e) && e.status === 404) {
        setState("notFound");
        return false;
      }
      // Anything else is a blip: keep trying.
    }
    started.current ??= Date.now();
    if (Date.now() - started.current >= SLOW_AFTER_MS) setState("slow");
    return true;
  }, [sessionId, navigate]);

  useEffect(() => {
    if (!sessionId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let live = true;
    const tick = async () => {
      const again = await check();
      if (live && again) timer = setTimeout(() => void tick(), POLL_MS);
    };
    void tick();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, check]);

  return <JoinDoneView state={state} />;
}
