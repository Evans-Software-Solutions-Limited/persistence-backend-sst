import { useT } from "@/lib/useT";
import type { ClientFormEntry, CoachForm, FormResponse } from "../api/types";
import {
  compareRows,
  entryLine,
  responseLine,
  responseTitle,
  shortDate,
  statusPill,
  clientRule,
} from "../lib/forms";
import { Dropdown } from "../notifications/Dropdown";
import "../notifications/notifications.css";
import {
  IconCalendarForm,
  IconCheck,
  IconChevron,
  IconClipboardCheck,
  IconClock,
  IconForm,
  IconX,
} from "../ui/icons";
import { Dialog, Notice, OfflineBanner } from "../ui/parts";
import { useTranslatedText } from "../ui/useTranslatedText";

/**
 * Client → Check-ins (C3.3a): "Sent to {name}" with last-done pills,
 * History, and the selected check-in compared with any earlier one.
 */
export interface CheckinsTabProps {
  clientId: string;
  clientFirst: string;
  entries: ClientFormEntry[];
  history: FormResponse[];
  selectedFormId: string | null;
  shown: FormResponse | null;
  compareWith: FormResponse | null;
  earlier: FormResponse[];
  replyOpen: boolean;
  reply: string;
  busy: boolean;
  offlineAsOf: string | null;
  notice: string | null;
  error: string | null;
  onOpenForm: (formId: string) => void;
  onShow: (responseId: string) => void;
  onCompare: (responseId: string) => void;
  onAddForm: () => void;
  onReplyOpen: (open: boolean) => void;
  onReply: (text: string) => void;
  onSendReply: () => void;
  onMarkReviewed: () => void;
}

function Pill({
  state,
  lastDoneAt,
}: Pick<ClientFormEntry, "state" | "lastDoneAt">) {
  const pill = statusPill(state, lastDoneAt);
  return (
    <span
      className={`pl ${pill.tone === "done" ? "ok" : pill.tone === "todo" ? "warn" : "idle"}`}
      style={{ flex: "none" }}
    >
      {pill.tone === "done" ? <IconCheck size={14} /> : <IconClock size={14} />}
      {pill.text}
    </span>
  );
}

const selectedRow = {
  background: "rgba(167,139,250,.10)",
  borderRadius: 12,
  paddingLeft: 10,
  paddingRight: 10,
  borderBottomColor: "transparent",
} as const;

/** A repeating form (weekly, daily) shows the calendar (C3.3a). */
const repeats = (trigger: string | undefined) =>
  trigger === "weekly" || trigger === "daily";

