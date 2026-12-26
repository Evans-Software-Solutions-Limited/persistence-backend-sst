import { COACH_FORM_LIMITS } from "@persistence/form-limits";
import { currentLanguage, t } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
import type {
  ClientFormRule,
  CoachForm,
  FormQuestion,
  FormResponse,
  FormSchedule,
  FormStats,
  PrefillSource,
  QuestionType,
  RuleOverride,
  TextTranslation,
} from "../api/types";
import {
  weekdayName,
  dueLabel,
  effectiveRule,
  pointAfter,
  reminderLabel,
  type EffectiveRule,
} from "./schedule";

/**
 * Pure rules for the forms library, editor, send panel and Check-ins tab
 * (PER-129, canvas C10a–c, C10j, C3.3). The backend contract is
 * `coaching/forms` (questions.ts, scheduleRepository.ts, statsRepository.ts).
 */

/** 409 on a form or a send rule (ticket copy). */
export const editedElsewhere = () =>
  t("webCoachTools:formRules.editedElsewhere");

// ─── Questions (C10b) ────────────────────────────────────────────────────────

export const QUESTION_TYPES: { type: QuestionType; label: string }[] = [
  {
    type: "short_text",
    get label() {
      return t("webCoachTools:formRules.types.short_text");
    },
  },
  {
    type: "long_text",
    get label() {
      return t("webCoachTools:formRules.types.long_text");
    },
  },
  {
    type: "number",
    get label() {
      return t("webCoachTools:formRules.types.number");
    },
  },
  {
    type: "scale",
    get label() {
      return t("webCoachTools:formRules.types.scale");
    },
  },
  {
    type: "single_choice",
    get label() {
      return t("webCoachTools:formRules.types.single_choice");
    },
  },
  {
    type: "multiple_choice",
    get label() {
      return t("webCoachTools:formRules.types.multiple_choice");
    },
  },
  {
    type: "photo",
    get label() {
      return t("webCoachTools:formRules.types.photo");
    },
  },
  {
    type: "yes_no",
    get label() {
      return t("webCoachTools:formRules.types.yes_no");
    },
  },
];

export const MAX_QUESTIONS = COACH_FORM_LIMITS.maxQuestions;
export const MAX_PROMPT = COACH_FORM_LIMITS.promptMax;
export const MAX_HELP = COACH_FORM_LIMITS.helpMax;
export const MAX_OPTIONS = COACH_FORM_LIMITS.maxOptions;
export const MAX_TITLE = COACH_FORM_LIMITS.titleMax;

export const PREFILL: Record<
  PrefillSource,
  { label: string; from: string; type: QuestionType; saves?: string }
> = {
  sessions_done: {
    get label() {
      return t("webCoachTools:formRules.prefill.sessionsDone");
    },
    get from() {
      return t("webCoachTools:formRules.from.train");
    },
    type: "number",
  },
  meal_plan_followed: {
    get label() {
      return t("webCoachTools:formRules.prefill.mealPlanFollowed");
    },
    get from() {
      return t("webCoachTools:formRules.from.fuel");
    },
    type: "number",
  },
  steps: {
    get label() {
      return t("webCoachTools:formRules.prefill.steps");
    },
    get from() {
      return t("webCoachTools:formRules.from.health");
    },
    type: "number",
  },
  weight: {
    get label() {
      return t("webCoachTools:say.weight");
    },
    get from() {
      return t("webCoachTools:say.body");
    },
    type: "number",
    get saves() {
      return t("webCoachTools:say.body");
    },
  },
  progress_photos: {
    get label() {
      return t("webCoachTools:say.progressPhotos");
    },
    get from() {
      return t("webCoachTools:formRules.from.photos");
    },
    type: "photo",
    get saves() {
      return t("webCoachTools:formRules.from.photos");
    },
  },
};

export function typeLabel(type: QuestionType): string {
  return QUESTION_TYPES.find((t) => t.type === type)?.label ?? type;
}

