import type { ReactNode } from "react";
import { Link } from "react-router";
import type {
  CoachForm,
  FormStats,
  FormStatsClient,
  RosterClient,
} from "../api/types";
import {
  GROUP_TITLES,
  dayTime,
  doneLabel,
  dueWords,
  questionCount,
  reminderWords,
  rowLine,
  ruleOf,
  sendSentence,
  sentLabel,
  whoLabel,
  type LibraryGroup,
  type LibraryRow,
} from "../lib/forms";
import type { EffectiveRule } from "../lib/schedule";
import { initials as initialsOf } from "../lib/people";
import {
  IconCheck,
  IconChevron,
  IconClipboardCheck,
  IconClock,
  IconEye,
  IconForm,
  IconPlus,
  IconRepeat,
  IconSend,
  IconUserPlus,
  IconX,
} from "../ui/icons";
import { Avatar, Dialog, Notice, OfflineBanner } from "../ui/parts";
import { RuleFields } from "./RuleFields";
import { useT } from "@/lib/useT";
import { t } from "@persistence/i18n";

/**
 * The Library sub-nav (C10a, C12a). Workouts and Programmes (PER-152), Meal
 * plans (PER-135), Forms and Resources (PER-143), in the shipped order.
 */
export function LibraryTabs({
  current = "forms",
  counts,
}: {
  current?: "forms" | "resources" | "meal-plans" | "workouts" | "programmes";
  /** C12a/C12e "Workouts 18", "Programmes 6", once each list has loaded. */
  counts?: {
    workouts?: number | null;
    programmes?: number | null;
    /** PER-210 (C5a "Meal plans 9"): the coach's plans. */
    mealPlans?: number | null;
  };
}) {
  const t = useT();
  return (
    <div
      className="tabs"
      role="tablist"
      aria-label={t("webCoachTools:forms.libraryTabs")}
    >
      <Link
        role="tab"
        aria-selected={current === "workouts"}
        to="/coach/library/workouts"
      >
        {t("webCoachTools:say.workouts")}
        <TabCount n={counts?.workouts} />
      </Link>
      <Link
        role="tab"
        aria-selected={current === "programmes"}
        to="/coach/library/programmes"
      >
        {t("webCoachTools:say.programmes")}
        <TabCount n={counts?.programmes} />
      </Link>
      <Link
        role="tab"
        aria-selected={current === "meal-plans"}
        to="/coach/library/meal-plans"
      >
        {t("webCoachTools:say.mealPlans")}
        <TabCount n={counts?.mealPlans} />
      </Link>
      <Link
        role="tab"
        aria-selected={current === "forms"}
        to="/coach/library/forms"
      >
        {t("webCoachTools:forms.title")}
      </Link>
      <Link
        role="tab"
        aria-selected={current === "resources"}
        to="/coach/library/resources"
      >
        {t("webCoachTools:say.resources")}
      </Link>
    </div>
  );
}

/** A Library tab's count, small and mono after its name (C12a). */
function TabCount({ n }: { n: number | null | undefined }) {
  if (n === null || n === undefined) return null;
  return <span className="lib-tab-n"> {n}</span>;
}

/** C10a: each group's own icon (join, repeat, once, ends; a plain form). */
const GROUP_ICONS: Record<LibraryGroup, () => ReactNode> = {
  on_join: () => <IconUserPlus size={20} />,
  repeating: () => <IconRepeat size={20} />,
  once: () => <IconClipboardCheck size={20} />,
  on_end: () => <IconClipboardCheck size={20} />,
  none: () => <IconForm size={20} />,
};

const ORDER: LibraryGroup[] = [
  "on_join",
  "repeating",
  "once",
  "on_end",
  "none",
];

