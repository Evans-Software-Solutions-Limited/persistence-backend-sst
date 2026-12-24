import { useRef, useState, type ReactNode } from "react";
import type {
  CoachForm,
  CoachResource,
  FormSchedule,
  MealPlan,
  RuleOverride,
  SetupItem,
} from "../api/types";
import {
  WEEKDAYS,
  weekdayName,
  effectiveRule,
  hoursUntil,
  normaliseReminders,
  overrideFrom,
  pointAfter,
  MAX_REMINDERS,
  type EffectiveRule,
} from "../lib/schedule";
import {
  formMeta,
  formatKcal,
  libraryFailedText,
  libraryLoading,
  resourceStale,
  planMeta,
  programmeMeta,
  questionTypeLabel,
  sectionTitle,
  targetNumbers,
  type SetupProgramme,
} from "../lib/setup";
import {
  IconChevronDown,
  IconForm,
  IconGrip,
  IconPlus,
  IconX,
} from "../ui/icons";
import { resourceMeta } from "../lib/resources";
import { ResourceIcon } from "../resources/ClientResourcesTab";
import { useNumberText } from "@/lib/useNumberText";
import { useT } from "@/lib/useT";

/**
 * The right-hand pane of the set-up step (C11b and the clickable prototype),
 * one editor per section. Pure: each takes the section's items and reports a
 * new list. The container decides when that becomes a save.
 */

interface EditorBase {
  items: SetupItem[];
  onChange: (items: SetupItem[]) => void;
  disabled: boolean;
  clientFirst: string;
}

function Heading({ title, sub }: { title: string; sub: string }) {
  return (
    <>
      <h2 className="h2">{title}</h2>
      <span
        style={{
          display: "block",
          fontSize: 13,
          lineHeight: "18px",
          color: "var(--muted)",
          margin: "2px 0 10px",
        }}
      >
        {sub}
      </span>
    </>
  );
}

const renumber = (items: SetupItem[]) =>
  items.map((item, i) => ({ ...item, sortOrder: i }));

function Questions({ form }: { form: CoachForm | undefined }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const questions = form?.version?.questions ?? [];
  if (questions.length === 0) return null;
  const shown = questions.slice(0, 5);
  return (
    <div style={{ paddingLeft: 26 }}>
      <button
        type="button"
        className="lk quiet"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open
          ? t("webCoach:setup.hideQuestions")
          : t("webCoach:setup.showQuestions")}
        <span
          style={{
            display: "inline-flex",
            transform: open ? "rotate(180deg)" : undefined,
          }}
        >
          <IconChevronDown size={14} />
        </span>
      </button>
      {open && (
        <>
          {shown.map((q, i) => (
            <div className="q-row" key={q.id}>
              <span className="num mono">{i + 1}</span>
              <span className="p">{q.prompt}</span>
              <span className="t">{questionTypeLabel(q.type)}</span>
            </div>
          ))}
          {questions.length > shown.length && (
            <span className="hint">
              {t("webCoach:setup.moreQuestions", {
                count: questions.length - shown.length,
              })}
            </span>
          )}
        </>
      )}
    </div>
  );
}

function Picker({
  label,
  empty,
  children,
  count,
  disabled,
}: {
  label: string;
  empty: string;
  count: number;
  disabled: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        className="lk"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <IconPlus size={16} />
        {label}
      </button>
      {open &&
        (count === 0 ? (
          <p className="hint">{empty}</p>
        ) : (
          <div role="list" aria-label={label}>
            {children}
          </div>
        ))}
    </div>
  );
}

// ─── Starter forms ───────────────────────────────────────────────────────────

