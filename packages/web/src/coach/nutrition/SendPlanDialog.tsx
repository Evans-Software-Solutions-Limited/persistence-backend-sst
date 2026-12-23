import { useT } from "@/lib/useT";
import type { RosterClient } from "../api/types";
import { firstName } from "../lib/people";
import { PLAN_NOTE_MAX } from "../lib/planForm";
import { Dialog, Notice } from "../ui/parts";

export interface SendPlanDialogProps {
  mode: "send" | "note";
  planName: string;
  /** "2,476 / 2,500", or null when the client has no target or isn't chosen. */
  versusTarget: string | null;
  /** The client, once known; null while the coach picks one (library send). */
  clientName: string | null;
  /** Library send: the active clients to pick from. */
  clients: RosterClient[] | null;
  clientId: string | null;
  note: string;
  noteError: string | null;
  busy: boolean;
  offline: boolean;
  error: string | null;
  onClient: (clientId: string) => void;
  onNote: (text: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}

/**
 * C5 Send a plan with a note (no days), and C1b "Change the note". Sending
 * and note changes need a connection.
 */
export function SendPlanDialog(p: SendPlanDialogProps) {
  const t = useT();
  const first = p.clientName ? firstName(p.clientName) : null;
  const send = p.mode === "send";
  return (
    <Dialog
      title={
        send
          ? t("webCoachTools:sendPlan.sendTitle")
          : t("webCoachTools:sendPlan.noteTitle")
      }
      onClose={p.onClose}
    >
      <div style={{ display: "grid", gap: 14 }}>
        <div>
          <b>{p.planName}</b>
          {send && first && p.versusTarget && (
            <div className="hint">
              {t("webCoachTools:sendPlan.versus", { name: first })}{" "}
              <span className="mono">{p.versusTarget}</span>
            </div>
          )}
        </div>
        {p.clients && (
          <label className="fl">
            {t("webCoachTools:sendPlan.sendTo")}
            <select
              className="fld"
              value={p.clientId ?? ""}
              onChange={(e) => p.onClient(e.target.value)}
            >
              <option value="" disabled>
                {t("webCoachTools:sendPlan.chooseClient")}
              </option>
              {p.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="fl">
          {first
            ? t("webCoachTools:sendPlan.noteFor", { name: first })
            : t("webCoachTools:sendPlan.note")}
          <textarea
            className="fld"
            rows={4}
            value={p.note}
            maxLength={PLAN_NOTE_MAX * 2}
            aria-invalid={p.noteError ? "true" : undefined}
            onChange={(e) => p.onNote(e.target.value)}
          />
          {p.noteError && (
            <span className="err" role="alert">
              {p.noteError}
            </span>
          )}
        </label>
        {send && (
          <p className="hint" style={{ margin: 0 }}>
            {first
              ? t("webCoachTools:sendPlan.hintNamed", { name: first })
              : t("webCoachTools:sendPlan.hint")}
          </p>
        )}
        {p.offline && (
          <Notice tone="info">
            {send
              ? first
                ? t("webCoachTools:sendPlan.offlineSendTo", { name: first })
                : t("webCoachTools:sendPlan.offlineSend")
              : t("webCoachTools:sendPlan.offlineNote")}
          </Notice>
        )}
        {p.error && <Notice tone="error">{p.error}</Notice>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="btn ghost sm" onClick={p.onClose}>
            {t("common:cancel")}
          </button>
          <button
            type="button"
            className="btn v sm"
            onClick={p.onSubmit}
            disabled={
              p.busy || p.offline || (send && !p.clientId) || !!p.noteError
            }
          >
            {send
              ? p.busy
                ? t("webCoachTools:say.sending")
                : first
                  ? t("webCoachTools:sendPlan.sendToName", { name: first })
                  : t("webCoachTools:say.send")
              : p.busy
                ? t("webCoachTools:say.saving")
                : t("webCoachTools:sendPlan.saveNote")}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
