import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { t } from "@persistence/i18n";
import { isCoachApiError, newIdempotencyKey } from "../api/coachApi";
import { sinceDate } from "../lib/settings";
import { useYouApi, youKeys } from "./api";
import { CancelPlanDialog } from "./CancelPlanDialog";
import type { PlanManagement, WebPlan } from "./types";

/**
 * Cancel plan for a coach who paid by card on the website. Mounted only while
 * the dialog is open, so each opening is a new cancel with its own key.
 * Pressing again after a lost answer repeats the same one; after a refusal
 * from Stripe it is a new one, because Stripe answers a used key with the
 * same failure.
 */
export function CancelPlanContainer({
  plan,
  onClose,
}: {
  plan: WebPlan;
  onClose: () => void;
}) {
  const api = useYouApi();
  const queryClient = useQueryClient();
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const done = await api.cancelPlan(plan.id, key);
      // A read already on its way back would show the plan as renewing.
      await queryClient.cancelQueries({ queryKey: youKeys.management });
      queryClient.setQueryData<PlanManagement>(youKeys.management, {
        link: null,
        webPlan: {
          ...plan,
          cancelled: true,
          periodEndsAt: done.subscription_ends_at,
        },
      });
      onClose();
    } catch (e) {
      const code = isCoachApiError(e) ? e.code : null;
      // Cancelled somewhere else since this page was read: show what's true.
      if (code === "subscription_already_cancelled") {
        void queryClient.invalidateQueries({ queryKey: youKeys.management });
        onClose();
        return;
      }
      if (code === "subscription_cancel_failed") setKey(newIdempotencyKey());
      setError(
        isCoachApiError(e) && e.offline
          ? t("webCoachTools:you.cancelPlan.offline")
          : code === "subscription_change_pending"
            ? t("webCoachTools:you.cancelPlan.pending")
            : t("webCoachTools:you.cancelPlan.failed"),
      );
      setBusy(false);
    }
  };

  return (
    <CancelPlanDialog
      endsOn={sinceDate(plan.periodEndsAt)}
      pastDue={plan.pastDue}
      busy={busy}
      error={error}
      onConfirm={() => void confirm()}
      onClose={onClose}
    />
  );
}
