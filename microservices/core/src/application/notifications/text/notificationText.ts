import { formatDate, formatTime } from "@persistence/i18n";
import { pushText } from "../../coaching/events/kinds";
import {
  type CoachSessionPushAction,
  sessionPushText,
} from "../../coaching/sessions/sessionText";
import { type Language, type Translate, translator } from "./serverText";

/** What a coach did for a client: `notifications:onBehalf.<action>`. */
export type OnBehalfAction =
  | "workoutAssigned"
  | "programmeChanged"
  | "workoutSwapped"
  | "workoutChanged"
  | "goalAssigned"
  | "workoutLogged"
  | "programmeAssigned"
  | "nutritionTarget"
  | "measurementLogged";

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
  onBehalf: { action: OnBehalfAction; coach: string | null };
  coachSession: {
    action: CoachSessionPushAction;
    coach: string | null;
    kind: string;
    startsAt: string;
    timeZone: string;
    location: string | null;
    occurrences: number | null;
  };
  formRequest: { coach: string | null; form: string };
  formReminder: { coach: string | null; form: string };
  streakProtected: { periods: number };
  streakMilestone: { count: number; unit: "day" | "week" };
  streakAtRisk: Record<string, never>;
  coachEndedCoaching: { coach: string | null };
  clientLeft: { client: string | null };
  clientLimitReached: Record<string, never>;
  subscriptionMoved: Record<string, never>;
  inviteCodeRequest: { client: string | null; physio: boolean };
  inviteCodeAccepted: { client: string | null };
  // Written by the database (create_pt_relationship_notifications), so these
  // names and values must match 20261223200000_notification_templates.sql.
  aiTrainerReady: Record<string, never>;
  coachRequest: { coach: string | null; role: string | null };
  clientAcceptedRequest: { client: string | null };
}
/** Templates the database fills in. It can only write the English. */
export const DATABASE_TEMPLATES: ReadonlySet<string> = new Set<
  keyof NotificationParams
>(["aiTrainerReady", "coachRequest", "clientAcceptedRequest"]);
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
  onBehalf: ({ action, coach }, t) => ({
    title: t(`notifications:onBehalf.${action}.title`),
    message: t(`notifications:onBehalf.${action}.message`, {
      name: coach || t("notifications:names.yourCoachInline"),
    }),
  }),
  coachSession: ({ action, coach, startsAt, ...session }, _t, language) => {
    const { title, body } = sessionPushText(
      action,
      { ...session, coachName: coach, startsAt: new Date(startsAt) },
      language,
    );
    return { title, message: body };
  },
  formRequest: ({ coach, form }, t) => ({
    title: t("notifications:form.request", {
      name: coach || t("notifications:names.yourCoach"),
      form,
    }),
    message: t("notifications:form.requestBody"),
  }),
  formReminder: ({ coach, form }, t) => ({
    title: t("notifications:form.reminder", { form }),
    message: t("notifications:form.reminderBody", {
      name: coach || t("notifications:names.yourCoach"),
    }),
  }),
  streakProtected: ({ periods }, t) => ({
    title: t("notifications:streak.protected"),
    message:
      periods === 1
        ? t("notifications:streak.protectedOne")
        : t("notifications:streak.protectedMany", { count: periods }),
  }),
  streakMilestone: ({ count, unit }, t) => ({
    title: t("notifications:streak.milestone"),
    message:
      unit === "day"
        ? t("notifications:streak.milestoneDays", { count })
        : count === 1
          ? t("notifications:streak.milestoneWeek", { count })
          : t("notifications:streak.milestoneWeeks", { count }),
  }),
  streakAtRisk: (_params, t) => ({
    title: t("notifications:streak.atRisk"),
    message: t("notifications:streak.atRiskBody"),
  }),
  coachEndedCoaching: ({ coach }, t) => ({
    title: t("notifications:ended.byCoach"),
    message: t("notifications:ended.byCoachBody", {
      name: coach ?? t("notifications:names.yourCoach"),
    }),
  }),
  clientLeft: ({ client }, t) => ({
    title: t("notifications:ended.byClient"),
    message: t("notifications:ended.byClientBody", {
      name: client ?? t("notifications:names.aClient"),
    }),
  }),
  clientLimitReached: (_params, t) => ({
    title: t("notifications:seats.title"),
    message: t("notifications:seats.body"),
  }),
  subscriptionMoved: (_params, t) => ({
    title: t("notifications:subscriptionMoved.title"),
    message: t("notifications:subscriptionMoved.body"),
  }),
  inviteCodeRequest: ({ client, physio }, t) => ({
    title: physio
      ? t("notifications:inviteCode.requestPhysio")
      : t("notifications:inviteCode.requestTraining"),
    message: t("notifications:inviteCode.requestBody", {
      name: client ?? t("notifications:names.aNewClient"),
    }),
  }),
  inviteCodeAccepted: ({ client }, t) => ({
    title: t("notifications:inviteCode.accepted"),
    message: t("notifications:inviteCode.acceptedBody", {
      name: client ?? t("notifications:names.aNewClient"),
    }),
  }),
  aiTrainerReady: (_params, t) => ({
    title: t("notifications:relationship.aiTitle"),
    message: t("notifications:relationship.aiBody"),
  }),
  // Without a name the database stores no message, so neither do these.
  coachRequest: ({ coach, role }, t) => ({
    title:
      role === "physiotherapist"
        ? t("notifications:relationship.requestPhysio")
        : t("notifications:relationship.requestTraining"),
    message:
      coach === null
        ? undefined
        : role === "physiotherapist"
          ? t("notifications:relationship.physiotherapist", { name: coach })
          : role === "personal_trainer"
            ? t("notifications:relationship.personal_trainer", { name: coach })
            : t("notifications:relationship.trainer", { name: coach }),
  }),
  clientAcceptedRequest: ({ client }, t) => ({
    title: t("notifications:relationship.accepted"),
    message:
      client === null
        ? undefined
        : t("notifications:relationship.acceptedBody", { name: client }),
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
