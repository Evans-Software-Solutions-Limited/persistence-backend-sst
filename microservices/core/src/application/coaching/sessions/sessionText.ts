import { formatDate } from "@persistence/i18n";
import {
  type Language,
  type Translate,
  translator,
} from "../../notifications/text/serverText";
import { safeTimeZone } from "../scheduler/zonedTime";

/** The words of a session push. Pure: no database and no sending. */

export type CoachSessionPushAction =
  | "booked"
  | "moved"
  | "cancelled"
  | "reminder";

function labelOf(kind: string, t: Translate): string {
  switch (kind) {
    case "in_person":
    case "video":
    case "check_in_call":
    case "own_training":
      return t(`notifications:session.kind.${kind}`);
    default:
      return t("notifications:session.kind.other");
  }
}

export const kindLabel = (kind: string, language: Language = "en"): string =>
  labelOf(kind, translator(language));

/** "Tue 1 Dec, 09:00" in the athlete's zone. */
export function formatWhen(
  instant: Date,
  tz: string,
  language: Language = "en",
): string {
  return formatDate(instant, language, {
    timeZone: safeTimeZone(tz),
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

/** One athlete push's title and body. */
export function sessionPushText(
  action: CoachSessionPushAction,
  input: {
    coachName: string | null;
    kind: string;
    startsAt: Date;
    timeZone: string;
    location?: string | null;
    occurrences?: number | null;
  },
  language: Language = "en",
): { title: string; body: string } {
  const t = translator(language);
  const when = formatWhen(input.startsAt, input.timeZone, language);
  const label = labelOf(input.kind, t);
  const name = input.coachName || t("notifications:names.yourCoach");
  switch (action) {
    case "booked":
      return {
        title: t("notifications:session.booked", { name }),
        body: [
          label,
          when,
          input.occurrences && input.occurrences > 1
            ? t("notifications:session.weekly", { count: input.occurrences })
            : null,
        ]
          .filter(Boolean)
          .join(" · "),
      };
    case "moved":
      return {
        title: t("notifications:session.moved", { name }),
        body: `${label} · ${t("notifications:session.now", { when })}`,
      };
    case "cancelled":
      return {
        title: t("notifications:session.cancelled", { name }),
        body: `${label} · ${when}`,
      };
    case "reminder":
      return {
        title: input.coachName
          ? t("notifications:session.reminder", { name })
          : t("notifications:session.reminderNoName"),
        body: [label, when, input.location?.trim() || null]
          .filter(Boolean)
          .join(" · "),
      };
  }
}
