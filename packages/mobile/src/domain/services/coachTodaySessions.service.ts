import { t } from "@persistence/i18n";
import type { CoachCalendarRange } from "@/domain/models/coachCalendar";
import type { CoachScheduleSession } from "@/domain/models/coachNotifications";
import {
  addDays,
  clock,
  firstNameOf,
  lengthLabel,
  personName,
  rangeCovers,
  startOfDay,
} from "./coachCalendar.service";
import { sessionKindLabel } from "./coachNotifications.service";

/**
 * Today's booked sessions at the top of the coach's queue (PER-247, canvas
 * C4 and C5). They come from the calendar on this phone, so a session booked,
 * moved or cancelled here shows at once; the schedule in the Today read fills
 * in until the calendar has loaded. A day is the phone's own day, as in the
 * calendar itself. Pure.
 */

const MINUTE = 60_000;
/** Beyond this the row shows the clock time (the queue's own rule). */
const RELATIVE_MINUTES = 6 * 60;

/**
 * Sessions booked for today that haven't ended, soonest first. One that began
 * before midnight stays until it ends. Midnights are local, so the day a
 * clock change makes 23 or 25 hours long is still one day.
 */
export function sessionsForToday(
  calendar: Pick<CoachCalendarRange, "from" | "to" | "sessions"> | null,
  schedule: readonly CoachScheduleSession[],
  now: Date,
): CoachScheduleSession[] {
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const source: readonly CoachScheduleSession[] =
    calendar && rangeCovers(calendar, today, tomorrow)
      ? calendar.sessions
      : schedule;
  const starts = (s: CoachScheduleSession) => new Date(s.startsAt).getTime();
  return source
    .filter(
      (s) =>
        !s.cancelledAt &&
        starts(s) < tomorrow.getTime() &&
        new Date(s.endsAt).getTime() > now.getTime(),
    )
    .sort((a, b) => starts(a) - starts(b) || a.id.localeCompare(b.id));
}

export type TodaySessionView = {
  id: string;
  /** "Session today" or "Not confirmed". */
  state: string;
  /** "12:30". */
  at: string;
  title: string;
  detail: string;
  /** "now", "in 45 min", "in 2 h", then the clock time. */
  time: string;
  confirmed: boolean;
  /** Message the one client who hasn't accepted; otherwise open it. */
  action:
    | { kind: "open"; label: string }
    | { kind: "message"; label: string; clientId: string };
};

function timeUntil(start: Date, now: Date): string {
  const minutes = Math.ceil((start.getTime() - now.getTime()) / MINUTE);
  if (minutes <= 0) return t("coach:days.now");
  if (minutes < 60) return t("coach:days.inMinutes", { number: minutes });
  if (minutes < RELATIVE_MINUTES)
    return t("coach:days.inHours", { number: Math.round(minutes / 60) });
  return clock(start);
}

/** What one session's row says, and where its action goes. */
export function describeTodaySession(
  s: CoachScheduleSession,
  now: Date,
): TodaySessionView {
  const own = s.kind === "own_training";
  const people = s.attendees.filter((a) => a.status !== "cancelled");
  const waiting = own
    ? []
    : people.filter((a) => a.status === "invited" || a.status === "declined");
  const only = waiting.length === 1 ? waiting[0]! : null;

  let title = sessionKindLabel(s.kind);
  if (own) title = s.workout?.name ?? title;
  else if (people.length === 1) title = personName(people[0]!.name);
  else if (people.length > 1)
    title = t("coach:today.groupBooked", { number: people.length });

  let about = s.workout?.name ?? lengthLabel(s.durationMin);
  if (own) about = lengthLabel(s.durationMin);
  if (only) {
    about = t(
      only.status === "declined"
        ? "coach:today.declined"
        : "coach:today.notAccepted",
      { name: firstNameOf(only.name) },
    );
  } else if (waiting.length > 1) {
    about = t("coach:today.someNotAccepted", { number: waiting.length });
  }

  const start = new Date(s.startsAt);
  return {
    id: s.id,
    state:
      waiting.length > 0
        ? t("coach:today.notConfirmed")
        : t("coach:today.sessionToday"),
    at: clock(start),
    title,
    detail: `${sessionKindLabel(s.kind)} · ${about}`,
    time: timeUntil(start, now),
    confirmed: waiting.length === 0,
    action: only
      ? {
          kind: "message",
          label: t("coach:today.message"),
          clientId: only.clientId,
        }
      : { kind: "open", label: t("coach:today.open") },
  };
}
