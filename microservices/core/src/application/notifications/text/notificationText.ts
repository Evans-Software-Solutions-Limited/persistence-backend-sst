import { formatDate, formatTime } from "@persistence/i18n";
import { pushText } from "../../coaching/events/kinds";
import { type Language, type Translate, translator } from "./serverText";

/**
 * Every notification the server writes, by template (PER-246). A handler names
 * the template and its values with `notice()`; `NotificationRepository` stores
 * both, and writes the title and message in the recipient's language.
 *
 * Values are saved as JSON: dates are ISO strings, and a missing name is null
 * so each language can say "your coach" its own way.
 */
export interface NotificationParams {
  coachMessage: { coach: string | null; count: number };
  coachEvent: {
    kind: string;
    client: string | null;
    payload: Record<string, unknown>;
  };
  coachUpdates: { client: string | null; count: number };
  coachInvite: { coach: string | null; code: string };
  coachRequestAccepted: { coach: string | null; physio: boolean };
  coachBrief: { coach: string | null; physio: boolean };
  coachWelcome: { coach: string | null; physio: boolean };
  mealPlanAssigned: { coach: string | null };
  friendRequest: Record<string, never>;
  sentWorkoutReceived: {
    sender: string | null;
    workout: string;
    startedAt: string;
    timeZone: string;
  };
  sentWorkoutReminder: {
    sender: string | null;
    workout: string;
    expiresAt: string;
    timeZone: string;
  };
  sentWorkoutLastReminder: {
    sender: string | null;
    workout: string;
    expiresAt: string;
    timeZone: string;
    now: string;
  };
  sentWorkoutNotSaved: { recipient: string | null };
  sentWorkoutExpired: { recipient: string | null };
}
export type NotificationTemplate = keyof NotificationParams;

/** No `message` means the message is someone's own words, kept as written. */
interface Rendered {
  title: string;
  message?: string;
}

/** "Coach Sam" for a trainer, "Sam" for a physio. */
const coachTitle = (
  t: Translate,
  { coach, physio }: { coach: string; physio: boolean },
) => (physio ? coach : t("notifications:names.coach", { name: coach }));

const DEFAULT_TIME_ZONE = "Europe/London";
/** A stored zone this runtime doesn't know must not stop the notification. */
function inZone<T>(timeZone: string, format: (zone: string) => T): T {
  try {
    return format(timeZone);
  } catch {
    return format(DEFAULT_TIME_ZONE);
  }
}
const weekdayAndTime = (iso: string, timeZone: string, language: Language) =>
  inZone(timeZone, (zone) => ({
    weekday: formatDate(new Date(iso), language, {
      weekday: "short",
      timeZone: zone,
    }),
    time: formatTime(new Date(iso), language, zone),
  }));
const localDay = (iso: string, timeZone: string) =>
  inZone(timeZone, (zone) =>
    formatDate(new Date(iso), "en", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      timeZone: zone,
    }),
  );

type Templates = {
  [K in NotificationTemplate]: (
    params: NotificationParams[K],
    t: Translate,
    language: Language,
  ) => Rendered;
};

