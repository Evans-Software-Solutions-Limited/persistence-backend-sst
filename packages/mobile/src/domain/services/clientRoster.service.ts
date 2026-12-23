import { t } from "@persistence/i18n";
import type {
  RosterCheckIn,
  TrainerClient,
} from "@/domain/models/trainerClient";
import { dayAndMonth, weekdayName } from "./coachCalendar.service";

/**
 * PER-188 (C8c): the coach iPhone Clients list — the seats eyebrow, the
 * filter pills (All · Need attention · To review · Ending) and the violet
 * check-in line under each row's programme. Pure; the presenter renders it.
 *
 * Adherence is never blended (Brad, 3 Dec): "Need attention" reads the
 * per-area training state the server sends, not a single score.
 */

export type ClientFilter = "all" | "attention" | "toReview" | "ending";

export const CLIENT_FILTERS: readonly { id: ClientFilter; label: string }[] = [
  {
    id: "all",
    get label() {
      return t("coach:today.all");
    },
  },
  {
    id: "attention",
    get label() {
      return t("coach:roster.attention");
    },
  },
  {
    id: "toReview",
    get label() {
      return t("coach:roster.toReview");
    },
  },
  {
    id: "ending",
    get label() {
      return t("coach:roster.ending");
    },
  },
];

/** A programme counts as ending within this many days (as Coach Home). */
export const ENDING_WITHIN_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;
/** "14 OF 20 SEATS" for a finite cap; "14 ACTIVE" when uncapped or unknown. */
export function seatsEyebrow(
  activeCount: number,
  limit: number | null | undefined,
): string {
  return typeof limit === "number"
    ? t("coach:roster.seats", { active: activeCount, count: limit })
    : t("coach:roster.active", { number: activeCount });
}

/** An active client whose training is behind, or whose check-in is overdue. */
export function needsAttention(c: TrainerClient): boolean {
  if (c.status !== "active") return false;
  if (c.checkIn?.state === "overdue") return true;
  if (c.adherenceByArea != null) {
    return c.adherenceByArea.training?.state === "behind";
  }
  // Older server or cache without per-area adherence: its own flags.
  return (
    c.band === "atRisk" ||
    c.band === "crisis" ||
    c.flags.some((f) => /missed/i.test(f.label))
  );
}

export function toReview(c: TrainerClient): boolean {
  return c.checkIn?.state === "toReview";
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** Whole calendar days from `now`'s day to a `YYYY-MM-DD` (negative = past). */
function daysUntil(date: string, now: number): number {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const target = new Date(y!, m! - 1, d!).getTime();
  return Math.round((target - startOfDay(now)) / DAY_MS);
}

/** An active client whose live programme ends today or in the next 14 days. */
export function endingSoon(c: TrainerClient, now: number): boolean {
  if (c.status !== "active" || !c.programEndDate) return false;
  const days = daysUntil(c.programEndDate, now);
  return days >= 0 && days <= ENDING_WITHIN_DAYS;
}

function matches(c: TrainerClient, filter: ClientFilter, now: number) {
  switch (filter) {
    case "attention":
      return needsAttention(c);
    case "toReview":
      return toReview(c);
    case "ending":
      return endingSoon(c, now);
    default:
      return true;
  }
}

/** Pill counts over the whole roster (independent of search). */
export function filterCounts(
  clients: readonly TrainerClient[],
  now: number,
): Record<ClientFilter, number> {
  const out: Record<ClientFilter, number> = {
    all: 0,
    attention: 0,
    toReview: 0,
    ending: 0,
  };
  for (const c of clients) {
    for (const { id } of CLIENT_FILTERS) {
      if (matches(c, id, now)) out[id] += 1;
    }
  }
  return out;
}

/** The roster for one pill and a case-insensitive name search. */
export function filterRoster(
  clients: readonly TrainerClient[],
  filter: ClientFilter,
  query: string,
  now: number,
): TrainerClient[] {
  const q = query.trim().toLowerCase();
  return clients.filter(
    (c) => matches(c, filter, now) && (!q || c.name.toLowerCase().includes(q)),
  );
}

/** "Today", a weekday within the last 6 days, else "12 Nov". */
function dayLabel(iso: string, now: number): string {
  const at = new Date(iso).getTime();
  const ago = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);
  const d = new Date(at);
  if (ago <= 0) return t("coach:days.today");
  if (ago < 7) return weekdayName(d);
  return dayAndMonth(d);
}

export type CheckInTone = "review" | "overdue" | "reviewed";

/** The row's check-in line, or null when there's nothing to show. */
export function checkInLine(
  checkIn: RosterCheckIn | null | undefined,
  now: number,
): { text: string; tone: CheckInTone } | null {
  if (!checkIn) return null;
  if (checkIn.state === "overdue") {
    const days = Math.floor((now - new Date(checkIn.at).getTime()) / DAY_MS);
    return {
      text:
        days >= 1
          ? t("coach:roster.overdueDays", { number: days })
          : t("coach:adherence.overdue"),
      tone: "overdue",
    };
  }
  if (checkIn.state === "toReview") {
    return {
      text: t("coach:roster.dayToReview", { day: dayLabel(checkIn.at, now) }),
      tone: "review",
    };
  }
  return {
    text: t("coach:roster.dayReviewed", { day: dayLabel(checkIn.at, now) }),
    tone: "reviewed",
  };
}
