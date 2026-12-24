import { useT } from "@/lib/useT";
import type { SetupSection } from "../api/types";
import { ClientTabs } from "../clients/ClientTabs";
import { InviteStatePill } from "../clients/ClientsList";
import type { InviteState } from "../lib/setup";
import { IconCheck, IconChevron, IconCopy, IconSend } from "../ui/icons";
import {
  Avatar,
  BackLink,
  Dialog,
  Notice,
  OfflineBanner,
  Toast,
} from "../ui/parts";
import { SectionIcon } from "./sectionIcons";

/**
 * Invited client (C11d): their client page with only Overview open. Overview
 * lists what's ready (each row opens its section) and the private notes;
 * Resend, Copy link and Cancel invite.
 *
 * PER-209: each row has its section's icon (violet once set, grey when not)
 * and a chevron, with "+ Add" before the chevron on an empty section. The
 * canvas writes "she" for its sample client; the app never knows a client's
 * pronouns, so the heading says "they". Settings isn't in the tab strip: an
 * invited client has nothing to set until they accept.
 */
export interface ReadyRow {
  section: SetupSection;
  title: string;
  summary: string;
  empty: boolean;
}

export interface InvitedClientViewProps {
  name: string;
  clientFirst: string;
  initials: string;
  goal: string | null;
  state: InviteState;
  rows: ReadyRow[];
  notes: string | null;
  notesDraft: string | null;
  notesBusy: boolean;
  copied: boolean;
  resendBusy: boolean;
  cancelling: boolean;
  confirmCancel: boolean;
  offlineAsOf: string | null;
  notice: string | null;
  error: string | null;
  toast: string | null;
  onOpen: (section: SetupSection) => void;
  onEditNotes: () => void;
  onNotesChange: (v: string) => void;
  onSaveNotes: () => void;
  onCancelNotes: () => void;
  onCopyLink: () => void;
  onResend: () => void;
  onAskCancel: () => void;
  onConfirmCancel: () => void;
  onKeepInvite: () => void;
}

