import type { FormQuestion, PrefillSource, QuestionType } from "../api/types";
import {
  MAX_OPTIONS,
  MAX_QUESTIONS,
  MAX_TITLE,
  PREFILL,
  QUESTION_TYPES,
  prefillFor,
  questionLine,
} from "../lib/forms";
import {
  IconCopy,
  IconChevronDown,
  IconEye,
  IconGrip,
  IconPlus,
  IconTrash,
  IconUp,
  IconX,
} from "../ui/icons";
import { useT } from "@/lib/useT";
import { BackLink, Notice, OfflineBanner, Toggle } from "../ui/parts";
import { useNumberText } from "@/lib/useNumberText";

export interface FormEditorProps {
  isNew: boolean;
  title: string;
  subtitle: string | null;
  banner: { clients: number; nextSend: string | null } | null;
  questions: FormQuestion[];
  selected: number;
  problems: Map<number, string>;
  /** The form's schema refuses it (no name, no questions, a problem). */
  invalid: boolean;
  dirty: boolean;
  busy: boolean;
  offline: boolean;
  notice: string | null;
  error: string | null;
  onTitle: (title: string) => void;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onChange: (index: number, q: FormQuestion) => void;
  onType: (index: number, type: QuestionType) => void;
  onDuplicate: (index: number) => void;
  onDelete: (index: number) => void;
  onMove: (index: number, by: -1 | 1) => void;
  onPreview: () => void;
  onSave: () => void;
}