/** The grey line under a question in the list: "Number · kg · saves to Body". */
export function questionLine(q: FormQuestion): string {
  if (q.prefill && q.prefill !== "weight" && q.prefill !== "progress_photos") {
    return t("webCoachTools:formRules.filledFrom", {
      from: PREFILL[q.prefill].from,
    });
  }
  const parts: string[] = [typeLabel(q.type)];
  if (q.type === "number" && q.unit) parts.push(q.unit);
  if (q.type === "yes_no" && q.detailsIfYes)
    parts.push(t("webCoachTools:formRules.detailsIfYes"));
  if (
    (q.type === "single_choice" || q.type === "multiple_choice") &&
    q.options
  ) {
    parts.push(
      t("webCoachTools:formRules.options", { count: q.options.length }),
    );
  }
  if (q.prefill && PREFILL[q.prefill].saves) {
    parts.push(
      t("webCoachTools:formRules.savesTo", { where: PREFILL[q.prefill].saves }),
    );
  }
  return parts.join(" · ");
}

let counter = 0;
/** A question id the backend accepts (`[A-Za-z0-9_-]{1,64}`), unique in a form. */
export function newQuestionId(taken: Iterable<string>): string {
  const used = new Set(taken);
  for (;;) {
    counter += 1;
    const id = `q${Date.now().toString(36)}${counter.toString(36)}`;
    if (!used.has(id)) return id;
  }
}

export function newQuestion(
  taken: Iterable<string>,
  type: QuestionType = "short_text",
): FormQuestion {
  return withType(
    { id: newQuestionId(taken), type, prompt: "", required: false },
    type,
  );
}

/** Switch a question's type, keeping only the fields that type takes. */
export function withType(q: FormQuestion, type: QuestionType): FormQuestion {
  const next: FormQuestion = {
    id: q.id,
    type,
    prompt: q.prompt,
    required: q.required,
  };
  if (q.help) next.help = q.help;
  if (type === "single_choice" || type === "multiple_choice") {
    next.options =
      q.options && q.options.length >= 2 ? q.options : ["Option 1", "Option 2"];
  }
  if (type === "number") {
    if (q.min !== undefined) next.min = q.min;
    if (q.max !== undefined) next.max = q.max;
    if (q.unit) next.unit = q.unit;
  }
  if (type === "yes_no" && q.detailsIfYes) next.detailsIfYes = true;
  if (q.prefill && PREFILL[q.prefill].type === type) next.prefill = q.prefill;
  return next;
}

/** Prefill sources that fit this type ("Filled for them"). */
export function prefillFor(type: QuestionType): PrefillSource[] {
  return (Object.keys(PREFILL) as PrefillSource[]).filter(
    (k) => PREFILL[k].type === type,
  );
}

/* What the server would refuse is the editor's schema: formEditorForm.ts. */

/** Trimmed questions in the shape the API stores. */
export function cleanQuestions(questions: FormQuestion[]): FormQuestion[] {
  return questions.map((q) => {
    const c: FormQuestion = { ...q, prompt: q.prompt.trim() };
    const help = (q.help ?? "").trim();
    if (help) c.help = help;
    else delete c.help;
    if (c.options) c.options = c.options.map((o) => o.trim());
    if (c.unit !== undefined && !c.unit.trim()) delete c.unit;
    if (!c.detailsIfYes) delete c.detailsIfYes;
    if (!c.prefill) delete c.prefill;
    return c;
  });
}

export function sameQuestions(a: FormQuestion[], b: FormQuestion[]): boolean {
  return (
    JSON.stringify(cleanQuestions(a)) === JSON.stringify(cleanQuestions(b))
  );
}

// ─── Library grouping (C10a, C10g) ───────────────────────────────────────────

export type LibraryGroup = "on_join" | "repeating" | "once" | "on_end" | "none";

export const GROUP_TITLES: Record<LibraryGroup, string> = {
  get on_join() {
    return t("webCoachTools:formRules.groups.on_join");
  },
  get repeating() {
    return t("webCoachTools:formRules.groups.repeating");
  },
  get once() {
    return t("webCoachTools:formRules.groups.once");
  },
  get on_end() {
    return t("webCoachTools:formRules.groups.on_end");
  },
  get none() {
    return t("webCoachTools:formRules.groups.none");
  },
};

export interface LibraryRow {
  form: CoachForm;
  /** The form's live rules (not stopped), most important first. */
  schedules: FormSchedule[];
  group: LibraryGroup;
}

const GROUP_OF: Record<string, LibraryGroup> = {
  on_join: "on_join",
  weekly: "repeating",
  daily: "repeating",
  once: "once",
  on_end: "on_end",
};
const RANK: Record<string, number> = {
  weekly: 0,
  daily: 1,
  once: 2,
  on_join: 3,
  on_end: 4,
};

