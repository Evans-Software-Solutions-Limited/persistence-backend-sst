import type { SharingArea } from "../../relationships/sharingAreas";
import { type Language, translator } from "../../notifications/text/serverText";

/**
 * Coach event kinds (PER-117, design C D4). Validated here rather than by a
 * database CHECK, so a later ticket adds a kind with no migration:
 * `message_received` is written by BE-E1b (PER-120) and `session_booked` by
 * BE-I2 (PER-123).
 */
export const COACH_EVENT_KINDS = [
  "form_completed",
  "check_in_completed",
  "workout_completed",
  "record_hit",
  "form_missed",
  "client_accepted",
  "invite_expired",
  "programme_ending",
  "training_behind",
  "message_received",
  "session_booked",
  // PER-201 (C6b): one setting each. `meal_plan_not_opened` has no writer
  // yet (a plan assignment records no "opened" moment); the coach's choice is
  // stored for when it does.
  "client_left",
  "progress_photos_added",
  "meal_plan_not_opened",
  "habit_streak_broken",
  "seat_limit_reached",
] as const;

export type CoachEventKind = (typeof COACH_EVENT_KINDS)[number];

export function isCoachEventKind(value: string): value is CoachEventKind {
  return (COACH_EVENT_KINDS as readonly string[]).includes(value);
}

/**
 * PER-212: the area an event reads. An event about an area the client
 * doesn't share with this coach is never written, and one written before the
 * area was switched off is hidden from the feed and Today.
 */
export const EVENT_AREAS: Partial<Record<CoachEventKind, SharingArea>> = {
  workout_completed: "workouts",
  record_hit: "workouts",
  training_behind: "workouts",
  progress_photos_added: "photos",
  habit_streak_broken: "habits",
};

/** Event kinds that read each area, for the feed's filter. */
export function kindsForArea(area: SharingArea): CoachEventKind[] {
  return (Object.keys(EVENT_AREAS) as CoachEventKind[]).filter(
    (k) => EVENT_AREAS[k] === area,
  );
}

export const CHANNELS = ["push", "email", "both", "off"] as const;
export type Channel = (typeof CHANNELS)[number];

/**
 * A kind's channel when the coach hasn't chosen one. A finished workout is
 * frequent, so it's in-app only until the coach turns its push on (or the
 * client is set to `everything`).
 */
export const DEFAULT_CHANNELS: Record<CoachEventKind, Channel> = {
  form_completed: "push",
  check_in_completed: "push",
  workout_completed: "off",
  record_hit: "push",
  form_missed: "push",
  client_accepted: "push",
  invite_expired: "push",
  programme_ending: "push",
  training_behind: "push",
  message_received: "push",
  session_booked: "push",
  client_left: "push",
  // New signals start quiet (in-app only) until the coach turns them on.
  progress_photos_added: "off",
  meal_plan_not_opened: "off",
  habit_streak_broken: "off",
  seat_limit_reached: "push",
};

/**
 * What Today offers for each actionable kind. A kind not listed here is
 * feed-only (a finished workout, a record): it never enters the queue.
 */
export const TODAY_ACTIONS: Partial<Record<CoachEventKind, string>> = {
  form_completed: "review_response",
  check_in_completed: "review_response",
  form_missed: "nudge_client",
  client_accepted: "welcome_client",
  invite_expired: "resend_invite",
  programme_ending: "plan_next_programme",
  training_behind: "check_in_with_client",
  message_received: "reply",
};

export const TODAY_KINDS = Object.keys(TODAY_ACTIONS) as CoachEventKind[];

/** Payload fields the push text reads. Everything is optional. */
interface PushPayload {
  formTitle?: unknown;
  workoutName?: unknown;
  records?: unknown;
  programName?: unknown;
  displayName?: unknown;
  label?: unknown;
  done?: unknown;
  target?: unknown;
  rating?: unknown;
  difficulty?: unknown;
  note?: unknown;
  planName?: unknown;
  streak?: unknown;
}
const PUSH_FIELDS = [
  "formTitle",
  "workoutName",
  "programName",
  "displayName",
  "label",
  "done",
  "target",
  "rating",
  "difficulty",
  "note",
  "planName",
  "streak",
] as const satisfies readonly (keyof PushPayload)[];

/** Only what `pushText` reads, to save with the notification (PER-246). */
export function pushPayload(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries([
    ...PUSH_FIELDS.filter((f) => payload[f] != null).map((f) => [
      f,
      payload[f],
    ]),
    ...(Array.isArray(payload.records)
      ? [["records", payload.records.length]]
      : []),
  ]);
}

const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null;
const num = (v: unknown): number | null => (typeof v === "number" ? v : null);

