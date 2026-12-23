import { useEffect, useRef } from "react";
import { useT } from "@/lib/useT";
import type { ClientFormEntry } from "../api/types";
import { RuleFields } from "../forms/RuleFields";
import { clientTriggers, pausedForClient, statusPill } from "../lib/forms";
import type { EffectiveRule } from "../lib/schedule";
import { IconX } from "../ui/icons";
import { Notice } from "../ui/parts";

/**
 * C10j on the web: the same fields in a side panel. This client only: when,
 * day, time, due, reminders; Pause (or Resume), Stop, Save.
 */
export function ClientFormPanel({
  clientFirst,
  entry,
  rule,
  confirmStop,
  busy,
  error,
  onRule,
  onClose,
  onSave,
  onPause,
  onResume,
  onAskStop,
  onKeep,
  onStop,
}: {
  clientFirst: string;
  entry: ClientFormEntry;
  rule: EffectiveRule;
  confirmStop: boolean;
  busy: boolean;
  error: string | null;
  onRule: (rule: EffectiveRule) => void;
  onClose: () => void;
  onSave: () => void;
  onPause: () => void;
  onResume: () => void;
  onAskStop: () => void;
  onKeep: () => void;
  onStop: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  const pill = statusPill(entry.state, entry.lastDoneAt);
  const paused = pausedForClient(entry);
  return (
    <aside
      ref={ref}
      className="side"
      role="dialog"
      aria-modal="false"
      aria-label={t("webCoach:checkins.panelLabel", {
        title: entry.form.title,
        name: clientFirst,
      })}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
        <div style={{ flex: 1 }}>
          <span className="eb">
            {t("webCoach:checkins.forOnly", { name: clientFirst })}
          </span>
          <h2 className="h2" style={{ fontSize: 22, lineHeight: "28px" }}>
            {entry.form.title}
          </h2>
          <span className="sub">{pill.text}</span>
        </div>
        <button
          type="button"
          className="ibtn"
          aria-label={t("common:close")}
          onClick={onClose}
        >
          <IconX size={16} />
        </button>
      </div>
      {entry.rule ? (
        <RuleFields
          rule={rule}
          onRule={onRule}
          triggers={clientTriggers(entry.rule)}
          disabled={busy}
        />
      ) : (
        <p className="sub">{t("webCoach:checkins.noRule")}</p>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {confirmStop ? (
        <div className="banner error" role="alert" style={{ flexWrap: "wrap" }}>
          <span style={{ flex: 1 }}>
            {t("webCoach:checkins.stopAsk", {
              title: entry.form.title,
              name: clientFirst,
            })}
          </span>
          <button
            type="button"
            className="btn xs ghost"
            disabled={busy}
            onClick={onKeep}
          >
            {t("webCoach:checkins.keepIt")}
          </button>
          <button
            type="button"
            className="btn xs dang"
            disabled={busy}
            onClick={onStop}
          >
            {t("webCoach:checkins.stop")}
          </button>
        </div>
      ) : (
        entry.rule && (
          <div className="footer-bar" style={{ justifyContent: "flex-start" }}>
            {paused ? (
              <button
                type="button"
                className="btn sm ghost"
                disabled={busy}
                onClick={onResume}
              >
                {t("webCoach:checkins.resume")}
              </button>
            ) : (
              <button
                type="button"
                className="btn sm ghost"
                disabled={busy}
                onClick={onPause}
              >
                {t("webCoach:checkins.pause")}
              </button>
            )}
            <button
              type="button"
              className="btn sm ghost"
              style={{ color: "#fca5a5" }}
              disabled={busy}
              onClick={onAskStop}
            >
              {t("webCoach:checkins.stop")}
            </button>
            <span style={{ flex: 1 }} />
            <button
              type="button"
              className="btn v sm"
              disabled={busy}
              onClick={onSave}
            >
              {t("webCoach:say.save")}
            </button>
          </div>
        )
      )}
    </aside>
  );
}
