/**
 * Workout links in coach–client messages on the web (PER-262, C13j, C13k).
 * No I/O.
 *
 * On the wire every workout link keeps the shape app 1.3.0 reads
 * (`link_kind: "workout"`, `item_id`, `title`), so an older app shows the
 * message and a plain workout link. What's new sits beside it in fields that
 * app ignores. The phone app has the same rules
 * (packages/mobile/src/domain/services/chatLink.service.ts).
 */
import { t } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
import type {
  ChangedExercise,
  ExerciseChange,
  SavedWorkoutChange,
} from "../clients/workout/openClientWorkout";

/** What a coach can pick to send. */
export const LINK_KINDS = ["meal_plan", "workout", "form"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

/** The most changes one reply lists; the workout itself has the rest. */
export const MAX_LINK_CHANGES = 20;

export interface ChatExercise {
  id: string;
  name: string;
}
/** An exercise in a change. Without an id it shows as the coach wrote it. */
export interface ChatChangedExercise {
  id: string | null;
  name: string;
}
export type ChatWorkoutChange =
  | { kind: "swapped"; from: ChatChangedExercise; to: ChatChangedExercise }
  | { kind: "added" | "removed" | "edited"; exercise: ChatChangedExercise }
  | { kind: "reordered" };

export interface ChatLink {
  kind: LinkKind | "finished_workout";
  /** For a finished workout, its session. */
  id: string;
  title: string;
  /** The programme a client's workout is in. */
  programme?: string;
  /** What the client asks about; left out for the whole workout. */
  exercise?: ChatExercise;
  finished?: {
    /** The workout it was started from; null for a quick workout. */
    workoutId: string | null;
    completedAt: string;
    minutes: number;
    sets: number;
  };
  /** What the coach changed. */
  changes?: ChatWorkoutChange[];
  /**
   * The workout this changed one took the place of, when it has another id:
   * the client's earlier card about it then opens this one.
   */
  replaces?: string;
  /**
   * The server's id for that change, only on the way out: with it the
   * client's push for the change is dropped and this message is their one
   * alert (API contract, section 6).
   */
  changeId?: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null =>
  typeof v === "string" && v.length > 0 ? v : null;
const count = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : 0;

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

/** The attachment's own fields. A coach sends plain links and changed workouts. */
export function linkFields(link: ChatLink): Record<string, unknown> {
  return {
    link_kind: link.kind,
    item_id: link.id,
    title: link.title,
    // Kept when empty: it is still a changed workout, and still private.
    ...(link.changes
      ? {
          changes: link.changes.slice(0, MAX_LINK_CHANGES).map(changeFields),
          // Read by the push template: the notification then says nothing of
          // the workout, the exercise or the comment.
          general_push: true,
          ...(link.replaces ? { replaces_id: link.replaces } : {}),
        }
      : {}),
  };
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
  const kind = LINK_KINDS.find((k) => k === raw.link_kind);
  if (!kind || !id || !title) return null;
  if (kind !== "workout") return { kind, id, title };
  const programme = str(raw.programme);
  const exerciseId = str(raw.exercise_id);
  const exerciseName = str(raw.exercise_name);
  const about = {
    title,
    ...(programme ? { programme } : {}),
    ...(exerciseId && exerciseName
      ? { exercise: { id: exerciseId, name: exerciseName } }
      : {}),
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
  return { kind, id, ...about, ...(changes ? { changes } : {}) };
}

// ─── What a card says ───────────────────────────────────────────────────────

/** An exercise's name in the reader's language, from its id; null: unknown. */
export type ExerciseNameOf = (id: string) => string | null | undefined;

const named = (e: ChatChangedExercise, nameOf: ExerciseNameOf) =>
  (e.id && nameOf(e.id)) || e.name;

/** Every exercise a link names by id, to look up in the coach's language. */
export function exerciseIdsIn(link: ChatLink): string[] {
  const ids: (string | null)[] = [link.exercise?.id ?? null];
  for (const c of link.changes ?? []) {
    if (c.kind === "swapped") ids.push(c.from.id, c.to.id);
    else if (c.kind !== "reordered") ids.push(c.exercise.id);
  }
  return ids.filter((id): id is string => id !== null);
}

/** "Cable curl is now Incline DB curl". */
function changeLine(c: ChatWorkoutChange, nameOf: ExerciseNameOf): string {
  if (c.kind === "swapped") {
    return t("webCoachTools:chat.workout.change.swapped", {
      from: named(c.from, nameOf),
      to: named(c.to, nameOf),
    });
  }
  if (c.kind === "reordered")
    return t("webCoachTools:chat.workout.change.reordered");
  return t(`webCoachTools:chat.workout.change.${c.kind}`, {
    name: named(c.exercise, nameOf),
  });
}

/** "Thu 23 Oct · 52 min", with "21 sets" when there's room for it. */
function finishedLine(
  f: NonNullable<ChatLink["finished"]>,
  withSets: boolean,
): string {
  const d = new Date(f.completedAt);
  const locale = displayLocale() ?? "en-GB";
  const weekday = d.toLocaleDateString(locale, { weekday: "short" });
  const day = d.toLocaleDateString(locale, { day: "numeric", month: "short" });
  return [
    `${weekday} ${day}`,
    ...(f.minutes > 0
      ? [t("webCoachTools:chat.workout.minutes", { count: f.minutes })]
      : []),
    ...(withSets && f.sets > 0
      ? [t("webCoachTools:chat.workout.sets", { count: f.sets })]
      : []),
  ].join(" · ");
}

/** The line under a workout's name ("Lean bulk · about Cable curl"). */
export function workoutLine(
  link: ChatLink,
  nameOf: ExerciseNameOf,
): string | null {
  if (link.changes?.length) {
    return link.changes.map((c) => changeLine(c, nameOf)).join(" · ");
  }
  const exercise = link.exercise ? named(link.exercise, nameOf) : null;
  const place = link.finished
    ? finishedLine(link.finished, exercise === null)
    : link.programme;
  if (exercise && place)
    return t("webCoachTools:chat.workout.placeAbout", { place, exercise });
  if (exercise) return t("webCoachTools:chat.workout.about", { exercise });
  return place ?? null;
}

// ─── After a save ───────────────────────────────────────────────────────────

const changed = (e: ChangedExercise): ChatChangedExercise => ({
  id: e.exerciseId,
  name: e.name,
});

const changeOf = (c: ExerciseChange): ChatWorkoutChange => {
  if (c.kind === "reordered") return { kind: "reordered" };
  if (c.kind === "swapped")
    return { kind: "swapped", from: changed(c.from), to: changed(c.to) };
  return { kind: c.kind, exercise: changed(c) };
};

/**
 * The workout the client has now, with what changed in it. `opened` is the
 * workout on the card the coach opened.
 */
export const changedWorkoutLink = (
  saved: SavedWorkoutChange,
  opened: string | null = null,
): ChatLink => ({
  kind: "workout",
  id: saved.workoutId,
  title: saved.workoutName,
  changes: saved.changes.map(changeOf),
  ...(opened && opened !== saved.workoutId ? { replaces: opened } : {}),
  changeId: saved.changeId,
});

/**
 * The reply started for the coach after a save (C13k). They can change it,
 * and nothing sends until they press send.
 */
export function startedReply(link: ChatLink): string {
  const only = link.changes?.length === 1 ? link.changes[0]! : null;
  return only?.kind === "swapped"
    ? t("webCoachTools:chat.workout.reply.swapped", {
        from: only.from.name,
        to: only.to.name,
        workout: link.title,
      })
    : t("webCoachTools:chat.workout.reply.changed", {
        workout: link.title,
      });
}

/** `text` without the reply started for `link`, unless it was reworded. */
export function withoutStartedReply(
  text: string,
  link: ChatLink | null,
): string {
  return link?.changes ? text.replace(startedReply(link), "").trim() : text;
}
