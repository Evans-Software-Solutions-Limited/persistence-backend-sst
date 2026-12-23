import type { FormEvent } from "react";
import { BackLink, Notice, OfflineBanner, Steps } from "../ui/parts";
import { useT } from "@/lib/useT";

/** Add client · 1 Who (C11a). Only the name is needed. */
export interface WhoValues {
  first: string;
  last: string;
  contact: string;
  goal: string;
  notes: string;
}

export interface WhoStepViewProps {
  values: WhoValues;
  errors: Partial<Record<keyof WhoValues, string>>;
  onChange: (values: WhoValues) => void;
  onCancel: () => void;
  onNext: () => void;
  busy: boolean;
  offline: boolean;
  notice: string | null;
  error: string | null;
}

function Field({
  id,
  label,
  value,
  error,
  hint,
  onChange,
  multiline,
  maxLength,
  autoComplete,
  type,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  hint?: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  maxLength: number;
  autoComplete?: string;
  type?: "email";
}) {
  const describedBy = [error ? `${id}-err` : null, hint ? `${id}-hint` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div>
      <label className="fl" htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          className="fld"
          rows={4}
          value={value}
          maxLength={maxLength}
          aria-invalid={!!error}
          aria-describedby={describedBy || undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          className="fld"
          type={type}
          value={value}
          maxLength={maxLength}
          autoComplete={autoComplete}
          aria-invalid={!!error}
          aria-describedby={describedBy || undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {error && (
        <span className="err" id={`${id}-err`}>
          {error}
        </span>
      )}
      {hint && (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
    </div>
  );
}

export function WhoStepView(p: WhoStepViewProps) {
  const t = useT();
  const set = (key: keyof WhoValues) => (v: string) =>
    p.onChange({ ...p.values, [key]: v });
  const name = p.values.first.trim();
  return (
    <form
      noValidate
      style={{ display: "contents" }}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        p.onNext();
      }}
    >
      <BackLink to="/coach/clients" label={t("webCoach:say.clients")} />
      <header>
        <h1 className="h1">{t("webCoach:who.title")}</h1>
        <span className="sub">{t("webCoach:who.sub")}</span>
      </header>
      <Steps current={1} />
      {p.offline && (
        <OfflineBanner subject={t("webCoach:who.thisClient")} asOf={null} />
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="divider" style={{ flex: 1 }}>
        <div
          style={{
            maxWidth: 560,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <div
            style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}
          >
            <Field
              id="who-first"
              label={t("webCoach:who.firstName")}
              value={p.values.first}
              error={p.errors.first}
              onChange={set("first")}
              maxLength={40}
              autoComplete="off"
            />
            <Field
              id="who-last"
              label={t("webCoach:who.lastName")}
              value={p.values.last}
              error={p.errors.last}
              onChange={set("last")}
              maxLength={40}
              autoComplete="off"
            />
          </div>
          <Field
            id="who-contact"
            label={t("webCoach:who.email")}
            type="email"
            value={p.values.contact}
            error={p.errors.contact}
            hint={t("webCoach:who.emailHint")}
            onChange={set("contact")}
            maxLength={320}
            autoComplete="off"
          />
          <Field
            id="who-goal"
            label={t("webCoach:who.goal")}
            value={p.values.goal}
            error={p.errors.goal}
            onChange={set("goal")}
            maxLength={200}
          />
          <Field
            id="who-notes"
            label={t("webCoach:who.notes")}
            value={p.values.notes}
            error={p.errors.notes}
            hint={t("webCoach:who.notesHint")}
            onChange={set("notes")}
            multiline
            maxLength={4000}
          />
          <span
            style={{ fontSize: 13, lineHeight: "19px", color: "var(--ink-2)" }}
          >
            {name
              ? t("webCoach:who.profileNamed", { name })
              : t("webCoach:who.profileTheir")}
            <b style={{ color: "var(--ink)" }}>{t("webCoach:who.invited")}</b>
            {t("webCoach:who.onClients")}{" "}
            {name
              ? t("webCoach:who.comesFromNamed", { name })
              : t("webCoach:who.comesFromThem")}
          </span>
        </div>
      </div>
      <div className="footer-bar">
        <button type="button" className="btn sm ghost" onClick={p.onCancel}>
          {t("common:cancel")}
        </button>
        <button
          type="submit"
          className="btn v sm"
          disabled={p.busy || p.offline}
        >
          {p.busy ? t("webCoach:say.saving") : t("webCoach:who.nextSetUp")}
        </button>
      </div>
    </form>
  );
}