export function CheckinsTab(p: CheckinsTabProps) {
  const t = useT();
  return (
    <>
      {p.offlineAsOf !== null && (
        <OfflineBanner
          subject={t("webCoach:checkins.subject", { name: p.clientFirst })}
          asOf={p.offlineAsOf}
        />
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="checkins-grid">
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 8,
              marginBottom: 8,
            }}
          >
            <span className="eb" style={{ flex: 1 }}>
              {t("webCoach:checkins.sentTo", { name: p.clientFirst })}
            </span>
            <button
              type="button"
              className="lk"
              style={{ minHeight: 0, fontSize: 12.5 }}
              onClick={p.onAddForm}
            >
              {t("webCoach:checkins.addForm")}
            </button>
          </div>
          {p.entries.length === 0 && (
            <p className="hint">
              {t("webCoach:checkins.noForms", { name: p.clientFirst })}
            </p>
          )}
          {p.entries.map((e) => {
            const on = e.form.id === p.selectedFormId;
            const rule = e.rule ? clientRule(e.rule) : null;
            return (
              <button
                key={e.form.id}
                type="button"
                className="row"
                aria-current={on ? "true" : undefined}
                aria-label={t("webCoach:checkins.setUpFor", {
                  title: e.form.title,
                  name: p.clientFirst,
                })}
                style={on ? selectedRow : undefined}
                onClick={() => p.onOpenForm(e.form.id)}
              >
                {repeats(rule?.trigger) ? (
                  <IconCalendarForm size={20} />
                ) : (
                  <IconClipboardCheck size={20} />
                )}
                <span className="tx">
                  <span className="n">{e.form.title}</span>
                  <span className="s">{entryLine(rule, e.lastSentAt)}</span>
                </span>
                <Pill state={e.state} lastDoneAt={e.lastDoneAt} />
                <IconChevron size={16} />
              </button>
            );
          })}
          <div style={{ marginTop: 14 }}>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <span className="eb" style={{ flex: 1 }}>
                {t("webCoach:checkins.history")}
              </span>
            </div>
            {p.history.length === 0 && (
              <p className="hint">{t("webCoach:checkins.nothingAnswered")}</p>
            )}
            {p.history.map((r) => (
              <button
                key={r.id}
                type="button"
                className="row"
                aria-current={p.shown?.id === r.id ? "true" : undefined}
                onClick={() => p.onShow(r.id)}
              >
                <IconClipboardCheck size={20} />
                <span className="tx">
                  <span className="n">{responseTitle(r)}</span>
                  <span className="s">{responseLine(r)}</span>
                </span>
                {!r.reviewedAt && (
                  <span className="pl plV">
                    {t("webCoach:checkins.toReview")}
                  </span>
                )}
                <IconChevron size={16} />
              </button>
            ))}
          </div>
        </div>
        <Comparison {...p} />
      </div>
    </>
  );
}

/** One question. While an answer is translated, one line stands for the row. */
function AnswerRow({
  row: { q, now, before, trend, ...of },
  clientId,
}: {
  clientId: string;
  row: ReturnType<typeof compareRows>[number];
}) {
  const t = useT();
  const { texts, line } = useTranslatedText(
    [
      { original: now, translation: of.nowTranslation, typed: of.nowTyped },
      {
        original: before,
        translation: of.beforeTranslation,
        typed: of.beforeTyped,
      },
    ],
    clientId,
  );
  return (
    <div className="cmp">
      <span>{q.prompt}</span>
      <span>
        {texts[0] || <span style={{ color: "var(--faint)" }}>—</span>}
        {trend && (
          <span className={`pl ${trend === "up" ? "ok" : "warn"}`}>
            <span aria-hidden="true">{trend === "up" ? "↑" : "↓"}</span>
            <span className="sr-only">
              {trend === "up"
                ? t("webCoach:checkins.upFromBefore")
                : t("webCoach:checkins.downFromBefore")}
            </span>
          </span>
        )}
      </span>
      <span>{texts[1]}</span>
      {line}
    </div>
  );
}