export function StarterFormsEditor({
  items,
  onChange,
  disabled,
  clientFirst,
  forms,
}: EditorBase & { forms: CoachForm[] }) {
  const t = useT();
  const byId = new Map(forms.map((f) => [f.id, f]));
  const dragFrom = useRef<number | null>(null);
  const chosen = new Set(items.map((i) => i.refId));
  const available = forms.filter((f) => !chosen.has(f.id) && !f.archivedAt);
  return (
    <>
      <Heading
        title={sectionTitle("starter_form")}
        sub={t("webCoach:setup.starterSub", { name: clientFirst })}
      />
      {items.map((item, index) => {
        const form = byId.get(item.refId ?? "");
        const title = form?.title ?? t("webCoach:setup.form");
        return (
          <section
            key={item.refId ?? index}
            className="sec-block"
            draggable={!disabled}
            onDragStart={() => {
              dragFrom.current = index;
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              const from = dragFrom.current;
              dragFrom.current = null;
              if (from === null || from === index) return;
              const next = [...items];
              const [moved] = next.splice(from, 1);
              next.splice(index, 0, moved);
              onChange(renumber(next));
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  color: "var(--muted)",
                  cursor: disabled ? undefined : "grab",
                }}
              >
                <IconGrip size={16} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: "block", fontSize: 15 }}>{title}</b>
                <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                  {formMeta(form)}
                </span>
              </span>
              <button
                type="button"
                className="ibtn danger"
                aria-label={t("webCoach:setup.removeNamed", { name: title })}
                disabled={disabled}
                onClick={() =>
                  onChange(renumber(items.filter((_, i) => i !== index)))
                }
              >
                <IconX size={16} />
              </button>
            </div>
            <Questions form={form} />
          </section>
        );
      })}
      <Picker
        label={t("webCoach:setup.addForm")}
        empty={t("webCoach:setup.noForms")}
        count={available.length}
        disabled={disabled}
      >
        {available.map((f) => (
          <div className="row" role="listitem" key={f.id}>
            <IconForm size={16} />
            <span className="tx">
              <span className="n">{f.title}</span>
              <span className="s">{formMeta(f)}</span>
            </span>
            <button
              type="button"
              className="act"
              disabled={disabled}
              onClick={() =>
                onChange(
                  renumber([
                    ...items,
                    { refId: f.id, config: {}, sortOrder: items.length },
                  ]),
                )
              }
            >
              {t("webCoach:setup.add")}
            </button>
          </div>
        ))}
      </Picker>
    </>
  );
}

// ─── Repeating check-ins ─────────────────────────────────────────────────────

function DayTime({
  dayLabel,
  timeLabel,
  weekly,
  weekday,
  time,
  onChange,
  disabled,
}: {
  dayLabel: string;
  timeLabel: string;
  weekly: boolean;
  weekday: number | null;
  time: string;
  onChange: (v: { weekday: number | null; time: string }) => void;
  disabled: boolean;
}) {
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
      {weekly && (
        <select
          className="fld"
          style={{ width: "auto" }}
          aria-label={dayLabel}
          value={weekday ?? 1}
          disabled={disabled}
          onChange={(e) => onChange({ weekday: Number(e.target.value), time })}
        >
          {WEEKDAYS.map((day) => (
            <option key={day} value={day}>
              {weekdayName(day, "long")}
            </option>
          ))}
        </select>
      )}
      <input
        className="fld"
        type="time"
        style={{ width: "auto" }}
        aria-label={timeLabel}
        value={time}
        disabled={disabled}
        onChange={(e) => onChange({ weekday, time: e.target.value })}
      />
    </span>
  );
}

