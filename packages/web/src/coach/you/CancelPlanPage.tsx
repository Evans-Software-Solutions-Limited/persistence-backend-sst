import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { COACH_CANCEL_SIGN_IN_PATH } from "@/lib/coachPlans";
import { useT } from "@/lib/useT";
import { onSignedOut } from "../api/coachAuth";
import { COACH_NETWORK_MODE, coachKeys } from "../hooks/coachQueries";
import { AuthBrand, AuthPage } from "../shell/authParts";
import { Loading, Notice } from "../ui/parts";
import "../coach.css";
import { useYouApi, youKeys } from "./api";
import { CancelPlanContainer } from "./CancelPlanContainer";
import { storeLabel, webPlanLine } from "./lib";

/**
 * `/coach/cancel`: cancel a plan bought by card on this website. Outside the
 * workspace on purpose. A coach whose card failed is sent away from the
 * workspace, You included, while Stripe can still take the payment, so they
 * need a way to cancel that doesn't ask for coach access. The terms, support
 * and pricing pages link here.
 */
export function CancelPlanPage() {
  const t = useT();
  const api = useYouApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [cancelling, setCancelling] = useState(false);
  // As CoachLayout: drop this account's data, so the next one to sign in here
  // never sees its plan.
  useEffect(
    () =>
      onSignedOut(() => {
        queryClient.removeQueries({ queryKey: coachKeys.all });
        void navigate(COACH_CANCEL_SIGN_IN_PATH, { replace: true });
      }),
    [queryClient, navigate],
  );
  const management = useQuery({
    queryKey: youKeys.management,
    queryFn: () => api.management(),
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  const { link, webPlan } = management.data ?? { link: null, webPlan: null };

  return (
    <AuthPage onSubmit={(e) => e.preventDefault()}>
      <AuthBrand />
      <h1 className="h1">{t("webCoachTools:you.cancelPlan.open")}</h1>
      {management.isPending ? (
        <Loading label={t("webCoachTools:you.cancelPlan.loading")} />
      ) : management.isError ? (
        <>
          <Notice tone="error">
            {t("webCoachTools:you.cancelPlan.loadFailed")}
          </Notice>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => void management.refetch()}
          >
            {t("common:tryAgain")}
          </button>
        </>
      ) : webPlan ? (
        <>
          <p className="sub" role="status" style={{ margin: 0 }}>
            {webPlanLine(webPlan)}
          </p>
          {!webPlan.cancelled && (
            <button
              type="button"
              className="btn v sm"
              onClick={() => setCancelling(true)}
            >
              {t("webCoachTools:you.cancelPlan.open")}
            </button>
          )}
        </>
      ) : (
        <p className="sub" style={{ margin: 0 }}>
          {t("webCoachTools:you.cancelPlan.none")}{" "}
          {link && (
            <a className="lk" href={link.managementUrl}>
              {storeLabel(link.store)}
            </a>
          )}
        </p>
      )}
      <Link className="lk" to="/coach/today">
        {t("webCoachTools:join.openWorkspace")}
      </Link>
      {cancelling && webPlan && !webPlan.cancelled && (
        <CancelPlanContainer
          plan={webPlan}
          onClose={() => setCancelling(false)}
        />
      )}
    </AuthPage>
  );
}