function Comparison(p: CheckinsTabProps) {
  const t = useT();
  const r = p.shown;
  if (!r) {
    const entry = p.entries.find((e) => e.form.id === p.selectedFormId);
    return (
      <div className="sub">
        {entry
          ? t("webCoach:checkins.noAnswers", {
              title: entry.form.title,
              name: p.clientFirst,
            })
          : t("webCoach:checkins.pickOne")}
      </div>
    );
  }
  const rows = compareRows(r, p.compareWith);
  return (
    <section aria-label={r.title} style={{ minWidth: 0 }}>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 8,
          marginBottom: 8,
        }}
      >
        <span className="st" style={{ flex: 1 }}>
          {r.title}
        </span>
        {r.late && (
          <span className="pl warn">{t("webCoach:checkins.late")}</span>
        )}
        <span className={`pl ${r.reviewedAt ? "ok" : "plV"}`}>
          {r.reviewedAt
            ? t("webCoach:checkins.reviewed")
            : t("webCoach:checkins.toReview")}
        </span>
      </div>
      <div className="cmp head">
        <span style={{ font: "600 12px var(--font)" }}>
          {t("webCoach:checkins.question")}
        </span>
        <span style={{ font: "600 12.5px var(--font)" }}>
          {p.history.find((h) => h.formId === r.formId)?.id === r.id
            ? t("webCoach:checkins.latest", {
                date: shortDate(r.submittedAt),
              })
            : shortDate(r.submittedAt)}
        </span>
        {p.earlier.length > 0 ? (
          // C3.3a: "vs" sits inside the canvas's own dropdown.
          <Dropdown
            id="checkin-compare"
            className="ck-dd"
            label={t("webCoach:checkins.compareWith")}
            leading={
              <span className="ck-dd-vs">{t("webCoach:checkins.vs")}</span>
            }
            value={p.compareWith?.id ?? ""}
            options={p.earlier.map((x) => ({
              value: x.id,
              label: shortDate(x.submittedAt),
            }))}
            onChange={p.onCompare}
          />
        ) : (
          <span style={{ font: "500 12.5px var(--font)" }}>
            {t("webCoach:checkins.noEarlier")}
          </span>
        )}
      </div>
      {rows.map((row) => (
        // By response too: "Show original" is for the answers on screen.
        <AnswerRow
          key={`${r.id}-${p.compareWith?.id}-${row.q.id}`}
          row={row}
          clientId={p.clientId}
        />
      ))}
      {r.replyText && (
        <div className="sec-block" style={{ marginTop: 12 }}>
          <span className="fl">{t("webCoach:checkins.yourReply")}</span>
          <p className="sub" style={{ margin: 0, color: "var(--ink-2)" }}>
            {r.replyText}
          </p>
        </div>
      )}
      {p.replyOpen ? (
        <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
          <label className="fl" htmlFor="checkin-reply">
            {t("webCoach:checkins.replyTo", { name: p.clientFirst })}
          </label>
          <textarea
            id="checkin-reply"
            className="fld"
            rows={4}
            maxLength={2000}
            style={{ height: "auto", padding: 12 }}
            value={p.reply}
            disabled={p.busy}
            onChange={(e) => p.onReply(e.target.value)}
          />
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="btn v sm"
              disabled={p.busy || !p.reply.trim()}
              onClick={p.onSendReply}
            >
              {t("webCoach:checkins.sendReply")}
            </button>
            <button
              type="button"
              className="btn sm ghost"
              disabled={p.busy}
              onClick={() => p.onReplyOpen(false)}
            >
              {t("common:cancel")}
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button
            type="button"
            className="btn v sm"
            disabled={p.busy}
            onClick={() => p.onReplyOpen(true)}
          >
            {r.replyText
              ? t("webCoach:checkins.changeReply")
              : t("webCoach:checkins.reviewAndReply")}
          </button>
          {!r.reviewedAt && (
            <button
              type="button"
              className="btn sm ghost"
              disabled={p.busy}
              onClick={p.onMarkReviewed}
            >
              {t("webCoach:checkins.markReviewed")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** "+ Add form": pick a library form to send to this client. */
export function AddFormDialog({
  clientFirst,
  forms,
  onPick,
  onClose,
}: {
  clientFirst: string;
  forms: CoachForm[];
  onPick: (formId: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog
      title={t("webCoach:checkins.sendFormTitle", { name: clientFirst })}
      onClose={onClose}
    >
      <button
        type="button"
        className="ibtn"
        aria-label={t("common:close")}
        onClick={onClose}
        style={{ position: "absolute", top: 16, right: 16 }}
      >
        <IconX size={16} />
      </button>
      {forms.length === 0 ? (
        <p className="sub">
          {t("webCoach:checkins.allSent", { name: clientFirst })}
        </p>
      ) : (
        forms.map((f) => (
          <button
            key={f.id}
            type="button"
            className="row"
            onClick={() => onPick(f.id)}
          >
            <IconForm size={20} />
            <span className="tx">
              <span className="n">{f.title}</span>
              <span className="s">
                {t("webCoach:checkins.questions", {
                  count: f.version?.questions.length ?? 0,
                })}
              </span>
            </span>
            <IconChevron size={16} />
          </button>
        ))
      )}
    </Dialog>
  );
}
