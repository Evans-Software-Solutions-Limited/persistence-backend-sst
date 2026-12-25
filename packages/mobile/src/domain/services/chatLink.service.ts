/**
 * Workout links in coach–client messages (PER-262, C15). No I/O.
 *
 * On the wire every workout link keeps the shape app 1.3.0 reads
 * (`link_kind: "workout"`, `item_id`, `title`), so an older app shows the
 * message and a plain workout link. What's new sits beside it in fields that
 * app ignores: the programme, the exercise, a finished workout's session, and
 * what the coach changed. The website has the same rules
 * (packages/web/src/coach/chat/chatLink.ts).
 */
import type {
  ChatChangedExercise,
  ChatExercise,
  ChatLink,
  ChatMessage,
  ChatWorkoutChange,
} from "@/domain/models/chat";
import { t } from "@persistence/i18n";
import { displayLocale } from "@/shared/utils/locale";

/** The most changes one reply lists; the workout itself has the rest. */
export const MAX_LINK_CHANGES = 20;

const PLAIN_KINDS = ["meal_plan", "workout", "form"] as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null =>
  typeof v === "string" && v.length > 0 ? v : null;
const count = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : 0;

/** The attachment's own fields, without `type`. */
export function linkFields(link: ChatLink): Record<string, unknown> {
  const { finished, exercise, changes } = link;
  return {
    link_kind: link.kind === "finished_workout" ? "workout" : link.kind,
    item_id: finished ? (finished.workoutId ?? link.id) : link.id,
    title: link.title,
    ...(link.programme ? { programme: link.programme } : {}),
    ...(exercise
      ? { exercise_id: exercise.id, exercise_name: exercise.name }
      : {}),
    ...(finished
      ? {
          session_id: link.id,
          from_workout: finished.workoutId !== null,
          completed_at: finished.completedAt,
          minutes: finished.minutes,
          sets: finished.sets,
        }
      : {}),
    // Kept when empty: it is still a changed workout, and still private.
    ...(changes
      ? { changes: changes.slice(0, MAX_LINK_CHANGES).map(changeFields) }
      : {}),
    ...(changes && link.replaces ? { replaces_id: link.replaces } : {}),
    // Read by the push template: the notification then says nothing of the
    // workout, the exercise or the comment.
    ...(isPrivateLink(link) ? { general_push: true } : {}),
  };
}

const changeFields = (c: ChatWorkoutChange): Record<string, string> => {
  if (c.kind === "reordered") return { kind: c.kind };
  if (c.kind === "swapped")
    return {
      kind: c.kind,
      ...(c.from.id ? { from_id: c.from.id } : {}),
      from_name: c.from.name,
      ...(c.to.id ? { to_id: c.to.id } : {}),
      to_name: c.to.name,
    };
  return {
    kind: c.kind,
    ...(c.exercise.id ? { id: c.exercise.id } : {}),
    name: c.exercise.name,
  };
};

/**
 * True for the links PER-262 added. A coach's plain "Send a workout" isn't
 * one: its notification stays as it was.
 */
export function isPrivateLink(link: ChatLink): boolean {
  return (
    link.kind === "finished_workout" ||
    link.programme !== undefined ||
    link.exercise !== undefined ||
    link.changes !== undefined
  );
}

function exerciseFrom(id: unknown, name: unknown): ChatExercise | null {
  const i = str(id);
  const n = str(name);
  return i && n ? { id: i, name: n } : null;
}

function changedFrom(id: unknown, name: unknown): ChatChangedExercise | null {
  const n = str(name);
  return n ? { id: str(id), name: n } : null;
}

function changeFrom(raw: unknown): ChatWorkoutChange | null {
  if (!isRecord(raw)) return null;
  if (raw.kind === "reordered") return { kind: "reordered" };
  if (raw.kind === "swapped") {
    const from = changedFrom(raw.from_id, raw.from_name);
    const to = changedFrom(raw.to_id, raw.to_name);
    return from && to ? { kind: "swapped", from, to } : null;
  }
  if (raw.kind === "added" || raw.kind === "removed" || raw.kind === "edited") {
    const exercise = changedFrom(raw.id, raw.name);
    return exercise && { kind: raw.kind, exercise };
  }
  return null;
}

/**
 * A link attachment as ours, or null when it isn't one. Anything new that
 * doesn't read right is left out and the plain link stays.
 */
