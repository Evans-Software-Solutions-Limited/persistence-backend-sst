import type { NavigateFunction } from "react-router";

/**
 * PER-262: the one way into the client's workout editor (C13b), and the one
 * thing it hands back after a save. The Training tab, a check-in (C13i) and
 * the chat (C13j, C13k) all use it.
 *
 * What the client wrote travels in the router's state, never in the address:
 * an address ends up in browser history and server logs. State survives a
 * reload. Without it the editor still opens, just without the client's words.
 */

/** What the client said, kept in view while the coach edits. */
export interface ClientAsk {
  /** Where they said it: words the line and the way back. */
  from: "message" | "check-in";
  /** The client's own words. */
  text: string;
  /** When they said it (ISO). */
  at: string;
  /** The exercise it's about, if they picked one. */
  exercise?: { id: string; name: string } | null;
}

export interface OpenClientWorkout {
  clientId: string;
  /** The workout as the client has it now, or as they had it when they asked. */
  workoutId: string;
  ask?: ClientAsk;
  /** Where Cancel, Back and a save go: a path in the coach site. */
  returnTo?: string;
}

/** Who got a change, as picked in "Who gets this change?". */
export type ChangeScope = "client" | "next" | "everyone";

export type ExerciseChange =
  | { kind: "swapped"; from: string; to: string }
  | { kind: "added"; name: string }
  | { kind: "removed"; name: string }
  /** Sets, reps, rest or a note. */
  | { kind: "edited"; name: string }
  | { kind: "reordered" };

/** What a save changed, handed to `returnTo` as router state. */
export interface SavedWorkoutChange {
  clientId: string;
  /** The workout the client has now: their own version has a new id. */
  workoutId: string;
  workoutName: string;
  scope: ChangeScope;
  changes: ExerciseChange[];
}

const OPEN_KEY = "clientWorkout";
const SAVED_KEY = "savedWorkoutChange";

type OpenState = Pick<OpenClientWorkout, "ask" | "returnTo">;

export const clientWorkoutPath = (clientId: string, workoutId: string) =>
  `/coach/clients/${encodeURIComponent(clientId)}/training/workouts/${encodeURIComponent(workoutId)}`;

/** `to` and `state` for a `<Link>`. */
export function clientWorkoutLink(o: OpenClientWorkout): {
  to: string;
  state: Record<string, OpenState>;
} {
  return {
    to: clientWorkoutPath(o.clientId, o.workoutId),
    state: { [OPEN_KEY]: { ask: o.ask, returnTo: o.returnTo } },
  };
}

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
export function openedWith(state: unknown): OpenState {
  const s = part<OpenState>(state, OPEN_KEY);
  // Only a path in the coach site: never a full address.
  const returnTo = s?.returnTo?.startsWith("/coach/") ? s.returnTo : undefined;
  return { ask: s?.ask, returnTo };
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