export interface FormsLibraryProps {
  groups: Record<LibraryGroup, LibraryRow[]>;
  stats: Map<string, FormStats["forms"][number]>;
  totals: FormStats["totals"] | null;
  selected: LibraryRow | null;
  templates: CoachForm[] | null;
  showTemplates: boolean;
  showAllOutstanding: boolean;
  offlineAsOf: string | null;
  notice: string | null;
  error: string | null;
  onSelect: (formId: string) => void;
  onNew: (when?: string) => void;
  onEdit: (formId: string) => void;
  onSend: (formId: string) => void;
  onChange: (formId: string) => void;
  onPreview: (formId: string) => void;
  onToggleTemplates: () => void;
  onUseTemplate: (templateKey: string) => void;
  onToggleOutstanding: () => void;
}

function pct(rate: number | null): string {
  return rate === null ? "—" : String(Math.round(rate * 100));
}

export function FormsLibrary(p: FormsLibraryProps) {
  const t = useT();
  const add = (group: LibraryGroup) =>
    group === "on_join"
      ? "on_join"
      : group === "repeating"
        ? "weekly"
        : group === "once"
          ? "once"
          : group === "on_end"
            ? "on_end"
            : undefined;
  return (
    <>
      <LibraryTabs />
      <header style={{ display: "flex", alignItems: "flex-end", gap: 12 }}>
        <div style={{ flex: 1 }}>
          <h1 className="h1">{t("webCoachTools:forms.title")}</h1>
          <span className="sub">{t("webCoachTools:forms.intro")}</span>
        </div>
        <button type="button" className="btn v sm" onClick={() => p.onNew()}>
          <IconPlus size={16} />
          {t("webCoachTools:forms.newForm")}
        </button>
      </header>
      {p.offlineAsOf !== null && (
        <OfflineBanner
          subject={t("webCoachTools:forms.yourForms")}
          asOf={p.offlineAsOf}
        />
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="forms-grid">
        <div style={{ minWidth: 0 }}>
          <div className="strip" aria-label={t("webCoachTools:forms.glance")}>
            <div>
              <b className="mono">{p.totals?.forms ?? "—"}</b>
              <span>{t("webCoachTools:forms.title")}</span>
            </div>
            <div>
              <b className="mono">{p.totals?.repeating ?? "—"}</b>
              <span>{t("webCoachTools:forms.repeating")}</span>
            </div>
            <div>
              <b className="mono">{p.totals?.outstanding ?? "—"}</b>
              <span>{t("webCoachTools:forms.outstanding")}</span>
            </div>
            <div>
              <b className="mono">
                {pct(p.totals?.onTimeRate ?? null)}
                {p.totals?.onTimeRate !== null &&
                  p.totals?.onTimeRate !== undefined && <i>%</i>}
              </b>
              <span>{t("webCoachTools:forms.onTime")}</span>
            </div>
          </div>
          {ORDER.map((group) => {
            const rows = p.groups[group];
            if (group === "none" && rows.length === 0) return null;
            const when = add(group);
            return (
              <section key={group} aria-label={GROUP_TITLES[group]}>
                <div className="grp">
                  <span className="st">{GROUP_TITLES[group]}</span>
                  {/* C10a: the hint and "+ Add" sit at the right. */}
                  <span style={{ flex: 1 }} />
                  {group === "on_join" && (
                    <span className="hint">
                      {t("webCoachTools:forms.joinHint")}
                    </span>
                  )}
                  {group === "on_join" ? (
                    <button
                      type="button"
                      className="lk"
                      style={{ minHeight: 0 }}
                      onClick={p.onToggleTemplates}
                    >
                      {t("webCoachTools:forms.addFromTemplates")}
                    </button>
                  ) : when ? (
                    <button
                      type="button"
                      className="lk"
                      style={{ minHeight: 0 }}
                      aria-label={t("webCoachTools:forms.addToGroup", {
                        group: GROUP_TITLES[group],
                      })}
                      onClick={() => p.onNew(when)}
                    >
                      {t("webCoachTools:forms.add")}
                    </button>
                  ) : null}
                </div>
                {rows.length === 0 && (
                  <p className="hint" style={{ margin: "8px 0 0" }}>
                    {t("webCoachTools:forms.noneYet")}
                  </p>
                )}
                {rows.map((row) => {
                  const stat = p.stats.get(row.form.id);
                  const lastSent = stat?.clients[0]?.sentAt ?? null;
                  const on = p.selected?.form.id === row.form.id;
                  const label = doneLabel(row, stat);
                  return (
                    <button
                      key={row.form.id}
                      type="button"
                      className="row"
                      aria-current={on ? "true" : undefined}
                      onClick={() => p.onSelect(row.form.id)}
                      style={
                        on
                          ? {
                              background: "rgba(167,139,250,.08)",
                              borderRadius: 12,
                              paddingLeft: 10,
                              paddingRight: 10,
                              borderBottomColor: "transparent",
                            }
                          : undefined
                      }
                    >
                      <span
                        aria-hidden="true"
                        data-icon={group}
                        style={{
                          display: "inline-flex",
                          color: "var(--violet)",
                        }}
                      >
                        {GROUP_ICONS[group]()}
                      </span>
                      <span className="tx">
                        <span className="n">{row.form.title}</span>
                        <span className="s">{rowLine(row, lastSent)}</span>
                      </span>
                      <span
                        className="mono"
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: label === "—" ? "var(--faint)" : "var(--ink)",
                          flex: "none",
                        }}
                      >
                        {label}
                      </span>
                      <IconChevron size={16} />
                    </button>
                  );
                })}
              </section>
            );
          })}
          <button
            type="button"
            className="more"
            aria-expanded={p.showTemplates}
            onClick={p.onToggleTemplates}
          >
            {p.templates && p.templates.length > 0
              ? t("webCoachTools:forms.templatesStart", {
                  count: p.templates.length,
                })
              : t("webCoachTools:forms.templates")}
          </button>
          {p.showTemplates && (
            <div aria-label={t("webCoachTools:forms.templates")} role="region">
              {p.templates === null ? (
                <p className="hint">
                  {t("webCoachTools:forms.loadingTemplates")}
                </p>
              ) : p.templates.length === 0 ? (
                <p className="hint">{t("webCoachTools:forms.noTemplates")}</p>
              ) : (
                p.templates.map((template) => (
                  <div key={template.id} className="row">
                    <IconForm size={20} />
                    <span className="tx">
                      <span className="n">{template.title}</span>
                      <span className="s">
                        {t("webCoachTools:forms.questions", {
                          count: questionCount(template),
                        })}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="btn xs ghost"
                      onClick={() =>
                        template.templateKey &&
                        p.onUseTemplate(template.templateKey)
                      }
                    >
                      {t("webCoachTools:forms.use")}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
        {p.selected ? (
          <SelectedForm
            row={p.selected}
            stat={p.stats.get(p.selected.form.id)}
            showAll={p.showAllOutstanding}
            onEdit={() => p.onEdit(p.selected!.form.id)}
            onSend={() => p.onSend(p.selected!.form.id)}
            onChange={() => p.onChange(p.selected!.form.id)}
            onPreview={() => p.onPreview(p.selected!.form.id)}
            onToggleAll={p.onToggleOutstanding}
          />
        ) : (
          <div className="sub">{t("webCoachTools:forms.empty")}</div>
        )}
      </div>
    </>
  );
}

// Called while `SelectedForm` renders, which redraws on a language change.
function headline(
  row: LibraryRow,
  stat: FormStats["forms"][number] | undefined,
) {
  const s = row.schedules[0];
  if (!stat || stat.reached === 0) return null;
  const period =
    s?.trigger === "weekly"
      ? t("webCoachTools:forms.doneThisWeek")
      : s?.trigger === "daily"
        ? t("webCoachTools:forms.doneToday")
        : t("webCoachTools:forms.done");
  const due = s ? dueWords(ruleOf(s)) : null;
  const count = stat.outstanding;
  const tail =
    count > 0
      ? due && s && (s.trigger === "weekly" || s.trigger === "daily")
        ? t("webCoachTools:forms.outstandingDue", { count, when: due })
        : t("webCoachTools:forms.outstandingCount", { count })
      : null;
  const line = [period, tail].filter(Boolean).join(" · ");
  return { done: stat.done, of: stat.reached, line };
}

function clientLine(c: FormStatsClient): string {
  if (c.status === "done")
    return c.completedAt ? dayTime(c.completedAt) : t("webCoachTools:say.done");
  if (c.lastReminderAt) {
    const when = dayTime(c.lastReminderAt);
    return t("webCoachTools:forms.reminderSent", { when });
  }
  return t("webCoachTools:forms.sentAt", { when: dayTime(c.sentAt) });
}

function SelectedForm({
  row,
  stat,
  showAll,
  onEdit,
  onSend,
  onChange,
  onPreview,
  onToggleAll,
}: {
  row: LibraryRow;
  stat: FormStats["forms"][number] | undefined;
  showAll: boolean;
  onEdit: () => void;
  onSend: () => void;
  onChange: () => void;
  onPreview: () => void;
  onToggleAll: () => void;
}) {
  const t = useT();
  const s = row.schedules[0];
  const rule = s ? ruleOf(s) : null;
  const head = headline(row, stat);
  const outstanding = stat?.clients.filter((c) => c.status !== "done") ?? [];
  const list = showAll
    ? (stat?.clients ?? [])
    : (stat?.clients ?? []).slice(0, 4);
  return (
    <section
      aria-label={row.form.title}
      style={{ minWidth: 0, display: "flex", flexDirection: "column" }}
    >
      <span style={{ font: "600 13px var(--font)", color: "var(--violet)" }}>
        {row.form.title}
      </span>
      {head ? (
        <>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 10,
              marginTop: 10,
            }}
          >
            <b
              className="mono"
              style={{ font: "700 76px/1 var(--mono)", letterSpacing: -3 }}
            >
              {head.done}
            </b>
            <span
              className="mono"
              style={{ font: "500 22px var(--mono)", color: "var(--muted)" }}
            >
              {t("webCoachTools:forms.ofTotal", { total: head.of })}
            </span>
          </div>
          <span
            style={{
              font: "400 13.5px var(--font)",
              color: "var(--ink-2)",
              marginTop: 6,
            }}
          >
            {head.line}
          </span>
        </>
      ) : (
        <span className="sub" style={{ marginTop: 10 }}>
          {s
            ? t("webCoachTools:forms.notSentToAnyone")
            : t("webCoachTools:forms.notSent")}{" "}
          {t("webCoachTools:forms.questionsSentence", {
            count: questionCount(row.form),
          })}
        </span>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
        <button type="button" className="btn v sm" onClick={onSend}>
          <IconSend size={16} />
          {t("webCoachTools:forms.sendToClients")}
        </button>
        <button type="button" className="btn sm ghost" onClick={onEdit}>
          {t("webCoachTools:forms.editQuestions")}
        </button>
        <button
          type="button"
          className="btn sm ghost"
          style={{ width: 44, padding: 0 }}
          aria-label={t("webCoachTools:forms.previewAsClient")}
          onClick={onPreview}
        >
          <IconEye size={16} />
        </button>
      </div>
      {s && rule && (
        <>
          <div className="grp" style={{ marginTop: 22 }}>
            <span className="st">{t("webCoachTools:forms.schedule")}</span>
            <button
              type="button"
              className="lk"
              style={{ minHeight: 0 }}
              onClick={onChange}
            >
              {t("webCoachTools:forms.change")}
            </button>
          </div>
          <div className="kv">
            <span>{t("webCoachTools:forms.sent")}</span>
            <b>{sentLabel(s)}</b>
          </div>
          <div className="kv">
            <span>{t("webCoachTools:forms.due")}</span>
            <b>{dueWords(rule) ?? t("webCoachTools:forms.noDueDate")}</b>
          </div>
          <div className="kv">
            <span>{t("webCoachTools:forms.reminders")}</span>
            <b>
              {rule.reminders.length
                ? rule.reminders
                    .map((r) => reminderWords(rule, r.afterHours))
                    .join(" · ")
                : t("webCoachTools:forms.none")}
            </b>
          </div>
          <div className="kv">
            <span>{t("webCoachTools:forms.who")}</span>
            <b>{whoLabel(s)}</b>
          </div>
          {s.status === "paused" && (
            <div className="kv">
              <span>{t("webCoachTools:forms.status")}</span>
              <b>{t("webCoachTools:forms.paused")}</b>
            </div>
          )}
        </>
      )}
      {stat && stat.clients.length > 0 && (
        <>
          <div className="grp" style={{ marginTop: 22 }}>
            <span className="st">{t("webCoachTools:forms.outstanding")}</span>
            {stat.clients.length > 4 && (
              <button
                type="button"
                className="lk"
                style={{ minHeight: 0 }}
                onClick={onToggleAll}
              >
                {showAll
                  ? t("webCoachTools:forms.showFewer")
                  : t("webCoachTools:forms.seeAll", {
                      count: stat.clients.length,
                    })}
              </button>
            )}
          </div>
          {outstanding.length === 0 && (
            <p className="hint">{t("webCoachTools:forms.everyoneDone")}</p>
          )}
          {list.map((c) => {
            const name = c.name ?? t("webCoachTools:say.client");
            return (
              <div
                key={c.requestId}
                className="row"
                style={{ padding: "9px 0" }}
              >
                <Avatar
                  initials={initialsOf(name)}
                  seed={c.clientId}
                  size={32}
                />
                <span className="tx">
                  <span className="n" style={{ fontSize: 14 }}>
                    {name}
                  </span>
                  <span className="s">{clientLine(c)}</span>
                </span>
                <span
                  className={`pl ${c.status === "done" ? "ok" : "warn"}`}
                  style={{ flex: "none" }}
                >
                  {c.status === "done" ? (
                    <IconCheck size={14} />
                  ) : (
                    <IconClock size={14} />
                  )}
                  {c.status === "done"
                    ? c.late
                      ? t("webCoachTools:forms.doneLate")
                      : t("webCoachTools:say.done")
                    : c.status === "missed"
                      ? t("webCoachTools:forms.missed")
                      : t("webCoachTools:forms.notDone")}
                </span>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

// ─── C10c send dialog ────────────────────────────────────────────────────────

export interface SendDialogProps {
  form: CoachForm;
  /** Editing an existing rule (Change) rather than sending a new one. */
  editing: boolean;
  rule: EffectiveRule;
  all: boolean;
  selected: RosterClient[];
  candidates: RosterClient[];
  busy: boolean;
  error: string | null;
  onRule: (rule: EffectiveRule) => void;
  onAll: (all: boolean) => void;
  onAdd: (clientId: string) => void;
  onRemove: (clientId: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}

export function SendDialog(p: SendDialogProps) {
  const t = useT();
  const joinOnly = p.rule.trigger === "on_join";
  const count = p.selected.length;
  const sendable = p.all || joinOnly || count > 0;
  return (
    <Dialog
      title={
        p.editing
          ? t("webCoachTools:forms.changeTitle", { title: p.form.title })
          : t("webCoachTools:forms.sendTitle", { title: p.form.title })
      }
      onClose={p.onCancel}
    >
      <span className="sub" style={{ marginTop: -8 }}>
        {t("webCoachTools:forms.questions", { count: questionCount(p.form) })}
      </span>
      <button
        type="button"
        className="ibtn"
        aria-label={t("common:close")}
        onClick={p.onCancel}
        style={{ position: "absolute", top: 16, right: 16 }}
      >
        <IconX size={16} />
      </button>
      <div>
        <span className="fl">{t("webCoachTools:forms.who")}</span>
        <div
          className="seg"
          role="group"
          aria-label={t("webCoachTools:forms.who")}
        >
          <button
            type="button"
            aria-pressed={!p.all && !joinOnly}
            disabled={joinOnly || p.busy}
            onClick={() => p.onAll(false)}
          >
            {t("webCoachTools:forms.selectClients")}
          </button>
          <button
            type="button"
            aria-pressed={p.all || joinOnly}
            disabled={p.busy}
            onClick={() => p.onAll(true)}
          >
            {t("webCoachTools:forms.allClients")}
          </button>
        </div>
        {joinOnly && (
          <span className="hint">{t("webCoachTools:forms.joinOnly")}</span>
        )}
      </div>
      {!p.all && !joinOnly && (
        <div>
          <select
            className="fld"
            aria-label={t("webCoachTools:forms.addClients")}
            value=""
            disabled={p.busy || p.candidates.length === 0}
            onChange={(e) => e.target.value && p.onAdd(e.target.value)}
          >
            <option value="">
              {p.candidates.length === 0
                ? t("webCoachTools:forms.everyoneAdded")
                : t("webCoachTools:forms.addClients")}
            </option>
            {p.candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div
            style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}
          >
            {p.selected.map((c) => (
              <button
                key={c.id}
                type="button"
                className="chip on"
                aria-label={t("webCoachTools:forms.remove", { name: c.name })}
                disabled={p.busy}
                onClick={() => p.onRemove(c.id)}
              >
                <Avatar
                  initials={c.initials || initialsOf(c.name)}
                  seed={c.id}
                  size={22}
                />
                {c.name}
                <IconX size={14} />
              </button>
            ))}
          </div>
        </div>
      )}
      <RuleFields
        rule={p.rule}
        onRule={p.onRule}
        triggers={
          p.editing
            ? [p.rule.trigger]
            : ["on_join", "once", "weekly", "daily", "on_end"]
        }
        disabled={p.busy}
      />
      <p className="sub" style={{ margin: 0 }}>
        {sendSentence(p.rule, { all: p.all || joinOnly, count })}
      </p>
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="footer-bar">
        <button
          type="button"
          className="btn sm ghost"
          onClick={p.onCancel}
          disabled={p.busy}
        >
          {t("common:cancel")}
        </button>
        <button
          type="button"
          className="btn v sm"
          disabled={p.busy || !sendable}
          onClick={p.onSubmit}
        >
          {p.editing
            ? t("webCoachTools:forms.saveChanges")
            : p.all || joinOnly
              ? t("webCoachTools:forms.sendToAll")
              : t("webCoachTools:forms.sendToCount", { count })}
        </button>
      </div>
    </Dialog>
  );
}

// ─── Preview (C10a eye, C10b Preview) ────────────────────────────────────────

export function FormPreview({
  form,
  onClose,
}: {
  form: Pick<CoachForm, "title" | "version">;
  onClose: () => void;
}) {
  const t = useT();
  const qs = form.version?.questions ?? [];
  return (
    <Dialog
      title={t("webCoachTools:forms.previewTitle", { title: form.title })}
      onClose={onClose}
    >
      <span className="sub" style={{ marginTop: -8 }}>
        {t("webCoachTools:forms.previewNote")}
      </span>
      <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 12 }}>
        {qs.map((q) => (
          <li key={q.id}>
            <span className="st">
              {q.prompt}
              {q.required ? " *" : ""}
            </span>
            {q.help && <span className="hint">{q.help}</span>}
            {q.options && <span className="hint">{q.options.join(" · ")}</span>}
          </li>
        ))}
      </ol>
      <div className="footer-bar">
        <button type="button" className="btn sm ghost" onClick={onClose}>
          {t("common:close")}
        </button>
      </div>
    </Dialog>
  );
}
