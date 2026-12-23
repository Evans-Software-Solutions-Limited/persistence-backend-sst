import { useT } from "@/lib/useT";
import { IconCheck, IconCopy, IconEye, IconMail } from "../ui/icons";
import { BackLink, Notice, OfflineBanner, Steps } from "../ui/parts";
import type { InviteState } from "../lib/setup";

/**
 * Add client · 3 Invite (C11c): a personal code and link for this profile.
 * No QR on the coach side (Brad, Dec 2026): the client gets the code by
 * email, message or the in-app invite notification. Done leaves the flow
 * for Clients (Brad, Dec 2026).
 */
export interface InviteStepViewProps {
  clientFirst: string;
  backTo: { to: string; label: string };
  code: string | null;
  state: InviteState;
  daysLeft: number | null;
  email: string | null;
  mailtoHref: string | null;
  ready: string[];
  copied: boolean;
  busy: boolean;
  offline: boolean;
  error: string | null;
  onCopyLink: () => void;
  onIssue: () => void;
  onPreview: () => void;
  onBack: () => void;
  onDone: () => void;
}

export function InviteStepView(p: InviteStepViewProps) {
  const t = useT();
  const live = p.state === "active" && p.code;
  return (
    <>
      <BackLink to={p.backTo.to} label={p.backTo.label} />
      <header>
        <h1 className="h1">
          {t("webCoach:invite.title", { name: p.clientFirst })}
        </h1>
        <span className="sub">{t("webCoach:invite.almostDone")}</span>
      </header>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <Steps current={3} />
        <span style={{ flex: 1 }} />
        <button type="button" className="btn sm ghost" onClick={p.onPreview}>
          <IconEye size={16} />
          {t("webCoach:invite.previewAs", { name: p.clientFirst })}
        </button>
      </div>
      {p.offline && <OfflineBanner subject={p.clientFirst} asOf={null} />}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="divider grid-2" style={{ flex: 1 }}>
        <div>
          <span className="st">
            {t("webCoach:invite.sendTheirs", { name: p.clientFirst })}
          </span>
          {live ? (
            <>
              <div
                style={{
                  display: "flex",
                  gap: 28,
                  alignItems: "center",
                  marginTop: 14,
                  flexWrap: "wrap",
                }}
              >
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 6 }}
                >
                  <span className="fl" style={{ margin: 0 }}>
                    {t("webCoach:invite.codeFor", { name: p.clientFirst })}
                  </span>
                  <span
                    className="code"
                    aria-label={t("webCoach:invite.codeLabel", {
                      code: p.code!.split("").join(" "),
                    })}
                  >
                    {p.code}
                  </span>
                  <span
                    style={{
                      fontSize: 12.5,
                      color: "var(--muted)",
                      maxWidth: 260,
                    }}
                  >
                    {t("webCoach:invite.codeDetail", {
                      name: p.clientFirst,
                      count: p.daysLeft ?? 7,
                    })}
                  </span>
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  marginTop: 18,
                  flexWrap: "wrap",
                }}
              >
                {p.mailtoHref && (
                  <a className="btn v sm" href={p.mailtoHref}>
                    <IconMail size={16} />
                    {t("webCoach:invite.emailClient", { name: p.clientFirst })}
                  </a>
                )}
                <button
                  type="button"
                  className="btn sm ghost"
                  onClick={p.onCopyLink}
                >
                  {p.copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                  {p.copied
                    ? t("webCoach:invite.copied")
                    : t("webCoach:invite.copyLink")}
                </button>
              </div>
              <p className="hint" style={{ marginTop: 10 }}>
                {p.email
                  ? t("webCoach:invite.emailed", { email: p.email })
                  : t("webCoach:invite.shareWith", {
                      name: p.clientFirst,
                    })}
              </p>
            </>
          ) : (
            <div
              style={{
                marginTop: 14,
                display: "flex",
                flexDirection: "column",
                gap: 12,
                alignItems: "flex-start",
              }}
            >
              <p className="sub" style={{ margin: 0 }}>
                {p.busy
                  ? t("webCoach:invite.makingCode")
                  : p.state === "expired"
                    ? t("webCoach:invite.codeExpired", { name: p.clientFirst })
                    : t("webCoach:invite.noCode", { name: p.clientFirst })}
              </p>
              {!p.busy && (
                <button
                  type="button"
                  className="btn v sm"
                  onClick={p.onIssue}
                  disabled={p.offline}
                >
                  {p.state === "expired"
                    ? t("webCoach:invite.resendInvite")
                    : t("webCoach:invite.sendInvite")}
                </button>
              )}
            </div>
          )}
        </div>
        <div>
          <span className="st">
            {t("webCoach:invite.whenAccepts", { name: p.clientFirst })}
          </span>
          <div style={{ marginTop: 8 }}>
            {p.ready.length === 0 ? (
              <p className="sub">{t("webCoach:invite.nothingReady")}</p>
            ) : (
              p.ready.map((line) => (
                <div className="row" key={line}>
                  <span className="check done" aria-hidden="true">
                    <IconCheck size={14} />
                  </span>
                  <span className="tx">
                    <span className="n" style={{ fontSize: 14 }}>
                      {line}
                    </span>
                  </span>
                </div>
              ))
            )}
          </div>
          <p className="hint">
            {t("webCoach:invite.picksSharing", { name: p.clientFirst })}
          </p>
        </div>
      </div>
      <div className="footer-bar">
        <button type="button" className="btn sm ghost" onClick={p.onBack}>
          {t("webCoach:invite.back")}
        </button>
        <button type="button" className="btn v sm" onClick={p.onDone}>
          {t("common:done")}
        </button>
      </div>
    </>
  );
}