export function liveSchedules(
  schedules: FormSchedule[] | undefined,
): FormSchedule[] {
  return (schedules ?? []).filter((s) => s.status !== "stopped");
}

/** Forms grouped by when they go out; a form goes where its main rule is. */
export function groupLibrary(
  forms: CoachForm[],
  schedules: FormSchedule[] | undefined,
): Record<LibraryGroup, LibraryRow[]> {
  const live = liveSchedules(schedules);
  const out: Record<LibraryGroup, LibraryRow[]> = {
    on_join: [],
    repeating: [],
    once: [],
    on_end: [],
    none: [],
  };
  for (const form of forms) {
    if (form.archivedAt) continue;
    const mine = live
      .filter((s) => s.formId === form.id)
      .sort((a, b) => (RANK[a.trigger] ?? 9) - (RANK[b.trigger] ?? 9));
    const group = mine[0] ? (GROUP_OF[mine[0].trigger] ?? "none") : "none";
    out[group].push({ form, schedules: mine, group });
  }
  return out;
}

export function questionCount(form: CoachForm): number {
  return form.version?.questions.length ?? 0;
}

function reachLabel(s: FormSchedule): string {
  if (s.audience === "all_clients")
    return t("webCoachTools:formRules.allClientsLower");
  const n = (s.clients ?? []).filter((c) => c.status === "active").length;
  return t("webCoachTools:formRules.clients", { count: n });
}

function questionsLabel(form: CoachForm): string {
  return t("webCoachTools:formEditor.questionCount", {
    count: questionCount(form),
  });
}

/** "Weekly · Sun 09:00 · 11 clients · 2 reminders" (C10a row). */
export function rowLine(row: LibraryRow, sentAt?: string | null): string {
  const s = row.schedules[0];
  if (!s) return questionsLabel(row.form);
  if (s.trigger === "weekly" || s.trigger === "daily") {
    const r = effectiveRule(s, null);
    const when =
      s.trigger === "weekly" && r.weekday && r.timeLocal
        ? `${t("webCoach:rule.weekly")} · ${weekdayName(r.weekday, "abbr")} ${r.timeLocal}`
        : `${t("webCoach:rule.daily")} · ${r.timeLocal ?? ""}`;
    const rem = s.reminders.length
      ? t("webCoach:rule.reminders", { count: s.reminders.length })
      : null;
    return [when, reachLabel(s), rem].filter(Boolean).join(" · ");
  }
  if (s.trigger === "once") {
    return [
      sentAt
        ? t("webCoachTools:formRules.sentOn", { date: shortDate(sentAt) })
        : t("webCoach:rule.once"),
      reachLabel(s),
    ].join(" · ");
  }
  return `${questionsLabel(row.form)} · ${reachLabel(s)}`;
}

/** "8 of 11 this week", "2 of 3 today", "13 of 14 done", or "—". */
export function doneLabel(
  row: LibraryRow,
  stats: FormStats["forms"][number] | undefined,
): string {
  if (!stats || stats.reached === 0) return "—";
  const s = row.schedules[0];
  const key =
    s?.trigger === "weekly"
      ? "webCoachTools:formRules.doneThisWeek"
      : s?.trigger === "daily"
        ? "webCoachTools:formRules.doneToday"
        : "webCoachTools:formRules.doneOf";
  return t(key, { done: stats.done, reached: stats.reached });
}

/** "11 clients, and new clients" (C10a Schedule → Who). */
export function whoLabel(s: FormSchedule): string {
  if (s.audience === "all_clients")
    return t("webCoachTools:formRules.allClientsAndNew");
  return reachLabel(s).replace(/^./, (c) => c.toUpperCase());
}

/** "Weekly, Sunday 09:00" (C10a Schedule → Sent). */
export function sentLabel(s: FormSchedule): string {
  if (s.trigger === "weekly" && s.weekday && s.timeLocal) {
    return t("webCoachTools:formRules.weeklyAt", {
      day: weekdayName(s.weekday, "long"),
      time: s.timeLocal,
    });
  }
  if (s.trigger === "daily" && s.timeLocal) {
    return t("webCoachTools:formRules.dailyAt", { time: s.timeLocal });
  }
  return TRIGGER_LABELS[s.trigger] ?? s.trigger;
}

