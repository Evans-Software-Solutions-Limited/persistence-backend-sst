import { t } from "@persistence/i18n";
import type { BodyTrendPoint } from "@/domain/models/progress";
import type { FormTrigger, Question } from "@/domain/models/coachForms";
import { displayLocale, plainNumber } from "@/shared/utils";
import { parseTypedNumber } from "@/shared/utils/typed-number";

/**
 * PER-154 — canvas C4f "Filled for you". A question with a `prefill` source
 * (PER-129, C10b "Filled for them") starts with an answer from what the
 * athlete already logs on this phone, so it works offline. They can still
 * change it before sending. Only Train and Body fill answers in:
 *
 * - `sessions_done` (number): finished workouts in the training log, over
 *   today for a daily form and the last 7 days otherwise. Left empty when
 *   the phone's log doesn't reach back that far, so it's never undercounted.
 * - `weight` (number): the latest Body weigh-in from the last 7 days, in
 *   the question's unit (kg, or lb). Left empty for any other unit.
 *
 * `progress_photos` isn't filled in; photos taken for it are saved to
 * Photos when the form sends. `steps` and `meal_plan_followed` aren't Train
 * or Body data, so they stay empty.
 */

const DAY_MS = 86_400_000;
const LB_PER_KG = 2.2046226218;

export type PrefillSourceName = "Train" | "Body";

export type PrefillAnswer = {
  /** The question's index (its field is `q<index>`). */
  index: number;
  /** The answer as the number field holds it (typed text). */
  value: string;
  /** "4 sessions" / "82.4 kg", for "Filled for you". Read when shown. */
  readonly label: string;
  source: PrefillSourceName;
};

export type PrefillData = {
  /** When this phone's training log starts (ISO), or null. */
  trainingLogSince: string | null;
  /** Finished workouts started in a window (`getTrainingLog`). */
  trainingLog(range: { from: string; to: string }): readonly {
    startedAt: string;
  }[];
  bodyTrend: readonly BodyTrendPoint[];
};

/** The window `sessions_done` counts over. */
export function sessionsWindow(
  trigger: FormTrigger,
  now: Date,
): { from: Date; to: Date } {
  if (trigger === "daily") {
    return {
      from: new Date(now.getFullYear(), now.getMonth(), now.getDate()),
      to: now,
    };
  }
  return { from: new Date(now.getTime() - 7 * DAY_MS), to: now };
}

function inBounds(q: Question, n: number): boolean {
  return (
    (q.min === undefined || n >= q.min) && (q.max === undefined || n <= q.max)
  );
}

function sessionsDone(
  q: Question,
  trigger: FormTrigger,
  data: PrefillData,
  now: Date,
  index: number,
): PrefillAnswer | null {
  const { from, to } = sessionsWindow(trigger, now);
  const since = data.trainingLogSince ? Date.parse(data.trainingLogSince) : NaN;
  if (Number.isNaN(since) || since > from.getTime()) return null;
  const count = data.trainingLog({
    from: from.toISOString(),
    to: to.toISOString(),
  }).length;
  if (!inBounds(q, count)) return null;
  return {
    index,
    value: String(count),
    get label() {
      return t("train:forms.prefill.sessions", { count });
    },
    source: "Train",
  };
}

type WeightUnit = "kg" | "lb";

function unitOf(q: Question): WeightUnit | null {
  const unit = (q.unit ?? "").trim().toLowerCase();
  if (["", "kg", "kgs", "kilo", "kilos", "kilograms"].includes(unit)) {
    return "kg";
  }
  if (["lb", "lbs", "pound", "pounds"].includes(unit)) return "lb";
  return null;
}

function pointTime(p: BodyTrendPoint): number {
  const t = Date.parse(p.measuredAt ?? p.date);
  return Number.isNaN(t) ? -Infinity : t;
}

function latestWeight(
  q: Question,
  data: PrefillData,
  now: Date,
  index: number,
): PrefillAnswer | null {
  const unit = unitOf(q);
  if (!unit) return null;
  const cutoff = now.getTime() - 7 * DAY_MS;
  const latest = data.bodyTrend
    .filter((p) => p.weightKg !== null && pointTime(p) >= cutoff)
    .sort((a, b) => pointTime(b) - pointTime(a))[0];
  if (!latest || latest.weightKg === null) return null;
  const raw = unit === "kg" ? latest.weightKg : latest.weightKg * LB_PER_KG;
  const n = Math.round(raw * 10) / 10;
  if (!inBounds(q, n)) return null;
  const shown = q.unit?.trim() || "kg";
  return {
    index,
    value: plainNumber(n),
    get label() {
      return `${n.toLocaleString(displayLocale("en-GB"))} ${shown}`;
    },
    source: "Body",
  };
}