export function FormEditor(p: FormEditorProps) {
  const t = useT();
  const q = p.questions[p.selected];
  const canSave = p.dirty && !p.busy && !p.invalid;
  return (
    <>
      <BackLink
        to="/coach/library/forms"
        label={t("webCoachTools:forms.title")}
      />
      <header
        style={{
          display: "flex",
          alignItems: "flex-end",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ flex: 1, minWidth: 260 }}>
          <label className="sr-only" htmlFor="form-title">
            {t("webCoachTools:formEditor.name")}
          </label>
          <input
            id="form-title"
            className="h1"
            style={{
              background: "none",
              border: 0,
              color: "var(--ink)",
              padding: 0,
              width: "100%",
            }}
            placeholder={t("webCoachTools:formEditor.namePlaceholder")}
            maxLength={MAX_TITLE}
            value={p.title}
            disabled={p.busy}
            onChange={(e) => p.onTitle(e.target.value)}
          />
          {p.subtitle && <span className="sub">{p.subtitle}</span>}
        </div>
        <button
          type="button"
          className="btn sm ghost"
          onClick={p.onPreview}
          disabled={p.questions.length === 0}
        >
          <IconEye size={16} />
          {t("webCoachTools:formEditor.preview")}
        </button>
        <button
          type="button"
          className="btn v sm"
          disabled={!canSave}
          onClick={p.onSave}
        >
          {p.busy
            ? t("webCoachTools:say.saving")
            : p.isNew
              ? t("webCoachTools:formEditor.saveForm")
              : t("webCoachTools:forms.saveChanges")}
        </button>
      </header>
      {p.offline && (
        <OfflineBanner
          subject={t("webCoachTools:formEditor.thisForm")}
          asOf={null}
        />
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      {p.banner && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "12px 0",
            borderTop: "1px solid var(--line-2)",
            borderBottom: "1px solid var(--line-2)",
          }}
        >
          <span
            style={{
              font: "400 13.5px/19px var(--font)",
              color: "var(--ink-2)",
              flex: 1,
            }}
          >
            <b style={{ color: "var(--ink)", fontWeight: 600 }}>
              {t("webCoachTools:formEditor.getsForm", {
                count: p.banner.clients,
              })}
            </b>{" "}
            {p.banner.nextSend
              ? t("webCoachTools:formEditor.fromNextOn", {
                  date: p.banner.nextSend,
                })
              : t("webCoachTools:formEditor.fromNext")}{" "}
            {t("webCoachTools:formEditor.answersKeep")}
          </span>
        </div>
      )}
      <div className="editor-grid">
        <div>
          {p.questions.length === 0 && (
            <p className="sub">{t("webCoachTools:formEditor.noQuestions")}</p>
          )}
          {p.questions.map((x, i) => {
            const on = i === p.selected;
            return (
              <button
                key={x.id}
                type="button"
                className="row"
                aria-current={on ? "true" : undefined}
                aria-label={t("webCoachTools:formEditor.questionRow", {
                  number: i + 1,
                  prompt: x.prompt || t("webCoachTools:formEditor.untitled"),
                })}
                onClick={() => p.onSelect(i)}
                style={{
                  padding: "8px 0",
                  ...(on
                    ? {
                        background: "rgba(167,139,250,.10)",
                        borderRadius: 12,
                        paddingLeft: 10,
                        paddingRight: 10,
                        borderBottomColor: "transparent",
                      }
                    : {}),
                }}
              >
                <IconGrip size={16} />
                <span
                  className="mono"
                  style={{
                    width: 20,
                    fontSize: 13,
                    color: on ? "var(--violet)" : "var(--muted)",
                  }}
                >
                  {i + 1}
                </span>
                <span className="tx">
                  <span className="n" style={{ fontSize: 14 }}>
                    {x.prompt || t("webCoachTools:formEditor.untitledQuestion")}
                  </span>
                  <span className="s">
                    {p.problems.get(i) ?? questionLine(x)}
                  </span>
                </span>
                {x.prefill && (
                  <span className="pl plC">
                    {t("webCoachTools:formEditor.filledForThem")}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            className="btn sm ghost"
            style={{ marginTop: 10, width: "100%" }}
            disabled={p.busy || p.questions.length >= MAX_QUESTIONS}
            onClick={p.onAdd}
          >
            <IconPlus size={16} />
            {t("webCoachTools:formEditor.addQuestion")}
          </button>
        </div>
        <div>
          {q ? (
            <QuestionPanel
              index={p.selected}
              count={p.questions.length}
              q={q}
              problem={p.problems.get(p.selected) ?? null}
              busy={p.busy}
              onChange={(next) => p.onChange(p.selected, next)}
              onType={(type) => p.onType(p.selected, type)}
              onDuplicate={() => p.onDuplicate(p.selected)}
              onDelete={() => p.onDelete(p.selected)}
              onMove={(by) => p.onMove(p.selected, by)}
            />
          ) : (
            <p className="sub">{t("webCoachTools:formEditor.pickQuestion")}</p>
          )}
          <span
            style={{
              font: "400 12.5px/18px var(--font)",
              color: "var(--muted)",
              marginTop: 6,
            }}
          >
            {t("webCoachTools:formEditor.filledNote")}
          </span>
        </div>
      </div>
    </>
  );
}

function QuestionPanel({
  index,
  count,
  q,
  problem,
  busy,
  onChange,
  onType,
  onDuplicate,
  onDelete,
  onMove,
}: {
  index: number;
  count: number;
  q: FormQuestion;
  problem: string | null;
  busy: boolean;
  onChange: (q: FormQuestion) => void;
  onType: (t: QuestionType) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (by: -1 | 1) => void;
}) {
  const t = useT();
  const choice = q.type === "single_choice" || q.type === "multiple_choice";
  const sources = prefillFor(q.type);
  return (
    <>
      <span style={{ font: "600 13px var(--font)", color: "var(--violet)" }}>
        {t("webCoachTools:formEditor.questionNumber", { number: index + 1 })}
      </span>
      <div>
        <label className="fl" htmlFor="q-prompt">
          {t("webCoachTools:formEditor.question")}
        </label>
        <input
          id="q-prompt"
          className="fld"
          value={q.prompt}
          maxLength={300}
          disabled={busy}
          onChange={(e) => onChange({ ...q, prompt: e.target.value })}
        />
        {problem && <span className="err">{problem}</span>}
      </div>
      <div>
        <label className="fl" htmlFor="q-help">
          {t("webCoachTools:formEditor.helpText")}
        </label>
        <input
          id="q-help"
          className="fld"
          value={q.help ?? ""}
          maxLength={300}
          disabled={busy}
          onChange={(e) => onChange({ ...q, help: e.target.value })}
        />
      </div>
      <div>
        <span className="fl">{t("webCoachTools:formEditor.answerType")}</span>
        <div
          className="qtypes"
          role="radiogroup"
          aria-label={t("webCoachTools:formEditor.answerType")}
        >
          {QUESTION_TYPES.map((kind) => (
            <button
              key={kind.type}
              type="button"
              role="radio"
              aria-checked={q.type === kind.type}
              disabled={busy}
              onClick={() => onType(kind.type)}
            >
              {kind.label}
            </button>
          ))}
        </div>
      </div>
      {choice && (
        <div>
          <span className="fl">{t("webCoachTools:formEditor.options")}</span>
          {(q.options ?? []).map((o, i) => (
            <div key={i} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
              <input
                className="fld"
                aria-label={t("webCoachTools:formEditor.option", {
                  number: i + 1,
                })}
                value={o}
                maxLength={100}
                disabled={busy}
                onChange={(e) =>
                  onChange({
                    ...q,
                    options: (q.options ?? []).map((x, j) =>
                      j === i ? e.target.value : x,
                    ),
                  })
                }
              />
              <button
                type="button"
                className="ibtn danger"
                aria-label={t("webCoachTools:formEditor.removeOption", {
                  number: i + 1,
                })}
                disabled={busy || (q.options ?? []).length <= 2}
                onClick={() =>
                  onChange({
                    ...q,
                    options: (q.options ?? []).filter((_, j) => j !== i),
                  })
                }
              >
                <IconX size={16} />
              </button>
            </div>
          ))}
          {(q.options ?? []).length < MAX_OPTIONS && (
            <button
              type="button"
              className="lk"
              disabled={busy}
              onClick={() =>
                onChange({
                  ...q,
                  options: [
                    ...(q.options ?? []),
                    `Option ${(q.options ?? []).length + 1}`,
                  ],
                })
              }
            >
              {t("webCoachTools:formEditor.addOption")}
            </button>
          )}
        </div>
      )}
      {q.type === "number" && (
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <label>
            <span className="fl">{t("webCoachTools:formEditor.lowest")}</span>
            <LimitInput
              value={q.min}
              disabled={busy}
              onChange={(min) => onChange({ ...q, min })}
            />
          </label>
          <label>
            <span className="fl">{t("webCoachTools:formEditor.highest")}</span>
            <LimitInput
              value={q.max}
              disabled={busy}
              onChange={(max) => onChange({ ...q, max })}
            />
          </label>
          <label>
            <span className="fl">{t("webCoachTools:formEditor.unit")}</span>
            <input
              className="fld"
              style={{ width: 120 }}
              value={q.unit ?? ""}
              maxLength={20}
              placeholder={t("webCoachTools:formEditor.unitPlaceholder")}
              disabled={busy}
              onChange={(e) => onChange({ ...q, unit: e.target.value })}
            />
          </label>
        </div>
      )}
      <div style={{ marginTop: 2 }}>
        <div className="row">
          <span className="tx">
            <span className="n" style={{ fontSize: 14 }}>
              {t("webCoachTools:formEditor.required")}
            </span>
            <span className="s">
              {t("webCoachTools:formEditor.requiredNote")}
            </span>
          </span>
          <Toggle
            label={t("webCoachTools:formEditor.required")}
            checked={q.required}
            disabled={busy}
            onChange={(on) => onChange({ ...q, required: on })}
          />
        </div>
        {q.type === "yes_no" && (
          <div className="row">
            <span className="tx">
              <span className="n" style={{ fontSize: 14 }}>
                {t("webCoachTools:formEditor.detailsIfYes")}
              </span>
              <span className="s">
                {t("webCoachTools:formEditor.detailsNote")}
              </span>
            </span>
            <Toggle
              label={t("webCoachTools:formEditor.detailsIfYes")}
              checked={!!q.detailsIfYes}
              disabled={busy}
              onChange={(on) => onChange({ ...q, detailsIfYes: on })}
            />
          </div>
        )}
        {sources.length > 0 && (
          <div className="row">
            <span className="tx">
              <span className="n" style={{ fontSize: 14 }}>
                {t("webCoachTools:formEditor.filledForThem")}
              </span>
              <span className="s">
                {t("webCoachTools:formEditor.fromLogs")}
              </span>
            </span>
            <select
              className="fld"
              aria-label={t("webCoachTools:formEditor.filledForThem")}
              style={{ width: "auto" }}
              value={q.prefill ?? ""}
              disabled={busy}
              onChange={(e) =>
                onChange({
                  ...q,
                  prefill: (e.target.value || undefined) as
                    | PrefillSource
                    | undefined,
                })
              }
            >
              <option value="">{t("webCoachTools:formEditor.noSource")}</option>
              {sources.map((s) => (
                <option key={s} value={s}>
                  {t("webCoachTools:formEditor.source", {
                    label: PREFILL[s].label,
                    from: PREFILL[s].from,
                  })}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn sm ghost"
          disabled={busy || count >= MAX_QUESTIONS}
          onClick={onDuplicate}
        >
          <IconCopy size={16} />
          {t("webCoachTools:formEditor.duplicate")}
        </button>
        <button
          type="button"
          className="btn sm ghost"
          style={{ color: "#fca5a5" }}
          disabled={busy}
          onClick={onDelete}
        >
          <IconTrash size={16} />
          {t("common:delete")}
        </button>
        <button
          type="button"
          className="ibtn"
          aria-label={t("webCoachTools:formEditor.moveUp")}
          disabled={busy || index === 0}
          onClick={() => onMove(-1)}
        >
          <IconUp size={16} />
        </button>
        <button
          type="button"
          className="ibtn"
          aria-label={t("webCoachTools:formEditor.moveDown")}
          disabled={busy || index === count - 1}
          onClick={() => onMove(1)}
        >
          <IconChevronDown size={16} />
        </button>
      </div>
    </>
  );
}

/** A number question's lowest or highest answer; blank is no limit. */
function LimitInput(p: {
  value: number | undefined;
  disabled: boolean;
  onChange: (value: number | undefined) => void;
}) {
  const field = useNumberText(p.value ?? null, (v) =>
    p.onChange(v ?? undefined),
  );
  return (
    <input
      className="fld"
      inputMode="decimal"
      style={{ width: 120 }}
      value={field.text}
      disabled={p.disabled}
      onChange={(e) => field.onChangeText(e.target.value)}
    />
  );
}