// ─── Send rule (C10c, C10j) ──────────────────────────────────────────────────

export const TRIGGER_LABELS: Record<string, string> = {
  get on_join() {
    return t("webCoachTools:formRules.triggers.on_join");
  },
  get once() {
    return t("webCoach:rule.once");
  },
  get weekly() {
    return t("webCoach:rule.weekly");
  },
  get daily() {
    return t("webCoach:rule.daily");
  },
  get on_end() {
    return t("webCoachTools:formRules.triggers.on_end");
  },
};
export const SEND_TRIGGERS = ["on_join", "once", "weekly", "daily", "on_end"];

/** After-the-send choices for forms without a send time (join, once, end). */
export const AFTER_CHOICES = [6, 12, 24, 48, 72, 168];

export function afterLabel(hours: number): string {
  if (hours % 24 === 0) {
    const d = hours / 24;
    return d === 7
      ? t("webCoachTools:formRules.weekAfter")
      : t("webCoachTools:formRules.daysAfter", { count: d });
  }
  return t("webCoachTools:formRules.hoursAfter", { count: hours });
}

/** `afterLabel` inside the send sentence: "2 days after". */
function laterLabel(hours: number): string {
  if (hours % 24 === 0) {
    const d = hours / 24;
    return d === 7
      ? t("webCoachTools:formRules.weekLater")
      : t("webCoachTools:formRules.daysLater", { count: d });
  }
  return t("webCoachTools:formRules.hoursLater", { count: hours });
}

export function isTimed(trigger: string): boolean {
  return trigger === "weekly" || trigger === "daily";
}

/** Due and reminders in words: "Monday 12:00" or "1 day after it's sent". */
export function dueWords(rule: EffectiveRule): string | null {
  if (rule.dueAfterHours === null) return null;
  if (!isTimed(rule.trigger)) return afterLabel(rule.dueAfterHours);
  const p = pointAfter(rule, rule.dueAfterHours);
  if (!p) return null;
  return p.weekday === null
    ? nextDayWords(rule, rule.dueAfterHours, p.time)
    : `${weekdayName(p.weekday, "long")} ${p.time}`;
}

function nextDayWords(rule: EffectiveRule, hours: number, time: string) {
  const start = Number((rule.timeLocal ?? "00:00").slice(0, 2)) * 60;
  const days = Math.floor((start + hours * 60) / 1440);
  return days === 0
    ? t("webCoachTools:formRules.sameDay", { time })
    : days === 1
      ? t("webCoachTools:formRules.nextDay", { time })
      : t("webCoachTools:formRules.laterDays", { count: days, time });
}

export function reminderWords(rule: EffectiveRule, afterHours: number): string {
  if (!isTimed(rule.trigger)) return afterLabel(afterHours);
  if (rule.trigger === "daily") {
    const p = pointAfter(rule, afterHours);
    return p ? nextDayWords(rule, afterHours, p.time) : "";
  }
  return reminderLabel(rule, afterHours) ?? "";
}

function joinAnd(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return t("webCoachTools:formRules.and", {
    rest: parts.slice(0, -1).join(", "),
    last: parts[parts.length - 1],
  });
}

/**
 * C10c summary: "5 clients get it every Sunday at 09:00, due Monday 12:00,
 * with reminders Sunday 18:00 and Monday 09:00 if it's not done."
 */
export function sendSentence(
  rule: EffectiveRule,
  who: { all: boolean; count: number },
): string {
  const kind =
    rule.trigger === "weekly" && rule.weekday && rule.timeLocal
      ? "weekly"
      : rule.trigger === "daily" && rule.timeLocal
        ? "daily"
        : rule.trigger === "on_join"
          ? "on_join"
          : rule.trigger === "on_end"
            ? "on_end"
            : "once";
  const values = {
    day: rule.weekday ? weekdayName(rule.weekday, "long") : "",
    time: rule.timeLocal ?? "",
  };
  const start = who.all
    ? t(`webCoachTools:formRules.sendAll.${kind}`, values)
    : t(`webCoachTools:formRules.sendSome.${kind}`, {
        ...values,
        count: who.count,
      });
  const words = dueWords(rule);
  const due =
    words && !isTimed(rule.trigger) ? laterLabel(rule.dueAfterHours!) : words;
  const reminders = rule.reminders.map((r) =>
    reminderWords(rule, r.afterHours),
  );
  if (reminders.length) {
    const more = {
      start,
      count: reminders.length,
      reminders: joinAnd(reminders),
    };
    return due
      ? t("webCoachTools:formRules.sentenceDueReminders", { ...more, due })
      : t("webCoachTools:formRules.sentenceReminders", more);
  }
  return due
    ? t("webCoachTools:formRules.sentenceDue", { start, due })
    : t("webCoachTools:formRules.sentence", { start });
}