export function InvitedClientView(p: InvitedClientViewProps) {
  const t = useT();
  const offline = p.offlineAsOf !== null;
  return (
    <>
      <BackLink to="/coach/clients" label={t("webCoach:say.clients")} />
      <header
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          flexWrap: "wrap",
        }}
      >
        <Avatar initials={p.initials} size={48} seed={p.name} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h1
              className="h1"
              style={{ fontSize: 24, lineHeight: "30px", letterSpacing: -0.5 }}
            >
              {p.name}
            </h1>
            <InviteStatePill state={p.state} />
          </div>
          {p.goal && (
            <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
              {p.goal}
            </span>
          )}
        </div>
        <button
          type="button"
          className="btn sm ghost"
          onClick={p.onCopyLink}
          disabled={p.state !== "active"}
        >
          {p.copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
          {p.copied
            ? t("webCoach:invite.copied")
            : t("webCoach:invite.copyLink")}
        </button>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onResend}
          disabled={offline || p.resendBusy}
        >
          <IconSend size={16} />
          {p.resendBusy
            ? t("webCoach:say.sending")
            : p.state === "none"
              ? t("webCoach:invite.sendInvite")
              : t("webCoach:invite.resendInvite")}
        </button>
      </header>
      <ClientTabs
        selected="Overview"
        open={["Overview"]}
        locked
        lockedReason={t("webCoach:invited.opensWhenAccepts", {
          name: p.clientFirst,
        })}
        hrefFor={() => "#"}
        hidden={["Settings"]}
      />
      {offline && (
        <OfflineBanner subject={p.clientFirst} asOf={p.offlineAsOf} />
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="grid-2">
        <div className="invited-ready">
          <div
            className="divider"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              paddingTop: 14,
              marginTop: 4,
            }}
          >
            <span className="st" style={{ flex: 1 }}>
              {t("webCoach:invited.readyWhenAccept")}
            </span>
            <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
              {t("webCoach:invited.openAny")}
            </span>
          </div>
          {p.rows.map((r) => (
            <button
              key={r.section}
              type="button"
              className="row"
              data-empty={r.empty ? "true" : undefined}
              style={{
                padding: "12px 0",
                borderRadius: 0,
                borderBottomColor: "var(--line-3)",
              }}
              aria-label={t("webCoach:invited.openSection", { title: r.title })}
              onClick={() => p.onOpen(r.section)}
            >
              <SectionIcon section={r.section} />
              <span className="tx">
                <span className="n">{r.title}</span>
                <span className="s">{r.summary}</span>
              </span>
              {r.empty && (
                <span
                  className="lk"
                  style={{ minHeight: 0, marginRight: 4 }}
                  aria-hidden="true"
                >
                  {t("webCoach:invited.add")}
                </span>
              )}
              <IconChevron size={16} />
            </button>
          ))}
        </div>
        <div style={{ borderLeft: "1px solid var(--line)", paddingLeft: 32 }}>
          <div
            className="divider"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              paddingTop: 14,
              marginTop: 4,
            }}
          >
            <span className="st" style={{ flex: 1 }}>
              {t("webCoach:invited.privateNotes")}
            </span>
            {p.notesDraft === null && (
              <button
                type="button"
                className="lk"
                style={{ minHeight: 0 }}
                onClick={p.onEditNotes}
                disabled={offline}
              >
                {t("webCoach:invited.edit")}
              </button>
            )}
          </div>
          {p.notesDraft === null ? (
            <p
              style={{
                margin: "8px 0 0",
                fontSize: 13.5,
                lineHeight: "20px",
                color: "var(--ink-2)",
                whiteSpace: "pre-wrap",
              }}
            >
              {p.notes || t("webCoach:invited.noNotes")}
            </p>
          ) : (
            <div
              style={{
                marginTop: 8,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <label className="sr-only" htmlFor="invited-notes">
                {t("webCoach:invited.privateNotes")}
              </label>
              <textarea
                id="invited-notes"
                className="fld"
                rows={5}
                maxLength={4000}
                value={p.notesDraft}
                onChange={(e) => p.onNotesChange(e.target.value)}
              />
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn xs ghost"
                  onClick={p.onCancelNotes}
                >
                  {t("common:cancel")}
                </button>
                <button
                  type="button"
                  className="btn xs v"
                  onClick={p.onSaveNotes}
                  disabled={p.notesBusy}
                >
                  {p.notesBusy
                    ? t("webCoach:say.saving")
                    : t("webCoach:say.save")}
                </button>
              </div>
            </div>
          )}
          <span
            style={{
              display: "block",
              fontSize: 13,
              lineHeight: "19px",
              color: "var(--muted)",
              marginTop: 22,
            }}
          >
            {t("webCoach:invited.otherTabs", { name: p.clientFirst })}
          </span>
          <button
            type="button"
            className="lk danger"
            onClick={p.onAskCancel}
            disabled={offline || p.cancelling}
          >
            {t("webCoach:invited.cancelInvite")}
          </button>
        </div>
      </div>
      {p.confirmCancel && (
        <Dialog
          title={t("webCoach:invited.cancelTitle", { name: p.clientFirst })}
          onClose={p.onKeepInvite}
        >
          <p className="sub" style={{ margin: 0 }}>
            {t("webCoach:invited.cancelBody", { name: p.clientFirst })}
          </p>
          <div className="footer-bar">
            <button
              type="button"
              className="btn sm ghost"
              onClick={p.onKeepInvite}
            >
              {t("webCoach:invited.keepInvite")}
            </button>
            <button
              type="button"
              className="btn sm dang"
              onClick={p.onConfirmCancel}
              disabled={p.cancelling}
            >
              {p.cancelling
                ? t("webCoach:invited.cancelling")
                : t("webCoach:invited.cancelInvite")}
            </button>
          </div>
        </Dialog>
      )}
      {p.toast && <Toast text={p.toast} />}
    </>
  );
}