/** The answers this phone can fill in for a request's questions. */
export function prefillAnswers(
  questions: readonly Question[],
  trigger: FormTrigger,
  data: PrefillData,
  now: Date = new Date(),
): PrefillAnswer[] {
  const out: PrefillAnswer[] = [];
  questions.forEach((q, index) => {
    if (q.type !== "number") return;
    const found =
      q.prefill === "sessions_done"
        ? sessionsDone(q, trigger, data, now, index)
        : q.prefill === "weight"
          ? latestWeight(q, data, now, index)
          : null;
    if (found) out.push(found);
  });
  return out;
}

/**
 * Defaults with the filled-in answers on top, except where the saved draft
 * already has an answer: the athlete's own answer always wins. A draft saves
 * every field, so a question it left blank ("" or null) is still filled
 * (Inspector Brad, #590).
 */
export function applyPrefill<T>(
  defaults: Record<string, T | string>,
  saved: Record<string, unknown> | undefined,
  prefill: readonly PrefillAnswer[],
): Record<string, T | string> {
  const out = { ...defaults };
  for (const p of prefill) {
    const key = `q${p.index}`;
    const kept = saved && Object.hasOwn(saved, key) ? saved[key] : undefined;
    if (kept !== undefined && kept !== null && kept !== "") continue;
    out[key] = p.value;
  }
  return out;
}

/**
 * Every answer "Filled for you" has put in for this form, by field: the
 * ones an earlier open filled (kept with the draft), plus the ones this
 * open fills, as `applyPrefill` does. A resumed draft keeps a value filled
 * days ago even when this open can't fill it any more, or would fill
 * something else (Inspector Brad, #590).
 */
export function filledInValues(
  saved: Record<string, unknown> | undefined,
  savedFilled: Record<string, string> | undefined,
  prefill: readonly PrefillAnswer[],
): Record<string, string> {
  const out: Record<string, string> = { ...savedFilled };
  for (const p of prefill) {
    const key = `q${p.index}`;
    const kept = saved && Object.hasOwn(saved, key) ? saved[key] : undefined;
    if (kept !== undefined && kept !== null && kept !== "") continue;
    out[key] = p.value;
  }
  return out;
}

/**
 * True while a field still holds the text that was filled in, or that number
 * as the language on screen writes it: English fills in "82.4", and the field
 * has "82,4" once the app is in German. A retyped "82.40" is a new answer.
 */
function isKept(current: unknown, filled: string): boolean {
  if (current === filled) return true;
  if (typeof current !== "string") return false;
  const n = parseTypedNumber(filled);
  return n !== null && current === plainNumber(n);
}

/**
 * The ids of the questions whose filled-in answer the athlete kept
 * unchanged, sent with the response as `prefilled`. A kept weight is the
 * weigh-in it was filled from coming back, so the server doesn't save it to
 * Body again; a changed or typed one is a new weigh-in.
 */
export function prefilledIds(
  questions: readonly Question[],
  filled: Record<string, string>,
  values: Record<string, unknown>,
): string[] {
  return questions
    .filter((_q, i) => {
      const key = `q${i}`;
      return Object.hasOwn(filled, key) && isKept(values[key], filled[key]!);
    })
    .map((q) => q.id);
}

export type FilledRow = {
  index: number;
  /** The question's prompt ("Sessions done"). */
  prompt: string;
  /** "4 sessions · from Train". */
  detail: string;
};

/**
 * C4f's "Filled for you" card: each filled-in answer the athlete hasn't
 * changed. The form is one page, so the card lists them all; tapping a row
 * scrolls to its question.
 */
export function filledRows(
  questions: readonly Question[],
  prefill: readonly PrefillAnswer[],
  values: Record<string, unknown>,
): FilledRow[] {
  return prefill
    .filter((p) => isKept(values[`q${p.index}`], p.value))
    .map((p) => ({
      index: p.index,
      prompt: questions[p.index]?.prompt ?? "",
      detail: t(
        p.source === "Train"
          ? "train:forms.prefill.rowTrain"
          : "train:forms.prefill.rowBody",
        { label: p.label },
      ),
    }));
}

/** Under a filled-in question (by index), while its answer is unchanged. */
export function prefillNote(
  prefill: readonly PrefillAnswer[],
  values: Record<string, unknown>,
  index: number,
): string | null {
  const p = prefill.find((x) => x.index === index);
  if (!p || !isKept(values[`q${p.index}`], p.value)) return null;
  return p.source === "Train"
    ? t("train:forms.prefill.noteTrain")
    : t("train:forms.prefill.noteBody");
}