/** The rule fields the API takes for this trigger, nothing else. */
export function ruleBody(rule: EffectiveRule): {
  weekday: number | null;
  timeLocal: string | null;
  dueAfterHours: number | null;
  reminders: { afterHours: number }[];
} {
  return {
    weekday: rule.trigger === "weekly" ? rule.weekday : null,
    timeLocal: isTimed(rule.trigger) ? rule.timeLocal : null,
    dueAfterHours: rule.dueAfterHours,
    reminders: rule.reminders,
  };
}

/** Switching "When": keep what still applies, fill what's now needed. */
export function withTrigger(
  rule: EffectiveRule,
  trigger: string,
): EffectiveRule {
  const next: EffectiveRule = { ...rule, trigger };
  if (trigger === "weekly") {
    next.weekday = rule.weekday ?? 7;
    next.timeLocal = rule.timeLocal ?? "09:00";
  } else if (trigger === "daily") {
    next.weekday = null;
    next.timeLocal = rule.timeLocal ?? "08:00";
  } else {
    next.weekday = null;
    next.timeLocal = null;
  }
  return next;
}

/** C10c defaults: weekly Sunday 09:00, due Monday 12:00, one reminder 18:00. */
export function defaultRule(trigger = "weekly"): EffectiveRule {
  return withTrigger(
    {
      trigger,
      weekday: null,
      timeLocal: null,
      dueAfterHours: trigger === "weekly" ? 27 : null,
      reminders: trigger === "weekly" ? [{ afterHours: 9 }] : [],
    },
    trigger,
  );
}

export function ruleOf(s: FormSchedule): EffectiveRule {
  return effectiveRule(s, null);
}

// ─── Dates ───────────────────────────────────────────────────────────────────

