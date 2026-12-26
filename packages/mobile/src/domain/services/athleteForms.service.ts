import { currentLanguage, t } from "@persistence/i18n";
import type {
  AthleteFormHistory,
  AthleteFormRequest,
  DismissibleForm,
  FormHistoryItem,
  LocalFormState,
} from "@/domain/models/athleteForms";
import { firstName } from "@/domain/models/myCoaching";
import type { Question } from "@/domain/models/coachForms";
import { weekStart } from "./coachCalendar.service";
import { dayMonth as englishDayMonth } from "./coachForms.service";
import { displayLocale } from "@/shared/utils";

/**
 * PER-130 (APP-C2): the athlete's due forms on the Coach tab (C10p/r), the
 * joining forms page (C10q) and the fill-in screen (C4f). Pure: every date
 * is read in the phone's local time, against `now`.
 */

const DAY_MS = 86_400_000;

/** "Mon" or "Monday". */
function weekday(d: Date, width: "short" | "long"): string {
  return d.toLocaleDateString(displayLocale("en-GB"), { weekday: width });
}

/** "26 Oct" ("26. Okt."), with the year when it isn't this year. */
function dayMonth(iso: string, now: Date): string {
  if (currentLanguage() === "en") return englishDayMonth(iso, now);
  const d = new Date(iso);
  return d.toLocaleDateString(displayLocale(), {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

const questionCount = (count: number) => t("train:forms.questions", { count });

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole calendar days from `now` to `d` (negative in the past). */
function dayOffset(d: Date, now: Date): number {
  return Math.round((startOfDay(d) - startOfDay(now)) / DAY_MS);
}

/** "08:12" in local time. */
export function clockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes(),
  ).padStart(2, "0")}`;
}

/** "Mon 12:00" within the coming or past week, else "26 Oct 12:00". */
export function dayTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const days = Math.abs(dayOffset(d, now));
  const day = days < 7 ? weekday(d, "short") : dayMonth(iso, now);
  return `${day} ${clockTime(iso)}`;
}

// ── Size of a form ───────────────────────────────────────────────────────────

/** Rough seconds to answer each question type, for "about N min". */
const SECONDS: Record<Question["type"], number> = {
  short_text: 30,
  long_text: 60,
  number: 15,
  scale: 10,
  single_choice: 15,
  multiple_choice: 20,
  yes_no: 10,
  photo: 45,
};

/** "About N min" for a set of questions (at least 1). */
export function minutesFor(questions: readonly Question[]): number {
  const seconds = questions.reduce(
    (n, q) => n + SECONDS[q.type] + (q.detailsIfYes ? 20 : 0),
    0,
  );
  return Math.max(1, Math.ceil(seconds / 60));
}

/** C10p "12 questions · about 5 min · photos". */
export function sizeLine(questions: readonly Question[]): string {
  const parts = [
    questionCount(questions.length),
    t("train:forms.aboutMinutes", { number: minutesFor(questions) }),
  ];
  if (questions.some((q) => q.type === "photo")) {
    parts.push(t("train:forms.photos"));
  }
  return parts.join(" · ");
}

export function hasPhotoQuestion(questions: readonly Question[]): boolean {
  return questions.some((q) => q.type === "photo");
}

// ── Due line (C10p / C10r) ───────────────────────────────────────────────────

export type DueTone = "due" | "none" | "late";

export type DueLine = { text: string; tone: DueTone };

/**
 * C10p "Due tomorrow 12:00" / "No due date"; C10r "Late · was due Mon 12:00"
 * (a missed request still open, or one past its due time the server hasn't
 * marked yet).
 */
export function dueLine(
  request: Pick<AthleteFormRequest, "dueAt" | "status">,
  now: Date = new Date(),
): DueLine {
  const due = request.dueAt ? new Date(request.dueAt) : null;
  const valid = due !== null && !Number.isNaN(due.getTime());
  const late =
    request.status === "missed" || (valid && due.getTime() < now.getTime());
  if (late) {
    return {
      text: valid
        ? t("train:forms.due.lateWas", { when: dayTime(request.dueAt!, now) })
        : t("train:forms.due.late"),
      tone: "late",
    };
  }
  if (!valid) return { text: t("train:forms.due.none"), tone: "none" };
  const days = dayOffset(due, now);
  const time = clockTime(request.dueAt!);
  if (days === 0) {
    return { text: t("train:forms.due.today", { time }), tone: "due" };
  }
  if (days === 1) {
    return { text: t("train:forms.due.tomorrow", { time }), tone: "due" };
  }
  const when = dayTime(request.dueAt!, now);
  return { text: t("train:forms.due.on", { when }), tone: "due" };
}

/**
 * C10r's second line for a late form. The server keeps a missed request
 * open for 7 days (`closesAt`), so the day it closes is what we can say.
 */
export function lateNote(
  request: Pick<AthleteFormRequest, "closesAt">,
  now: Date = new Date(),
): string | null {
  if (!request.closesAt) return null;
  const d = new Date(request.closesAt);
  if (Number.isNaN(d.getTime())) return null;
  const days = dayOffset(d, now);
  if (days <= 0) {
    return t("train:forms.lateNote.today", {
      time: clockTime(request.closesAt),
    });
  }
  const day = days < 7 ? weekday(d, "long") : dayMonth(request.closesAt, now);
  return t("train:forms.lateNote.until", { day });
}

// ── Coach tab sections ───────────────────────────────────────────────────────

export type FormCard = {
  requestId: string;
  title: string;
  due: DueLine;
  /** "12 questions" (PER-247, T1), or C10r's late note. */
  detail: string;
  /** A draft is saved on this phone. */
  started: boolean;
  /** PER-247: overdue, so it can be dismissed. */
  dismiss?: DismissibleForm;
};

export type DoneRow = {
  /** The request's id; `paused:<formId>` for a paused form's row. */
  requestId: string;
  title: string;
  subtitle: string;
  /** C10r "Waiting" pill while it hasn't reached the server. */
  waiting: boolean;
  closed: boolean;
  /** PER-154 C10r: missed, past the late window. */
  missed: boolean;
  /** PER-154 C10r: "Paused by Ellie". */
  paused: boolean;
  /** PER-154 C10p: a past response the chevron opens. */
  opens: boolean;
  /** PER-247: missed, so it can be dismissed. */
  dismiss?: DismissibleForm;
};

export type CoachFormsView = {
  toFill: FormCard[];
  /** This week's, then paused ones. What waits to send is always here. */
  done: DoneRow[];
  /** PER-247: there are answered ones from before this week. */
  hasPast: boolean;
  /** Titles saved on this phone that haven't sent yet. */
  waitingTitles: string[];
};

/**
 * The local states as the screens see them. A form "waiting to send" whose
 * queue row can no longer send (retries used up, refused for good,
 * discarded on the sync-failed screen) is a draft again: it goes back to
 * "To fill in" with its answers (Inspector Brad, #571). A dismissal that can
 * no longer reach the server shows the form again in the same way (PER-247).
 */
export function withLiveQueue(
  locals: readonly LocalFormState[],
  liveIds: ReadonlySet<string>,
  liveDismissals: ReadonlySet<string>,
): LocalFormState[] {
  return locals.map((l) => {
    if (isWaiting(l) && !liveIds.has(l.requestId)) {
      return { ...l, submittedAt: null };
    }
    return l.dismissed &&
      !l.dismissed.synced &&
      !liveDismissals.has(l.requestId)
      ? { ...l, dismissed: undefined }
      : l;
  });
}

/**
 * PER-247: this phone dismissed this send of the form. The server leaves it
 * out too; this covers offline, and a list read before it heard.
 */
export function isDismissed(
  local: LocalFormState | undefined,
  form: { sentAt: string },
): boolean {
  return !!local?.dismissed && local.dismissed.sentAt === form.sentAt;
}

/** The requests this phone hasn't dismissed. */
export function notDismissed(
  requests: readonly AthleteFormRequest[],
  locals: readonly LocalFormState[],
): AthleteFormRequest[] {
  const byId = new Map(locals.map((l) => [l.requestId, l]));
  return requests.filter((r) => !isDismissed(byId.get(r.id), r));
}

/**
 * Past the 7 days it could still be sent in. The server has dropped it by now;
 * a phone that's been offline hasn't heard.
 */
function hasClosed(r: Pick<AthleteFormRequest, "closesAt">, now: Date) {
  return !!r.closesAt && new Date(r.closesAt).getTime() < now.getTime();
}

/** Sent from this phone, not yet on the server, not closed. */
export function isWaiting(local: LocalFormState | undefined): boolean {
  return (
    !!local &&
    local.submittedAt !== null &&
    local.sentAt === null &&
    !local.closed &&
    !local.rejected
  );
}

/** A local state that has left the to-fill list. */
function isSubmitted(local: LocalFormState | undefined): boolean {
  return (
    !!local && (local.closed || (local.submittedAt !== null && !local.rejected))
  );
}

/** Still to fill in: not sent from here, dismissed or closed. */
function isToFill(
  r: AthleteFormRequest,
  local: LocalFormState | undefined,
  now: Date,
): boolean {
  return !isSubmitted(local) && !isDismissed(local, r) && !hasClosed(r, now);
}

/** "today", "yesterday", "last Sunday" within the week, else "12 Oct". */
export function pastDay(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const days = -dayOffset(d, now);
  if (days <= 0) return t("train:forms.past.today");
  if (days === 1) return t("train:forms.past.yesterday");
  if (days < 7) {
    return t("train:forms.past.lastWeekday", { weekday: weekday(d, "long") });
  }
  return dayMonth(iso, now);
}

function sentLabel(iso: string, now: Date): string {
  const days = -dayOffset(new Date(iso), now);
  return days <= 1 ? clockTime(iso) : dayTime(iso, now);
}

/** "Ellie" from a coach's name; null without one. */
function coachFirst(name: string | null): string | null {
  return firstName(name ?? "") || null;
}

/** C10p "Ellie replied", also without a name. */
export function repliedLine(coachName: string | null): string {
  const name = coachFirst(coachName);
  return name
    ? t("train:forms.replied", { name })
    : t("train:forms.coachReplied");
}

/** C10r "Paused by Ellie". Pauses have no end date, so no "until". */
export function pausedLine(coachName: string | null): string {
  const name = coachFirst(coachName);
  return name
    ? t("train:forms.pausedBy", { name })
    : t("train:forms.pausedByCoach");
}

type TimedRow = { row: DoneRow; at: string };

function doneRow(
  r: Pick<DoneRow, "requestId" | "title" | "subtitle"> & Partial<DoneRow>,
): DoneRow {
  return {
    waiting: false,
    closed: false,
    missed: false,
    paused: false,
    opens: false,
    ...r,
  };
}

const dismissible = (
  requestId: string,
  form: Pick<AthleteFormRequest, "title" | "coach" | "trigger" | "sentAt">,
): DismissibleForm => ({
  requestId,
  title: form.title,
  coachId: form.coach.id,
  trigger: form.trigger,
  sentAt: form.sentAt,
});

/** An answered form from the server's history. */
function answeredRow(h: FormHistoryItem, now: Date): TimedRow {
  const at = h.response?.submittedAt ?? h.sentAt;
  const sentText = t("train:forms.sent", { when: sentLabel(at, now) });
  return {
    row: doneRow({
      requestId: h.requestId,
      title: `${h.title} · ${pastDay(at, now)}`,
      subtitle: h.response?.replyText
        ? `${sentText} · ${repliedLine(h.coach.name)}`
        : sentText,
      opens: h.response !== null,
    }),
    at,
  };
}

/** On or after this week's Monday, local time. */
const isThisWeek = (at: string, now: Date) =>
  new Date(at).getTime() >= weekStart(now).getTime();

const newestFirst = (a: TimedRow, b: TimedRow) => b.at.localeCompare(a.at);

/**
 * PER-247: a coach's answered forms from before this week, newest first. Each
 * opens, because the coach's reply is there. Missed ones aren't listed.
 */
export function pastCheckIns(
  history: AthleteFormHistory | null | undefined,
  coachId: string,
  now: Date = new Date(),
): DoneRow[] {
  return (history?.items ?? [])
    .filter(
      (h) =>
        h.coach.id === coachId &&
        h.status === "completed" &&
        h.response !== null,
    )
    .map((h) => answeredRow(h, now))
    .filter((r) => !isThisWeek(r.at, now))
    .sort(newestFirst)
    .map((r) => r.row);
}

/**
 * The Coach tab's forms for one coach: to fill in (C10p), then "Done and
 * missed" (C10r). Done rows merge what this phone sent (waiting, sent, no
 * longer needed) with the server's history (PER-154: completed with the
 * coach's reply, missed); the server's word wins for a request both know.
 *
 * PER-247: done and missed rows are this week's only; {@link pastCheckIns}
 * has the older answers. Forms to fill in stay whatever their week, and so
 * does anything still waiting to send. Paused forms come last.
 */
export function coachFormsView(input: {
  requests: readonly AthleteFormRequest[];
  locals: readonly LocalFormState[];
  coachId: string;
  history?: AthleteFormHistory | null;
  now?: Date;
}): CoachFormsView {
  const now = input.now ?? new Date();
  const byId = new Map(input.locals.map((l) => [l.requestId, l]));
  const toFill: FormCard[] = input.requests
    .filter(
      (r) => r.coach.id === input.coachId && isToFill(r, byId.get(r.id), now),
    )
    .map((r) => {
      const due = dueLine(r, now);
      const questions = r.version.questions;
      const local = byId.get(r.id);
      return {
        requestId: r.id,
        title: r.title,
        due,
        detail:
          due.tone === "late"
            ? (lateNote(r, now) ?? questionCount(questions.length))
            : questionCount(questions.length),
        started: !!local && Object.keys(local.answers).length > 0,
        ...(due.tone === "late" ? { dismiss: dismissible(r.id, r) } : {}),
      };
    });
  const sent = input.locals
    .filter((l) => l.coachId === input.coachId && isSubmitted(l))
    .sort((a, b) =>
      (b.submittedAt ?? b.updatedAt).localeCompare(
        a.submittedAt ?? a.updatedAt,
      ),
    );
  const history = (input.history?.items ?? []).filter(
    (h) =>
      h.coach.id === input.coachId &&
      (h.status === "completed" || !isDismissed(byId.get(h.requestId), h)),
  );
  const fromServer = new Set(history.map((h) => h.requestId));
  const rows: TimedRow[] = [];
  for (const l of sent) {
    if (fromServer.has(l.requestId)) continue;
    const at = l.submittedAt ?? l.updatedAt;
    const title = `${l.title} · ${pastDay(at, now)}`;
    if (l.closed) {
      rows.push({
        row: doneRow({
          requestId: l.requestId,
          title,
          subtitle: t("train:forms.noLongerNeeded"),
          closed: true,
        }),
        at,
      });
    } else if (l.sentAt === null) {
      rows.push({
        row: doneRow({
          requestId: l.requestId,
          title,
          subtitle: t("train:forms.waitingSaved", { time: clockTime(at) }),
          waiting: true,
        }),
        at,
      });
    } else {
      rows.push({
        row: doneRow({
          requestId: l.requestId,
          title,
          subtitle: t("train:forms.sent", { when: sentLabel(l.sentAt, now) }),
        }),
        at,
      });
    }
  }
  for (const h of history) {
    if (h.status === "completed") {
      rows.push(answeredRow(h, now));
    } else {
      const at = h.dueAt ?? h.sentAt;
      rows.push({
        row: doneRow({
          requestId: h.requestId,
          title: `${h.title} · ${pastDay(at, now)}`,
          subtitle: h.replaced
            ? t("train:forms.missedReplaced")
            : t("train:forms.missed"),
          missed: true,
          dismiss: dismissible(h.requestId, h),
        }),
        at,
      });
    }
  }
  const recent = rows
    .filter((r) => r.row.waiting || isThisWeek(r.at, now))
    .sort(newestFirst);
  const paused: DoneRow[] = (input.history?.paused ?? [])
    .filter((p) => p.coach.id === input.coachId)
    .map((p) =>
      doneRow({
        requestId: `paused:${p.formId}`,
        title: p.title,
        subtitle: pausedLine(p.coach.name),
        paused: true,
      }),
    );
  return {
    toFill,
    done: [...recent.map((r) => r.row), ...paused],
    hasPast: pastCheckIns(input.history, input.coachId, now).length > 0,
    waitingTitles: sent
      .filter((l) => !l.closed && l.sentAt === null)
      .map((l) => l.title),
  };
}

/** C10r offline note, naming what waits to send. */
export function offlineLine(waitingTitles: readonly string[]): string {
  if (waitingTitles.length === 1) {
    return t("train:forms.offline.one", { title: waitingTitles[0] });
  }
  if (waitingTitles.length > 1) {
    return t("train:forms.offline.many", { number: waitingTitles.length });
  }
  return t("train:forms.offline.none");
}

/**
 * Forms still to fill in, late ones included, from the coaches the athlete has
 * now (Train's badge). A form from a coach they've left can't be opened from
 * Plan, so it isn't counted and the number can always be cleared.
 */
export function dueCount(
  requests: readonly AthleteFormRequest[],
  locals: readonly LocalFormState[],
  coachIds: ReadonlySet<string>,
  now: Date = new Date(),
): number {
  const byId = new Map(locals.map((l) => [l.requestId, l]));
  return requests.filter(
    (r) => coachIds.has(r.coach.id) && isToFill(r, byId.get(r.id), now),
  ).length;
}

// ── Joining forms (C10q) ─────────────────────────────────────────────────────

/** One coach's "when they join" forms still to fill in, in the coach's order. */
export function joiningForms(
  requests: readonly AthleteFormRequest[],
  locals: readonly LocalFormState[],
  coachId: string,
): AthleteFormRequest[] {
  const byId = new Map(locals.map((l) => [l.requestId, l]));
  return requests.filter(
    (r) =>
      r.coach.id === coachId &&
      r.trigger === "on_join" &&
      !isSubmitted(byId.get(r.id)),
  );
}

/**
 * Open C10q by itself only while none of the joining forms has been seen on
 * that page or started.
 */
export function shouldShowJoinIntro(
  joining: readonly AthleteFormRequest[],
  locals: readonly LocalFormState[],
): boolean {
  if (joining.length === 0) return false;
  const byId = new Map(locals.map((l) => [l.requestId, l]));
  return joining.every((r) => {
    const local = byId.get(r.id);
    return (
      !local || (!local.introSeen && Object.keys(local.answers).length === 0)
    );
  });
}

const NUMBER_WORDS = [
  "train:forms.numberWord.n0",
  "train:forms.numberWord.n1",
  "train:forms.numberWord.n2",
  "train:forms.numberWord.n3",
  "train:forms.numberWord.n4",
  "train:forms.numberWord.n5",
  "train:forms.numberWord.n6",
  "train:forms.numberWord.n7",
  "train:forms.numberWord.n8",
  "train:forms.numberWord.n9",
  "train:forms.numberWord.n10",
] as const;

/** C10q "Two forms to get started". */
export function joinHeadline(count: number): string {
  const word = NUMBER_WORDS[count];
  const number = word ? t(word) : String(count);
  return t("train:forms.join.headline", { count, number });
}

/** C10q strip: forms, questions, about N min. */
export function joinSummary(joining: readonly AthleteFormRequest[]): {
  forms: number;
  questions: number;
  minutes: number;
} {
  const all = joining.flatMap((r) => r.version.questions);
  return {
    forms: joining.length,
    questions: all.length,
    minutes: joining.reduce((n, r) => n + minutesFor(r.version.questions), 0),
  };
}

/** The next joining form after `afterId` (the one just sent), if any. */
export function nextJoiningForm(
  requests: readonly AthleteFormRequest[],
  locals: readonly LocalFormState[],
  coachId: string,
  afterId: string,
): AthleteFormRequest | null {
  return (
    joiningForms(requests, locals, coachId).find((r) => r.id !== afterId) ??
    null
  );
}
