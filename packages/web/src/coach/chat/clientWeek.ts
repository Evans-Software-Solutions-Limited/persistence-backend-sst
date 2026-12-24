import { t } from "@persistence/i18n";
import type { FormResponse, RosterClient, TextTranslation } from "../api/types";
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
  /** `value` translated, when the client wrote it (PER-246). */
  translation?: TextTranslation;
  /** The client's own words in `value`. */
  typed?: string;
}

/** The kind of session, as the canvas writes it after the time. */
const KIND_SHORT = {
  in_person: "webCoachTools:chat.kind.in_person",
  video: "webCoachTools:chat.kind.video",
  check_in_call: "webCoachTools:chat.kind.check_in_call",
  own_training: "webCoachTools:chat.kind.own_training",
} as const satisfies Record<SessionKind, string>;

/** "Fri 12:30 · video", or the workout's name when one is attached. */
export function weekSessionLine(s: CoachSession): string {
  const at = new Date(s.startsAt);
  return `${weekdayName(at)} ${clock(at)} · ${s.workout?.name ?? t(KIND_SHORT[s.kind])}`;
}

/** "3 of 4" (training this week); "3" with no target. */
export function sessionsFigure(
  figure: NonNullable<NonNullable<RosterClient["adherenceByArea"]>["training"]>,
): string {
  const { done, target } = figure;
  return target === null
    ? String(done)
    : t("webCoachTools:chat.sessionsFigure", { done, target });
}

/**
 * Yes-with-details answers on the latest check-in ("Any pain or injury?" →
 * “knee a bit sore”): the notes the coach should see beside the thread.
 */
export function flaggedAnswers(
  latest: FormResponse | null | undefined,
): { prompt: string; details: string; translation?: TextTranslation }[] {
  if (!latest) return [];
  const out: ReturnType<typeof flaggedAnswers> = [];
  for (const q of latest.version.questions) {
    if (q.type !== "yes_no") continue;
    const a = latest.answers[q.id];
    if (typeof a !== "object" || a === null) continue;
    const { value, details } = a as { value?: unknown; details?: unknown };
    if (value !== true || typeof details !== "string") continue;
    const text = details.trim();
    const translation = latest.translations?.answers?.[q.id];
    if (text) {
      out.push({
        prompt: q.prompt,
        details: text,
        ...(translation ? { translation } : {}),
      });
    }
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

export const couldNotLoad = () => t("webCoachTools:chat.couldNotLoad");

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
      label: t("webCoachTools:chat.weekSessions"),
      value: sessionsFigure(training),
      tone: training.state === "behind" ? "warn" : null,
    });
  }
  rows.push({
    key: "next",
    label: t("webCoachTools:chat.weekNext"),
    value:
      next === undefined ? "…" : (next ?? t("webCoachTools:chat.noneBooked")),
    tone: null,
  });
  const ci = checkInLine(client.checkIn, now);
  if (ci) {
    // "today" reads mid-sentence: told from the date, not the day's words.
    const sent = new Date(client.checkIn!.at).setHours(0, 0, 0, 0);
    const day =
      sent >= new Date(now).setHours(0, 0, 0, 0)
        ? t("webCoachTools:chat.sentToday")
        : ci.day;
    rows.push({
      key: "check-in",
      label: t("webCoachTools:say.checkIn"),
      value:
        ci.tone === "overdue"
          ? ci.text
          : t("webCoachTools:chat.weekSent", { day, text: ci.text }),
      tone: ci.tone === "overdue" ? "bad" : null,
    });
  }
  flaggedAnswers(latest).forEach((f, i) => {
    rows.push({
      key: `note-${i}`,
      label: f.prompt,
      value: t("webCoachTools:chat.quoted", { text: f.details }),
      tone: "warn",
      typed: f.details,
      ...(f.translation
        ? {
            translation: {
              ...f.translation,
              text: t("webCoachTools:chat.quoted", {
                text: f.translation.text,
              }),
            },
          }
        : {}),
    });
  });
  rows.push({
    key: "programme",
    label: t("webCoachTools:say.programme"),
    value: programmeLines(client)[0] ?? t("webCoachTools:say.noProgramme"),
    tone: null,
  });
  return rows;
}