/** "Sun 26 Oct". */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  // Other languages order and punctuate the date their own way.
  if (currentLanguage() !== "en") {
    return d.toLocaleDateString(displayLocale("en-GB"), {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  }
  return `${weekdayName(((d.getDay() + 6) % 7) + 1, "abbr")} ${d.getDate()} ${d.toLocaleString("en-GB", { month: "short" })}`;
}

/** "Sun 10:14". */
export function dayTime(iso: string): string {
  const d = new Date(iso);
  return `${weekdayName(((d.getDay() + 6) % 7) + 1, "abbr")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** The next local time a weekly or daily rule sends, as "Sun 2 Nov". */
export function nextSend(
  rule: { trigger: string; weekday: number | null; timeLocal: string | null },
  now = new Date(),
): string | null {
  if (!rule.timeLocal) return null;
  const [h, m] = rule.timeLocal.split(":").map(Number);
  const at = new Date(now);
  at.setHours(h ?? 0, m ?? 0, 0, 0);
  if (rule.trigger === "weekly" && rule.weekday) {
    const today = (now.getDay() + 6) % 7; // 0 = Mon
    let add = (rule.weekday - 1 - today + 7) % 7;
    if (add === 0 && at <= now) add = 7;
    at.setDate(at.getDate() + add);
  } else if (rule.trigger === "daily") {
    if (at <= now) at.setDate(at.getDate() + 1);
  } else {
    return null;
  }
  return shortDate(at.toISOString());
}

// ─── Responses (C3.3) ────────────────────────────────────────────────────────

const KIND = {
  weekly: "webCoach:rule.weekly",
  daily: "webCoach:rule.daily",
} as const;

/** History row title: "Weekly · Sun 26 Oct" or "New client form · 4 Aug". */
export function responseTitle(r: FormResponse): string {
  const key = KIND[r.trigger as keyof typeof KIND];
  return `${key ? t(key) : r.title} · ${shortDate(r.submittedAt)}`;
}

/** History row line: "New · 12 answers", "Reviewed · you replied". */
export function responseLine(r: FormResponse): string {
  if (!r.reviewedAt) {
    const count = Object.keys(r.answers).length;
    return `${t("webCoachTools:formRules.newAnswersLabel")} · ${t("webCoachTools:formRules.answers", { count })}`;
  }
  return r.replyText
    ? t("webCoachTools:formRules.reviewedReplied")
    : t("webCoachTools:formRules.reviewed");
}

/** Answer JSON as text: an unexpected object shows its JSON, not "[object Object]". */
function answerText(value: unknown): string {
  if (typeof value === "string") return value;
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  )
    return String(value);
  return JSON.stringify(value) ?? "";
}

/** An answer as the coach reads it. Unanswered → "". */
export function formatAnswer(q: FormQuestion, value: unknown): string {
  if (value === undefined || value === null) return "";
  switch (q.type) {
    case "scale":
      return `${answerText(value)} / 5`;
    case "number": {
      const n =
        typeof value === "number"
          ? value.toLocaleString(displayLocale("en-GB"))
          : answerText(value);
      return q.unit ? `${n} ${q.unit}` : n;
    }
    case "yes_no": {
      const word = (yes: unknown) =>
        yes
          ? t("webCoachTools:formRules.yes")
          : t("webCoachTools:formRules.no");
      if (typeof value === "object") {
        const v = value as { value?: boolean; details?: string };
        return v.details ? `${word(v.value)}: ${v.details}` : word(v.value);
      }
      return word(value);
    }
    case "multiple_choice":
      return Array.isArray(value) ? value.join(", ") : answerText(value);
    case "short_text":
    case "long_text":
      return t("webCoachTools:formRules.quoted", { text: answerText(value) });
    case "photo":
      return t("webCoachTools:formRules.types.photo");
    default:
      return answerText(value);
  }
}

/** Number and scale answers: up, down or the same as the earlier one. */
export function trend(
  q: FormQuestion,
  now: unknown,
  before: unknown,
): "up" | "down" | null {
  if (q.type !== "number" && q.type !== "scale") return null;
  if (typeof now !== "number" || typeof before !== "number") return null;
  return now > before ? "up" : now < before ? "down" : null;
}

/** A typed answer's translation, worded like the answer itself (PER-246). */
function translatedAnswer(
  q: FormQuestion,
  r: FormResponse,
): TextTranslation | undefined {
  const tr = r.translations?.answers?.[q.id];
  if (!tr) return undefined;
  const value = r.answers[q.id];
  return {
    ...tr,
    text: formatAnswer(
      q,
      typeof value === "object" ? { ...value, details: tr.text } : tr.text,
    ),
  };
}

/** What the client typed in their own words, if this answer has any. */
function typedAnswer(q: FormQuestion, value: unknown): string | undefined {
  if (q.type === "short_text" || q.type === "long_text") {
    return typeof value === "string" ? value : undefined;
  }
  if (q.type !== "yes_no" || typeof value !== "object" || value === null) {
    return undefined;
  }
  const answer = value as { value?: unknown; details?: unknown };
  return answer.value === true && typeof answer.details === "string"
    ? answer.details
    : undefined;
}

/** Rows for the compare grid: the latest version's questions, in order. */
export function compareRows(
  latest: FormResponse,
  earlier: FormResponse | null,
): {
  q: FormQuestion;
  now: string;
  before: string;
  trend: "up" | "down" | null;
  nowTranslation?: TextTranslation;
  beforeTranslation?: TextTranslation;
  nowTyped?: string;
  beforeTyped?: string;
}[] {
  return latest.version.questions.map((q) => {
    const prev = earlier?.version.questions.find((p) => p.id === q.id);
    const nowValue = latest.answers[q.id];
    const beforeValue = prev ? earlier!.answers[q.id] : undefined;
    const nowTranslation = translatedAnswer(q, latest);
    const beforeTranslation = prev && translatedAnswer(prev, earlier!);
    const nowTyped = typedAnswer(q, nowValue);
    const beforeTyped = prev && typedAnswer(prev, beforeValue);
    return {
      q,
      now: formatAnswer(q, nowValue),
      before: prev ? formatAnswer(prev, beforeValue) : "",
      trend: prev ? trend(q, nowValue, beforeValue) : null,
      ...(nowTranslation ? { nowTranslation } : {}),
      ...(beforeTranslation ? { beforeTranslation } : {}),
      ...(nowTyped ? { nowTyped } : {}),
      ...(beforeTyped ? { beforeTyped } : {}),
    };
  });
}

/** Used by the Check-ins tab's "Last done Sun 26 Oct" pill. */
export function statusPill(
  state: string,
  lastDoneAt: string | null,
): {
  tone: "done" | "todo" | "paused";
  text: string;
} {
  if (state === "paused") {
    return { tone: "paused", text: t("webCoachTools:formRules.paused") };
  }
  if (lastDoneAt) {
    const date = shortDate(lastDoneAt);
    return {
      tone: "done",
      text: t("webCoachTools:formRules.lastDone", { date }),
    };
  }
  return { tone: "todo", text: t("webCoachTools:formRules.notDoneYet") };
}

/** "Every Sun 09:00 · due Mon 12:00" / "Once · sent Mon 27 Oct". */
export function entryLine(
  rule: EffectiveRule | null,
  lastSentAt: string | null,
): string {
  if (!rule) {
    return lastSentAt
      ? t("webCoachTools:formRules.sentOn", { date: shortDate(lastSentAt) })
      : "";
  }
  if (rule.trigger === "weekly" && rule.weekday && rule.timeLocal) {
    const due = dueLabel(rule);
    return [
      t("webCoachTools:formRules.everyAt", {
        day: weekdayName(rule.weekday, "abbr"),
        time: rule.timeLocal,
      }),
      due ? t("webCoach:rule.due", { when: due }) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (rule.trigger === "daily" && rule.timeLocal) {
    return t("webCoachTools:formRules.dailyShort", { time: rule.timeLocal });
  }
  const label = TRIGGER_LABELS[rule.trigger] ?? rule.trigger;
  return lastSentAt
    ? `${label} · ${t("webCoachTools:formRules.sentOnLower", { date: shortDate(lastSentAt) })}`
    : label;
}

// ─── One client (C10j) ───────────────────────────────────────────────────────

/** This client's rule: the send rule with their override on top. */
export function clientRule(rule: ClientFormRule): EffectiveRule {
  const o = rule.override ?? {};
  return {
    trigger: o.trigger ?? rule.trigger,
    weekday: o.weekday !== undefined ? o.weekday : rule.weekday,
    timeLocal: o.timeLocal !== undefined ? o.timeLocal : rule.timeLocal,
    dueAfterHours:
      o.dueAfterHours !== undefined ? o.dueAfterHours : rule.dueAfterHours,
    reminders: o.reminders ?? rule.reminders ?? [],
  };
}

/** Only what differs from the send rule; null when it's the same rule. */
export function clientOverride(
  rule: ClientFormRule,
  draft: EffectiveRule,
): RuleOverride | null {
  const o: RuleOverride = {};
  if (draft.trigger !== rule.trigger) {
    o.trigger = draft.trigger as RuleOverride["trigger"];
  }
  const body = ruleBody(draft);
  if (body.weekday !== rule.weekday) o.weekday = body.weekday;
  if (body.timeLocal !== rule.timeLocal) o.timeLocal = body.timeLocal;
  if (body.dueAfterHours !== rule.dueAfterHours) {
    o.dueAfterHours = body.dueAfterHours;
  }
  const same =
    body.reminders.length === rule.reminders.length &&
    body.reminders.every(
      (r, i) => r.afterHours === rule.reminders[i]?.afterHours,
    );
  if (!same) o.reminders = body.reminders;
  return Object.keys(o).length === 0 ? null : o;
}

/** The "When" choices for one client: a join or exit form stays as it is. */
export function clientTriggers(rule: ClientFormRule): string[] {
  return ["once", "weekly", "daily"].includes(rule.trigger)
    ? ["once", "weekly", "daily"]
    : [rule.trigger];
}

/**
 * Paused for THIS client: their own target on every rule (or the one rule).
 * A rule paused for everyone isn't a pause for them, so Save and Resume
 * don't write one (Inspector Brad, #555 sweep 2).
 */
export function pausedForClient(entry: {
  rule: ClientFormRule | null;
  rules: ClientFormRule[];
}): boolean {
  const rules =
    entry.rules.length > 0 ? entry.rules : entry.rule ? [entry.rule] : [];
  return rules.length > 0 && rules.every((r) => r.clientStatus === "paused");
}