const TEMPLATES: Templates = {
  coachMessage: ({ coach, count }, t) => ({
    title: t("notifications:coachMessage.title", {
      name: coach ?? t("notifications:names.yourCoach"),
    }),
    message:
      count > 1
        ? t("notifications:coachMessage.count", { count })
        : t("notifications:coachMessage.read"),
  }),
  coachEvent: ({ kind, client, payload }, _t, language) => {
    const { title, body } = pushText(kind, client, payload, null, language);
    return { title, message: body };
  },
  coachUpdates: ({ client, count }, t) => ({
    title: t("notifications:coachEvent.updates", {
      name: client ?? t("notifications:names.yourClient"),
      count,
    }),
    message: "",
  }),
  coachInvite: ({ coach, code }, t) => ({
    title: t("notifications:coachInvite.title", {
      name: coach ?? t("notifications:names.yourCoach"),
    }),
    message: t("notifications:coachInvite.message", { code }),
  }),
  coachRequestAccepted: ({ coach, physio }, t) => ({
    title: t("notifications:requestAccepted.title"),
    message: t("notifications:requestAccepted.message", {
      name: coach
        ? coachTitle(t, { coach, physio })
        : t("notifications:names.yourCoach"),
    }),
  }),
  coachBrief: ({ coach, physio }, t) => ({
    title: coach
      ? t("notifications:brief.title", {
          name: coachTitle(t, { coach, physio }),
        })
      : t("notifications:brief.titleNoName"),
  }),
  coachWelcome: ({ coach, physio }, t) => ({
    title: coach
      ? t("notifications:welcome.title", {
          name: coachTitle(t, { coach, physio }),
        })
      : t("notifications:welcome.titleNoName"),
  }),
  mealPlanAssigned: ({ coach }, t) => ({
    title: t("notifications:mealPlan.title", {
      name: coach || t("notifications:names.yourCoach"),
    }),
  }),
  friendRequest: (_params, t) => ({
    title: t("notifications:friendRequest.title"),
    message: t("notifications:friendRequest.message"),
  }),
  // Copy from the signed-off canvas (PER-252, P1). Times are the recipient's.
  sentWorkoutReceived: (p, t, language) => ({
    title: t("notifications:sentWorkout.receivedTitle", {
      name: p.sender ?? t("notifications:names.partner"),
    }),
    message: t("notifications:sentWorkout.receivedBody", {
      workout: p.workout,
      ...weekdayAndTime(p.startedAt, p.timeZone, language),
    }),
  }),
  sentWorkoutReminder: (p, t, language) => ({
    title: p.sender
      ? t("notifications:sentWorkout.reminderTitle", { name: p.sender })
      : t("notifications:sentWorkout.reminderTitleNoName"),
    message: t("notifications:sentWorkout.reminderBody", {
      workout: p.workout,
      ...weekdayAndTime(p.expiresAt, p.timeZone, language),
    }),
  }),
  sentWorkoutLastReminder: (p, t, language) => {
    const { time } = weekdayAndTime(p.expiresAt, p.timeZone, language);
    const today =
      localDay(p.expiresAt, p.timeZone) === localDay(p.now, p.timeZone);
    return {
      title: p.sender
        ? t("notifications:sentWorkout.lastTitle", { name: p.sender })
        : t("notifications:sentWorkout.lastTitleNoName"),
      message: today
        ? t("notifications:sentWorkout.lastToday", { workout: p.workout, time })
        : t("notifications:sentWorkout.lastTomorrow", {
            workout: p.workout,
            time,
          }),
    };
  },
  sentWorkoutNotSaved: ({ recipient }, t) => ({
    title: t("notifications:sentWorkout.notSaved", {
      name: recipient ?? t("notifications:names.partner"),
    }),
  }),
  sentWorkoutExpired: ({ recipient }, t) => ({
    title: t("notifications:sentWorkout.expired", {
      name: recipient ?? t("notifications:names.partner"),
    }),
  }),
};

export function renderNotification<K extends NotificationTemplate>(
  template: K,
  params: NotificationParams[K],
  language: Language,
): Rendered {
  return TEMPLATES[template](params, translator(language), language);
}

export interface TemplateRef {
  key: NotificationTemplate;
  params: Record<string, unknown>;
}

/**
 * A notification's words, to spread into `NotificationRepository.create`: the
 * English, and the template that writes them again in another language.
 * `ownWords` is a message someone wrote themselves; it is never translated.
 */
export function notice<K extends NotificationTemplate>(
  key: K,
  params: NotificationParams[K],
  ownWords?: string,
): { title: string; message: string; template: TemplateRef } {
  const { title, message } = renderNotification(key, params, "en");
  return {
    title,
    message: message ?? ownWords ?? "",
    template: { key, params },
  };
}
