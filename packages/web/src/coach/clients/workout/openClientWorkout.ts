import type { NavigateFunction } from "react-router";

/**
 * PER-262: the one way into a client's workout editor (C13b), and the one
 * thing it hands back after a save. The Training tab, a check-in (C13i) and
 * the chat (C13j, C13k) all use it.
 *
 * What the client wrote travels in the router's state, never in the address:
 * an address ends up in browser history and server logs. State survives a
 * reload. Without it the editor still opens, just without the client's words.
 */

/** What the client said, kept in view while the coach edits. */
export type ClientAsk =
  | {
      from: "message";
      /** The client's own words. */
      text: string;
      /** When they said it (ISO). */
      at: string;
      /** The exercise it's about, if they picked one. */
      exercise?: { id: string; name: string } | null;
    }
  /** The editor reads the check-in itself, so its answers stay out of here. */
  | { from: "check-in"; responseId: string };

/** What the editor or a finished workout is opened with. */
export interface OpenContext {
  ask?: ClientAsk;
  /** Where Cancel, Back and a save go: a path in the coach site. */
  returnTo?: string;
  /** Shown while it loads, and if it has left the client's plan (S3, S6). */
  workoutName?: string;
}

export interface OpenClientWorkout extends OpenContext {
  clientId: string;
  /** Any id the workout has had: the server finds the one they do next. */
  workoutId: string;
}

export interface OpenFinishedWorkout extends OpenContext {
  clientId: string;
  sessionId: string;
}

/**
 * Who got a change, as picked in "Who gets this change?". `library` is the
 * client going back to the Library copy (C13g).
 */
export type ChangeScope = "client" | "next" | "everyone" | "library";

/** The id finds the name in the client's language; the name is the coach's. */
export interface ChangedExercise {
  exerciseId: string;
  name: string;
}

/** The same shape as the app's. */
export type ExerciseChange =
  | { kind: "swapped"; from: ChangedExercise; to: ChangedExercise }
  /** `edited` is sets, reps, rest or a note. */
  | ({ kind: "added" | "removed" | "edited" } & ChangedExercise)
  | { kind: "reordered" };

/** What a save changed, handed to `returnTo` as router state. */
export interface SavedWorkoutChange {
  /**
   * The server's id for this change. Opened from a message, the client's
   * push is held for the reply: send this as `workout_change_id` with it.
   */
  changeId: string;
  clientId: string;
  /** The workout the client has now: their own version has a new id. */
  workoutId: string;
  workoutName: string;
  scope: ChangeScope;
  changes: ExerciseChange[];
  /** How many clients it changed for. */
  clientsChanged: number;
}

const OPEN_KEY = "clientWorkout";
const SAVED_KEY = "savedWorkoutChange";

const clientPath = (clientId: string) =>
  `/coach/clients/${encodeURIComponent(clientId)}`;

export const trainingPath = (clientId: string) =>
  `${clientPath(clientId)}/training`;

/** One check-in's review page (C13i). */
export const checkInPath = (clientId: string, responseId: string) =>
  `${clientPath(clientId)}/check-ins/${encodeURIComponent(responseId)}`;

export const clientWorkoutPath = (clientId: string, workoutId: string) =>
  `${trainingPath(clientId)}/workouts/${encodeURIComponent(workoutId)}`;

export const finishedWorkoutPath = (clientId: string, sessionId: string) =>
  `${trainingPath(clientId)}/sessions/${encodeURIComponent(sessionId)}`;

export interface WorkoutLink {
  to: string;
  state: Record<string, OpenContext>;
}

const contextState = ({ ask, returnTo, workoutName }: OpenContext) => ({
  [OPEN_KEY]: { ask, returnTo, workoutName },
});

/** `to` and `state` for a `<Link>` to the editor. */
export const clientWorkoutLink = (o: OpenClientWorkout): WorkoutLink => ({
  to: clientWorkoutPath(o.clientId, o.workoutId),
  state: contextState(o),
});

/**
 * `to` and `state` for a `<Link>` to a finished workout (C13h). "Change this
 * workout" there carries the same context on to the editor.
 */
export const finishedWorkoutLink = (o: OpenFinishedWorkout): WorkoutLink => ({
  to: finishedWorkoutPath(o.clientId, o.sessionId),
  state: contextState(o),
});

/** Open the editor from a click handler. */
export function openClientWorkout(
  navigate: NavigateFunction,
  o: OpenClientWorkout,
): void {
  const { to, state } = clientWorkoutLink(o);
  void navigate(to, { state });
}

function part<T>(state: unknown, key: string): T | null {
  if (typeof state !== "object" || state === null) return null;
  return ((state as Record<string, unknown>)[key] as T | undefined) ?? null;
}

/** The editor's side: what it was opened with. */
export function openedWith(state: unknown): OpenContext {
  const s = part<OpenContext>(state, OPEN_KEY);
  return {
    ask: s?.ask,
    workoutName: s?.workoutName,
    // Only a path in the coach site: never a full address.
    returnTo: s?.returnTo?.startsWith("/coach/") ? s.returnTo : undefined,
  };
}

/** The editor's side: the state it goes back with. */
export const savedChangeState = (change: SavedWorkoutChange) => ({
  [SAVED_KEY]: change,
});

/**
 * The opener's side: `readSavedChange(useLocation().state)`. Null when the
 * coach cancelled. It stays through a reload, so clear it once used:
 * `navigate(pathname, { replace: true, state: null })`.
 */
export const readSavedChange = (state: unknown): SavedWorkoutChange | null =>
  part<SavedWorkoutChange>(state, SAVED_KEY);