function RuleEditor({
  schedule,
  rule,
  onRule,
  disabled,
}: {
  schedule: FormSchedule;
  rule: EffectiveRule;
  onRule: (rule: EffectiveRule) => void;
  disabled: boolean;
}) {
  const t = useT();
  const weekly = rule.trigger === "weekly";
  const timed = weekly || rule.trigger === "daily";
  const point = (h: number) =>
    pointAfter(rule, h) ?? {
      weekday: rule.weekday,
      time: rule.timeLocal ?? "09:00",
    };
  const toHours = (v: { weekday: number | null; time: string }) =>
    hoursUntil(rule, { weekday: weekly ? v.weekday : null, time: v.time });
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 12,
        paddingLeft: 26,
        marginTop: 6,
      }}
    >
      <div>
        <span className="fl">{t("webCoach:setup.howOften")}</span>
        <div
          className="seg"
          role="group"
          aria-label={t("webCoach:setup.howOften")}
        >
          {(["once", "weekly", "daily"] as const).map((trigger) => (
            <button
              key={trigger}
              type="button"
              aria-pressed={schedule.trigger === trigger}
              disabled
            >
              {t(`webCoach:rule.${trigger}`)}
            </button>
          ))}
        </div>
        <span className="hint">{t("webCoach:setup.sendRuleHint")}</span>
      </div>
      {weekly && (
        <div>
          <span className="fl">{t("webCoach:setup.day")}</span>
          <div
            style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
            role="group"
            aria-label={t("webCoach:setup.day")}
          >
            {WEEKDAYS.map((day) => (
              <button
                key={day}
                type="button"
                className="day"
                aria-pressed={rule.weekday === day}
                aria-label={weekdayName(day, "long")}
                disabled={disabled}
                onClick={() => onRule({ ...rule, weekday: day })}
              >
                {weekdayName(day, "short")}
              </button>
            ))}
          </div>
        </div>
      )}
      {timed && (
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
          <label>
            <span className="fl">{t("webCoach:setup.time")}</span>
            <input
              className="fld"
              type="time"
              style={{ width: "auto" }}
              value={rule.timeLocal ?? ""}
              disabled={disabled}
              onChange={(e) =>
                onRule({ ...rule, timeLocal: e.target.value || null })
              }
            />
          </label>
          <div>
            <span className="fl">{t("webCoach:setup.due")}</span>
            <DayTime
              dayLabel={t("webCoach:setup.dueDay")}
              timeLabel={t("webCoach:setup.dueTime")}
              weekly={weekly}
              weekday={point(rule.dueAfterHours ?? 24).weekday}
              time={point(rule.dueAfterHours ?? 24).time}
              disabled={disabled}
              onChange={(v) => onRule({ ...rule, dueAfterHours: toHours(v) })}
            />
          </div>
        </div>
      )}
      {timed && (
        <div>
          <span className="fl">{t("webCoach:setup.reminders")}</span>
          {rule.reminders.map((r, i) => {
            const p = point(r.afterHours);
            return (
              <div
                key={`${r.afterHours}-${i}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  marginBottom: 6,
                }}
              >
                <DayTime
                  dayLabel={t("webCoach:setup.reminderDay", { number: i + 1 })}
                  timeLabel={t("webCoach:setup.reminderTime", {
                    number: i + 1,
                  })}
                  weekly={weekly}
                  weekday={p.weekday}
                  time={p.time}
                  disabled={disabled}
                  onChange={(v) => {
                    const h = toHours(v);
                    if (h === null) return;
                    onRule({
                      ...rule,
                      reminders: normaliseReminders(
                        rule.reminders.map((x, j) =>
                          j === i ? { afterHours: h } : x,
                        ),
                      ),
                    });
                  }}
                />
                <span className="hint" style={{ margin: 0 }}>
                  {t("webCoach:setup.ifNotDone")}
                </span>
                <button
                  type="button"
                  className="ibtn danger"
                  aria-label={t("webCoach:setup.removeReminder", {
                    number: i + 1,
                  })}
                  disabled={disabled}
                  onClick={() =>
                    onRule({
                      ...rule,
                      reminders: rule.reminders.filter((_, j) => j !== i),
                    })
                  }
                >
                  <IconX size={16} />
                </button>
              </div>
            );
          })}
          {rule.reminders.length < MAX_REMINDERS && (
            <button
              type="button"
              className="lk"
              disabled={disabled}
              onClick={() => {
                const last =
                  rule.reminders[rule.reminders.length - 1]?.afterHours ?? 8;
                onRule({
                  ...rule,
                  reminders: normaliseReminders([
                    ...rule.reminders,
                    { afterHours: Math.min(720, last + 12) },
                  ]),
                });
              }}
            >
              {t("webCoach:setup.addReminder")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function RepeatingCheckinsEditor({
  items,
  onChange,
  disabled,
  clientFirst,
  forms,
  schedules,
}: EditorBase & { forms: CoachForm[]; schedules: FormSchedule[] }) {
  const t = useT();
  const formById = new Map(forms.map((f) => [f.id, f]));
  const scheduleById = new Map(schedules.map((s) => [s.id, s]));
  const chosen = new Set(items.map((i) => i.refId));
  const available = schedules.filter(
    (s) =>
      !chosen.has(s.id) &&
      s.status !== "stopped" &&
      s.audience === "selected" &&
      ["once", "weekly", "daily"].includes(s.trigger),
  );
  const first = items[0]?.refId ? scheduleById.get(items[0].refId) : undefined;
  const firstRule = first
    ? effectiveRule(first, items[0].config.override as RuleOverride)
    : null;
  const starts =
    firstRule?.trigger === "weekly" && firstRule.weekday
      ? t("webCoach:setup.startsWeekday", {
          day: weekdayName(firstRule.weekday, "long"),
          name: clientFirst,
        })
      : t("webCoach:setup.startsOnAccept", { name: clientFirst });
  return (
    <>
      <Heading
        title={sectionTitle("repeating_form")}
        sub={`${t("webCoach:setup.onlyFor", { name: clientFirst })} ${starts}`}
      />
      {items.map((item, index) => {
        const schedule = item.refId ? scheduleById.get(item.refId) : undefined;
        const form = schedule ? formById.get(schedule.formId) : undefined;
        const title = form?.title ?? t("webCoach:say.checkIn");
        const rule = schedule
          ? effectiveRule(schedule, item.config.override as RuleOverride)
          : null;
        return (
          <section key={item.refId ?? index} className="sec-block">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <IconForm size={16} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: "block", fontSize: 15 }}>{title}</b>
                <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                  {t("webCoach:setup.questionsInForm", {
                    count: form?.version?.questions.length ?? 0,
                  })}
                </span>
              </span>
              <button
                type="button"
                className="ibtn danger"
                aria-label={t("webCoach:setup.removeNamed", { name: title })}
                disabled={disabled}
                onClick={() =>
                  onChange(renumber(items.filter((_, i) => i !== index)))
                }
              >
                <IconX size={16} />
              </button>
            </div>
            <Questions form={form} />
            {schedule && rule && (
              <RuleEditor
                schedule={schedule}
                rule={rule}
                disabled={disabled}
                onRule={(next) => {
                  const override = overrideFrom(schedule, next);
                  onChange(
                    items.map((it, i) =>
                      i === index
                        ? { ...it, config: override ? { override } : {} }
                        : it,
                    ),
                  );
                }}
              />
            )}
          </section>
        );
      })}
      <Picker
        label={t("webCoach:setup.addCheckin")}
        empty={t("webCoach:setup.noCheckins")}
        count={available.length}
        disabled={disabled}
      >
        {available.map((s) => {
          const title =
            formById.get(s.formId)?.title ?? t("webCoach:say.checkIn");
          const when =
            s.trigger === "weekly" && s.weekday
              ? `${t("webCoach:rule.weekly")} · ${weekdayName(s.weekday, "abbr")} ${s.timeLocal ?? ""}`
              : s.trigger === "daily"
                ? `${t("webCoach:rule.daily")} · ${s.timeLocal ?? ""}`
                : t("webCoach:rule.once");
          return (
            <div className="row" role="listitem" key={s.id}>
              <IconForm size={16} />
              <span className="tx">
                <span className="n">{title}</span>
                <span className="s">{when}</span>
              </span>
              <button
                type="button"
                className="act"
                disabled={disabled}
                onClick={() =>
                  onChange(
                    renumber([
                      ...items,
                      { refId: s.id, config: {}, sortOrder: items.length },
                    ]),
                  )
                }
              >
                {t("webCoach:setup.add")}
              </button>
            </div>
          );
        })}
      </Picker>
    </>
  );
}

// ─── Calorie and macro targets ───────────────────────────────────────────────

const MACROS = [
  ["proteinG", "webCoach:setup.macro.protein"],
  ["carbsG", "webCoach:setup.macro.carbs"],
  ["fatG", "webCoach:setup.macro.fat"],
] as const;

/** One target: keeps what's typed, so a decimal mark survives the keystroke. */
function TargetInput(p: {
  value: unknown;
  disabled?: boolean;
  invalid: boolean;
  onChange: (value: number | null) => void;
}) {
  const value = typeof p.value === "number" ? p.value : null;
  const field = useNumberText(value, p.onChange);
  return (
    <input
      className="fld num mono"
      inputMode="numeric"
      value={field.text}
      disabled={p.disabled}
      aria-invalid={p.invalid && value === null}
      onChange={(e) => field.onChangeText(e.target.value)}
    />
  );
}

export function TargetsEditor({
  items,
  onChange,
  disabled,
  clientFirst,
  error,
}: EditorBase & { error: string | null }) {
  const t = useT();
  const coachSets = items.length > 0;
  const numbers = targetNumbers(items[0]);
  const [editing, setEditing] = useState(!numbers);
  const config = items[0]?.config ?? {};
  const set = (key: string, value: number | null) =>
    onChange([
      {
        refId: null,
        sortOrder: 0,
        config: { ...config, [key]: value },
      },
    ]);
  return (
    <>
      <Heading
        title={sectionTitle("nutrition_target")}
        sub={t("webCoach:setup.targetsSub", { name: clientFirst })}
      />
      <div
        className="seg"
        role="radiogroup"
        aria-label={t("webCoach:setup.whoSets")}
      >
        <button
          type="button"
          role="radio"
          aria-checked={coachSets}
          disabled={disabled}
          onClick={() => {
            if (!coachSets) {
              setEditing(true);
              onChange([{ refId: null, sortOrder: 0, config: {} }]);
            }
          }}
        >
          {t("webCoach:setup.youSet")}
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={!coachSets}
          disabled={disabled}
          onClick={() => onChange([])}
        >
          {t("webCoach:setup.theySet", { name: clientFirst })}
        </button>
      </div>
      {coachSets && (
        <div
          style={{
            marginTop: 16,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          {editing || !numbers ? (
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <label>
                <span className="fl">{t("webCoach:setup.kcalADay")}</span>
                <TargetInput
                  value={config.dailyKcal}
                  disabled={disabled}
                  invalid={!!error}
                  onChange={(v) => set("dailyKcal", v)}
                />
              </label>
              {MACROS.map(([key, label]) => (
                <label key={key}>
                  <span className="fl">
                    {t("webCoach:setup.macro.grams", { label: t(label) })}
                  </span>
                  <TargetInput
                    value={config[key]}
                    disabled={disabled}
                    invalid={!!error}
                    onChange={(v) => set(key, v)}
                  />
                </label>
              ))}
            </div>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span className="big-num">{formatKcal(numbers.dailyKcal)}</span>
                <span className="sub">{t("webCoach:setup.kcalADay")}</span>
              </div>
              <div className="macro-grid">
                {MACROS.map(([key, label]) => (
                  <div key={key}>
                    <b>
                      {formatKcal(numbers[key])}
                      <span
                        style={{
                          fontSize: 12,
                          color: "var(--muted)",
                          marginLeft: 2,
                          letterSpacing: 0,
                          textTransform: "none",
                        }}
                      >
                        {t("webCoach:setup.gramsUnit")}
                      </span>
                    </b>
                    <span>{t(label)}</span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="lk"
                disabled={disabled}
                onClick={() => setEditing(true)}
              >
                {t("webCoach:setup.editNumbers")}
              </button>
            </>
          )}
          {error && <span className="err">{error}</span>}
          <span className="hint">
            {t("webCoach:setup.restDays", { name: clientFirst })}
          </span>
        </div>
      )}
    </>
  );
}

// ─── Meal plan ───────────────────────────────────────────────────────────────

export function MealPlanEditor({
  items,
  onChange,
  disabled,
  clientFirst,
  plans,
}: EditorBase & { plans: MealPlan[] }) {
  const t = useT();
  const byId = new Map(plans.map((p) => [p.id, p]));
  const chosen = new Set(items.map((i) => i.refId));
  const available = plans.filter((p) => !chosen.has(p.id));
  return (
    <>
      <Heading
        title={sectionTitle("meal_plan")}
        sub={t("webCoach:setup.mealPlanSub", { name: clientFirst })}
      />
      {items.length === 0 && (
        <p className="sub" style={{ margin: "4px 0 8px" }}>
          {t("webCoach:setup.noMealPlanAdded")}
        </p>
      )}
      {items.map((item, index) => {
        const plan = byId.get(item.refId ?? "");
        const name = plan?.name ?? t("webCoach:say.mealPlan");
        return (
          <div className="row" key={item.refId ?? index}>
            <span className="tx">
              <span className="n">{name}</span>
              <span className="s">{planMeta(plan)}</span>
            </span>
            <button
              type="button"
              className="lk danger"
              aria-label={t("webCoach:setup.removeNamed", { name })}
              disabled={disabled}
              onClick={() =>
                onChange(renumber(items.filter((_, i) => i !== index)))
              }
            >
              {t("webCoach:setup.remove")}
            </button>
          </div>
        );
      })}
      {available.length === 0 && plans.length === 0 ? (
        <p className="hint">{t("webCoach:setup.noMealPlans")}</p>
      ) : (
        available.map((p) => (
          <div className="row" key={p.id}>
            <span className="tx">
              <span className="n">{p.name}</span>
              <span className="s">{planMeta(p)}</span>
            </span>
            <button
              type="button"
              className="act"
              disabled={disabled}
              onClick={() =>
                onChange(
                  renumber([
                    ...items,
                    { refId: p.id, config: {}, sortOrder: items.length },
                  ]),
                )
              }
            >
              {t("webCoach:setup.add")}
            </button>
          </div>
        ))
      )}
    </>
  );
}

// ─── Programme (PER-152) ─────────────────────────────────────────────────────

export function ProgrammeEditor({
  items,
  onChange,
  disabled,
  clientFirst,
  programmes,
}: EditorBase & { programmes: SetupProgramme[] }) {
  const t = useT();
  const byId = new Map(programmes.map((p) => [p.id, p]));
  const chosen = new Set(items.map((i) => i.refId));
  const available = programmes.filter((p) => !chosen.has(p.id));
  return (
    <>
      <Heading
        title={sectionTitle("programme")}
        sub={t("webCoach:setup.programmeSub", { name: clientFirst })}
      />
      {items.length === 0 && (
        <p className="sub" style={{ margin: "4px 0 8px" }}>
          {t("webCoach:setup.noProgrammeAdded")}
        </p>
      )}
      {items.map((item, index) => {
        const prog = byId.get(item.refId ?? "");
        const name = prog?.name ?? t("webCoach:say.programme");
        return (
          <div className="row" key={item.refId ?? index}>
            <span className="tx">
              <span className="n">{name}</span>
              <span className="s">{programmeMeta(prog)}</span>
            </span>
            <button
              type="button"
              className="lk danger"
              aria-label={t("webCoach:setup.removeNamed", { name })}
              disabled={disabled}
              onClick={() =>
                onChange(renumber(items.filter((_, i) => i !== index)))
              }
            >
              {t("webCoach:setup.remove")}
            </button>
          </div>
        );
      })}
      {programmes.length === 0 ? (
        <p className="hint">{t("webCoach:setup.noProgrammes")}</p>
      ) : (
        available.map((p) => (
          <div className="row" key={p.id}>
            <span className="tx">
              <span className="n">{p.name}</span>
              <span className="s">
                {p.workoutCount === 0
                  ? t("webCoach:setup.addWorkoutsFirst")
                  : programmeMeta(p)}
              </span>
            </span>
            <button
              type="button"
              className="act"
              aria-label={t("webCoach:setup.addNamed", { name: p.name })}
              disabled={disabled || p.workoutCount === 0}
              onClick={() =>
                onChange(
                  renumber([
                    ...items,
                    { refId: p.id, config: {}, sortOrder: items.length },
                  ]),
                )
              }
            >
              {t("webCoach:setup.add")}
            </button>
          </div>
        ))
      )}
    </>
  );
}

// ─── Welcome message ─────────────────────────────────────────────────────────

const WELCOME_MAX = 1000;

export function WelcomeEditor({
  items,
  onChange,
  disabled,
  clientFirst,
}: EditorBase) {
  const t = useT();
  const ref = useRef<HTMLTextAreaElement>(null);
  const text = String((items[0]?.config.text as string | undefined) ?? "");
  const setText = (next: string) =>
    onChange(
      next === ""
        ? []
        : [{ refId: null, sortOrder: 0, config: { text: next } }],
    );
  return (
    <>
      <Heading
        title={sectionTitle("welcome_message")}
        sub={t("webCoach:setup.welcomeSub", { name: clientFirst })}
      />
      <label htmlFor="welcome-text" className="fl">
        {t("webCoach:setup.message")}
      </label>
      <textarea
        id="welcome-text"
        ref={ref}
        className="fld"
        rows={5}
        maxLength={WELCOME_MAX}
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
      />
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <button
          type="button"
          className="act"
          disabled={disabled}
          onClick={() => {
            const el = ref.current;
            const at = el?.selectionStart ?? text.length;
            setText(
              (text.slice(0, at) + clientFirst + text.slice(at)).slice(
                0,
                WELCOME_MAX,
              ),
            );
          }}
        >
          {t("webCoach:setup.firstName")}
        </button>
      </div>
    </>
  );
}

// ─── Resources (PER-209) ─────────────────────────────────────────────────────

/** The API's cap on set-up resources (`resourceSetupSection.ts`). */
export const RESOURCE_SETUP_MAX = 20;

/**
 * `resources` is undefined until the library loads; `libraryFailed` says it
 * couldn't. Saved rows then say so instead of "no longer in your Library".
 * A resource archived or deleted since it was picked stays listed so the
 * coach can see and remove it; the container leaves it out of the save.
 */
export function ResourcesEditor({
  items,
  onChange,
  disabled,
  clientFirst,
  resources,
  libraryFailed,
  onRetry,
}: EditorBase & {
  resources: CoachResource[] | undefined;
  libraryFailed: boolean;
  onRetry: () => void;
}) {
  const t = useT();
  const byId = new Map((resources ?? []).map((r) => [r.id, r]));
  const live = (resources ?? []).filter((r) => !r.archivedAt);
  const isLive = (id: string | null) =>
    !!id && !!byId.get(id) && !byId.get(id)!.archivedAt;
  const chosen = new Set(items.map((i) => i.refId));
  const available = live.filter((r) => !chosen.has(r.id));
  const sendable = resources
    ? items.filter((i) => isLive(i.refId)).length
    : items.length;
  const full = sendable >= RESOURCE_SETUP_MAX;
  const status = libraryFailed ? libraryFailedText() : libraryLoading();
  return (
    <>
      <Heading
        title={sectionTitle("resource")}
        sub={t("webCoach:setup.resourcesSub", { name: clientFirst })}
      />
      {items.length === 0 && (
        <p className="sub" style={{ margin: "4px 0 8px" }}>
          {t("webCoach:setup.noResourcesAdded")}
        </p>
      )}
      {items.map((item, index) => {
        const resource = byId.get(item.refId ?? "");
        const title = resource?.title ?? t("webCoach:setup.resource");
        const stale = resources !== undefined && !isLive(item.refId);
        return (
          <div
            className="row"
            key={item.refId ?? index}
            data-stale={stale ? "true" : undefined}
          >
            {resource && <ResourceIcon resource={resource} />}
            <span className="tx">
              <span className="n">{title}</span>
              <span className={stale ? "s err" : "s"}>
                {resources === undefined
                  ? status
                  : stale
                    ? resourceStale()
                    : resourceMeta(resource!)}
              </span>
            </span>
            <button
              type="button"
              className="ibtn danger"
              aria-label={t("webCoach:setup.removeNamed", { name: title })}
              disabled={disabled}
              onClick={() =>
                onChange(renumber(items.filter((_, i) => i !== index)))
              }
            >
              <IconX size={16} />
            </button>
          </div>
        );
      })}
      {resources === undefined ? (
        <p className="hint">
          {status}
          {libraryFailed && (
            <>
              {" "}
              <button
                type="button"
                className="lk"
                style={{ minHeight: 0, display: "inline" }}
                onClick={onRetry}
              >
                {t("common:tryAgain")}
              </button>
            </>
          )}
        </p>
      ) : full ? (
        <p className="hint">
          {t("webCoach:setup.resourcesFull", {
            max: RESOURCE_SETUP_MAX,
            name: clientFirst,
          })}
        </p>
      ) : (
        <Picker
          label={t("webCoach:setup.addResource")}
          empty={
            live.length === 0
              ? t("webCoach:setup.noResources")
              : t("webCoach:setup.allResourcesAdded")
          }
          count={available.length}
          disabled={disabled}
        >
          {available.map((r) => (
            <div className="row" role="listitem" key={r.id}>
              <ResourceIcon resource={r} />
              <span className="tx">
                <span className="n">{r.title}</span>
                <span className="s">{resourceMeta(r)}</span>
              </span>
              <button
                type="button"
                className="act"
                aria-label={t("webCoach:setup.addNamed", { name: r.title })}
                disabled={disabled}
                onClick={() =>
                  onChange(
                    renumber([
                      ...items,
                      { refId: r.id, config: {}, sortOrder: items.length },
                    ]),
                  )
                }
              >
                {t("webCoach:setup.add")}
              </button>
            </div>
          ))}
        </Picker>
      )}
    </>
  );
}