export function linkFromAttachment(
  raw: Record<string, unknown>,
): ChatLink | null {
  const id = str(raw.item_id);
  const title = str(raw.title);
  const kind = PLAIN_KINDS.find((k) => k === raw.link_kind);
  if (!kind || !id || !title) return null;
  if (kind !== "workout") return { kind, id, title };
  const programme = str(raw.programme);
  const exercise = exerciseFrom(raw.exercise_id, raw.exercise_name);
  const about = {
    title,
    ...(programme ? { programme } : {}),
    ...(exercise ? { exercise } : {}),
  };
  const sessionId = str(raw.session_id);
  const completedAt = str(raw.completed_at);
  if (sessionId && completedAt && !Number.isNaN(Date.parse(completedAt))) {
    return {
      kind: "finished_workout",
      id: sessionId,
      ...about,
      finished: {
        workoutId: raw.from_workout === true ? id : null,
        completedAt,
        minutes: count(raw.minutes),
        sets: count(raw.sets),
      },
    };
  }
  const changes = Array.isArray(raw.changes)
    ? raw.changes
        .slice(0, MAX_LINK_CHANGES)
        .map(changeFrom)
        .filter((c): c is ChatWorkoutChange => c !== null)
    : null;
  const replaces = changes && str(raw.replaces_id);
  return {
    kind,
    id,
    ...about,
    ...(changes ? { changes } : {}),
    ...(replaces ? { replaces } : {}),
  };
}

// ─── What a card says ───────────────────────────────────────────────────────

/** An exercise's name in the reader's language, from its id; null: unknown. */
export type ExerciseNameOf = (id: string) => string | null | undefined;

const named = (e: ChatChangedExercise, nameOf: ExerciseNameOf) =>
  (e.id && nameOf(e.id)) || e.name;

/** "Cable curl is now Incline DB curl". */
function changeLine(c: ChatWorkoutChange, nameOf: ExerciseNameOf): string {
  if (c.kind === "swapped") {
    return t("together:chat.workout.change.swapped", {
      from: named(c.from, nameOf),
      to: named(c.to, nameOf),
    });
  }
  if (c.kind === "reordered")
    return t("together:chat.workout.change.reordered");
  return t(`together:chat.workout.change.${c.kind}`, {
    name: named(c.exercise, nameOf),
  });
}

/** "Thu 23 Oct", with no comma, in the reader's language. */
export function shortDay(iso: string): string {
  const d = new Date(iso);
  const locale = displayLocale("en-GB");
  const weekday = d.toLocaleDateString(locale, { weekday: "short" });
  const day = d.toLocaleDateString(locale, { day: "numeric", month: "short" });
  return `${weekday} ${day}`;
}

/** "Thu 23 Oct · 52 min", as C15b lists it; `sets` adds "21 sets" (C15i). */
export function finishedLine(
  f: { completedAt: string; minutes: number; sets: number },
  withSets: boolean,
): string {
  return [
    shortDay(f.completedAt),
    ...(f.minutes > 0
      ? [t("together:chat.workout.minutes", { count: f.minutes })]
      : []),
    ...(withSets && f.sets > 0
      ? [t("together:chat.workout.sets", { count: f.sets })]
      : []),
  ].join(" · ");
}

/**
 * The line under a workout's name. The coach also sees the programme
 * ("Lean bulk · about Cable curl"); null when there is nothing to add.
 */
export function workoutLine(
  link: ChatLink,
  role: "coach" | "athlete",
  nameOf: ExerciseNameOf,
): string | null {
  if (link.changes?.length) {
    return link.changes.map((c) => changeLine(c, nameOf)).join(" · ");
  }
  const exercise = link.exercise ? named(link.exercise, nameOf) : null;
  const place = link.finished
    ? finishedLine(link.finished, exercise === null)
    : role === "coach"
      ? link.programme
      : undefined;
  if (exercise && place)
    return t("together:chat.workout.placeAbout", { place, exercise });
  if (exercise) return t("together:chat.workout.about", { exercise });
  return place ?? null;
}

/**
 * The reply started for the coach after a save (C14j). They can change it,
 * and nothing sends until they press send.
 */
export function startedReply(
  workout: string,
  changes: readonly ChatWorkoutChange[],
): string {
  const only = changes.length === 1 ? changes[0]! : null;
  return only?.kind === "swapped"
    ? t("together:chat.workout.reply.swapped", {
        from: only.from.name,
        to: only.to.name,
        workout,
      })
    : t("together:chat.workout.reply.changed", { workout });
}

/** `text` without the reply started for `link`, unless it was reworded. */
export function withoutStartedReply(
  text: string,
  link: ChatLink | null,
): string {
  return link?.changes
    ? text.replace(startedReply(link.title, link.changes), "").trim()
    : text;
}

/**
 * What the client asked about, when that is their message: the coach gets
 * "Change this workout" and replies that fit it.
 */
export function workoutQuestion(message: ChatMessage): ChatLink | null {
  for (const a of message.attachments) {
    if (a.type === "link" && a.link.kind === "workout" && !a.link.changes)
      return a.link;
  }
  return null;
}
