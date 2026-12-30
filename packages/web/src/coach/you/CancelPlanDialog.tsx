import { CONTACT_EMAIL } from "@/marketing/config";
import { useT } from "@/lib/useT";
import { Dialog, Notice } from "../ui/parts";

/** Confirms turning off renewal. Presenter; `CancelPlanContainer` owns it. */
export interface CancelPlanDialogProps {
  /** Last day of the paid period, or null when it isn't known. */
  endsOn: string | null;
  /** The last payment failed: there is no access to keep. */
  pastDue: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

export function CancelPlanDialog(p: CancelPlanDialogProps) {
  const t = useT();
  return (
    <Dialog
      title={t("webCoachTools:you.cancelPlan.title")}
      onClose={() => {
        if (!p.busy) p.onClose();
      }}
    >
      <p className="sub" style={{ margin: 0 }}>
        {p.pastDue
          ? t("webCoachTools:you.cancelPlan.bodyPastDue")
          : p.endsOn
            ? t("webCoachTools:you.cancelPlan.body", { date: p.endsOn })
            : t("webCoachTools:you.cancelPlan.bodyNoDate")}
      </p>
      <p className="hint" style={{ margin: 0 }}>
        {p.pastDue
          ? t("webCoachTools:you.cancelPlan.owed")
          : t("webCoachTools:you.cancelPlan.refund")}{" "}
        <a className="lk" href={`mailto:${CONTACT_EMAIL}`}>
          {CONTACT_EMAIL}
        </a>
      </p>
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="footer-bar">
        <button
          type="button"
          className="btn ghost sm"
          disabled={p.busy}
          onClick={p.onClose}
        >
          {t("webCoachTools:you.cancelPlan.keep")}
        </button>
        <button
          type="button"
          className="btn dang sm"
          disabled={p.busy}
          onClick={p.onConfirm}
        >
          {p.busy
            ? t("webCoachTools:you.cancelPlan.busy")
            : t("webCoachTools:you.cancelPlan.confirm")}
        </button>
      </div>
    </Dialog>
  );
}