/**
 * One event's push title and body, in the coach's language. `client` is the
 * client's name, null when their profile has none. `preview` is a message's
 * preview (`messagePreview`), passed straight from the Stream webhook to the
 * push: the text is never stored, so a push sent later (held by quiet hours)
 * has none and keeps the generic line.
 */
export function pushText(
  kind: string,
  client: string | null,
  payload: PushPayload,
  preview?: string | null,
  language: Language = "en",
): { title: string; body: string } {
  const t = translator(language);
  const name = client ?? t("notifications:names.yourClient");
  switch (kind) {
    case "message_received":
      return preview
        ? { title: name, body: preview }
        : {
            title: t("notifications:coachEvent.message", { name }),
            body: t("notifications:coachEvent.messageBody"),
          };
    case "form_completed":
    case "check_in_completed": {
      const form = str(payload.formTitle);
      return {
        title: form
          ? t("notifications:coachEvent.formCompleted", { name, form })
          : t("notifications:coachEvent.formCompletedNoTitle", { name }),
        body: t("notifications:coachEvent.formCompletedBody"),
      };
    }
    case "workout_completed": {
      const rating = num(payload.rating);
      const difficulty = num(payload.difficulty);
      const note = str(payload.note);
      const workout = str(payload.workoutName);
      const bits = [
        rating !== null
          ? t("notifications:coachEvent.rated", { rating })
          : difficulty !== null
            ? t("notifications:coachEvent.difficulty", { difficulty })
            : null,
        note
          ? t("notifications:coachEvent.note", { note: note.slice(0, 120) })
          : null,
      ].filter(Boolean);
      return {
        title: workout
          ? t("notifications:coachEvent.workoutFinished", { name, workout })
          : t("notifications:coachEvent.workoutFinishedNoTitle", { name }),
        body: bits.join(" · "),
      };
    }
    case "record_hit": {
      const count = Array.isArray(payload.records)
        ? payload.records.length
        : (num(payload.records) ?? 1);
      return {
        title:
          count === 1
            ? t("notifications:coachEvent.record", { name })
            : t("notifications:coachEvent.records", { name, count }),
        body: "",
      };
    }
    case "form_missed": {
      const form = str(payload.formTitle);
      return {
        title: form
          ? t("notifications:coachEvent.formMissed", { name, form })
          : t("notifications:coachEvent.formMissedNoTitle", { name }),
        body: "",
      };
    }
    case "client_accepted":
      return {
        title: t("notifications:coachEvent.inviteAccepted", { name }),
        body: "",
      };
    case "invite_expired": {
      const invited = str(payload.displayName) ?? client;
      return {
        title: invited
          ? t("notifications:coachEvent.inviteExpired", { name: invited })
          : t("notifications:coachEvent.inviteExpiredNoName"),
        body: t("notifications:coachEvent.inviteExpiredBody"),
      };
    }
    case "programme_ending":
      return {
        title: client
          ? t("notifications:coachEvent.programmeEnding", { name })
          : t("notifications:coachEvent.programmeEndingNoName"),
        body: str(payload.programName) ?? "",
      };
    case "training_behind": {
      // Both numbers are the last 7 days': `label` is the same in English.
      const done = num(payload.done);
      const target = num(payload.target);
      return {
        title: t("notifications:coachEvent.behind", { name }),
        body:
          done !== null && target !== null
            ? t("notifications:coachEvent.behindBody", { done, target })
            : (str(payload.label) ?? ""),
      };
    }
    case "client_left":
      return { title: t("notifications:coachEvent.left", { name }), body: "" };
    case "progress_photos_added":
      return {
        title: t("notifications:coachEvent.photos", { name }),
        body: t("notifications:coachEvent.photosBody"),
      };
    case "meal_plan_not_opened": {
      const plan = str(payload.planName);
      return {
        title: plan
          ? t("notifications:coachEvent.planNotOpened", { name, plan })
          : t("notifications:coachEvent.planNotOpenedNoTitle", { name }),
        body: "",
      };
    }
    case "habit_streak_broken": {
      const count = num(payload.streak);
      return {
        title: client
          ? t("notifications:coachEvent.streakEnded", { name })
          : t("notifications:coachEvent.streakEndedNoName"),
        body: count
          ? t("notifications:coachEvent.streakEndedBody", { count })
          : "",
      };
    }
    case "seat_limit_reached":
      return {
        title: t("notifications:coachEvent.listFull"),
        body: t("notifications:coachEvent.listFullBody"),
      };
    default:
      return { title: t("notifications:coachEvent.other", { name }), body: "" };
  }
}

/**
 * Where a coach's push lands. 1.2.0 maps `persistencemobile://clients` to the
 * coach Clients tab; an unknown absolute path would land on the not-found
 * screen (PER-96), so every coach push uses this one.
 */
export const COACH_PUSH_DEEP_LINK = "persistencemobile://clients";
