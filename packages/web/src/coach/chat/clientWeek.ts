import { t } from "@persistence/i18n";
import type { FormResponse, RosterClient } from "../api/types";
import { clock, weekdayName } from "../calendar/lib";
import type { CoachSession, SessionKind } from "../calendar/types";
import { checkInLine, programmeLines } from "../clients/roster";

/**
 * PER-224: the "Priya this week" panel beside a Messages thread (C6a). Every
 * figure is one the app already reads: the roster (training adherence, the
 * check-in line, programmes), the coach's calendar (the next booked session)
 * and the client's latest check-in (a "yes" answer with details). Nothing
 * here recalculates adherence, and only the training area is shown, as its
 * own figure (never a blended score).
 */

/** amber = behind or worth a look; red = overdue; null = plain. */
export type WeekTone = "warn" | "bad" | null;

export interface WeekRow {
  key: string;
  label: string;
  value: string;
  tone: WeekTone;
}

/** The kind of session, as the canvas writes it after the time. */
const KIND_SHORT: Record<SessionKind, string> = {
  in_person: "in person",
  video: "video",
  check_in_call: "check-in call",
  own_training: "own training",
};

/** "Fri 12:30 · video", or the workout's name when one is attached. */
export function weekSessionLine(s: CoachSession): string {
  const at = new Date(s.startsAt);
  return `${weekdayName(at)} ${clock(at)} · ${s.workout?.name ?? KIND_SHORT[s.kind]}`;
}

/** "3 of 4" (training this week); "3" with no target. */
export function sessionsFigure(
  t: NonNullable<NonNullable<RosterClient["adherenceByArea"]>["training"]>,
): string {
  return t.target === null ? String(t.done) : `${t.done} of ${t.target}`;
}

/**
 * Yes-with-details answers on the latest check-in ("Any pain or injury?" →
 * “knee a bit sore”): the notes the coach should see beside the thread.
 */
export function flaggedAnswers(
  latest: FormResponse | null | undefined,
): { prompt: string; details: string }[] {
  if (!latest) return [];
  const out: { prompt: string; details: string }[] = [];
  for (const q of latest.version.questions) {
    if (q.type !== "yes_no") continue;
    const a = latest.answers[q.id];
    if (typeof a !== "object" || a === null) continue;
    const { value, details } = a as { value?: unknown; details?: unknown };
    if (value !== true || typeof details !== "string") continue;
    const text = details.trim();
    if (text) out.push({ prompt: q.prompt, details: text });
  }
  return out;
}

/** The repeating check-in triggers (not intake `on_join`, one-off `once`, or exit `on_end`). */
const CHECK_IN_TRIGGERS: ReadonlySet<string> = new Set(["weekly", "daily"]);

/** How far back a check-in still counts as this week's news. */
export const CHECK_IN_FRESH_DAYS = 7;

/**
 * The newest repeating check-in submitted in the last 7 days, or null.
 * `responses` is newest first, as the server sends it. The server already
 * limits repeating requests to the current coaching relationship (since it
 * started); only exit forms reach back to an earlier stint, and their
 * trigger (`on_end`) is skipped here, as are intake and one-off forms.
 */
export function latestCheckIn(
  responses: readonly FormResponse[] | null | undefined,
  now: number,
): FormResponse | null {
  const from = now - CHECK_IN_FRESH_DAYS * 86_400_000;
  for (const r of responses ?? []) {
    if (!CHECK_IN_TRIGGERS.has(r.trigger)) continue;
    const at = Date.parse(r.submittedAt);
    // Newest first: the first check-in decides; an older one never shows.
    // A future time (the coach's clock behind the server's) still counts.
    return Number.isFinite(at) && at >= from ? r : null;
  }
  return null;
}

export const COULD_NOT_LOAD = "Couldn’t load";

/**
 * The panel's rows, in the canvas order: Sessions, Next, Check-in, notes,
 * Programme. A row with nothing to say is left out, except Next ("None
 * booked") and Programme ("No programme"), which always answer.
 *
 * `next`: the line, null for none booked, undefined while loading.
 */
export function weekRows(
  client: RosterClient,
  next: string | null | undefined,
  latest: FormResponse | null | undefined,
  now: number,
): WeekRow[] {
  const rows: WeekRow[] = [];
  const training = client.adherenceByArea?.training;
  if (training) {
    rows.push({
      key: "sessions",
      label: "Sessions",
      value: sessionsFigure(training),
      tone: training.state === "behind" ? "warn" : null,
    });
  }
  rows.push({
    key: "next",
    label: "Next",
    value: next === undefined ? "…" : (next ?? "None booked"),
    tone: null,
  });
  const ci = checkInLine(client.checkIn, now);
  if (ci) {
    const day = ci.day === t("webCoach:say.today") ? "today" : ci.day;
    rows.push({
      key: "check-in",
      label: "Check-in",
      value: ci.tone === "overdue" ? ci.text : `Sent ${day} · ${ci.text}`,
      tone: ci.tone === "overdue" ? "bad" : null,
    });
  }
  flaggedAnswers(latest).forEach((f, i) => {
    rows.push({
      key: `note-${i}`,
      label: f.prompt,
      value: `“${f.details}”`,
      tone: "warn",
    });
  });
  rows.push({
    key: "programme",
    label: "Programme",
    value: programmeLines(client)[0] ?? "No programme",
    tone: null,
  });
  return rows;
}
