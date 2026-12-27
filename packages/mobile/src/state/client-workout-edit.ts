import { create } from "zustand";
import type {
  ClientWorkoutChange,
  WorkoutChangeScope,
} from "@/domain/models/clientWorkout";

export type { ClientWorkoutChange, WorkoutChangeScope };

/**
 * PER-262 (canvas C14b, C14h, C14i, C14j): the one way another screen opens a
 * client's workout with what the client said in view, and hears what changed
 * after the save.
 *
 * What the client wrote is kept here, in memory, and never in the route: route
 * params reach error reports and analytics, and a message or a check-in answer
 * can be about someone's health. A cold start loses it, and the workout then
 * opens without it.
 *
 * Open with `useOpenClientWorkout()`; read the outcome with `takeResult(key)`
 * when the opening screen is back in focus. No result means nothing was saved.
 */

/** What the client said, shown above the exercises while the coach edits. */
export type ClientWorkoutAsk =
  | {
      kind: "message";
      /** The client's words, already in the language the coach reads. */
      text: string;
      /** The exercise it's about; null or absent for the whole workout. */
      exerciseId?: string | null;
      exerciseName?: string | null;
    }
  | {
      kind: "checkIn";
      /** The answers in the form's order. */
      answers: { id: string; prompt: string; answer: string }[];
    };

/** The screen the coach came from; Back and a save both return to it. */
export type ClientWorkoutOrigin = "training" | "messages" | "checkIns";

export type ClientWorkoutContext = {
  clientId: string;
  ask: ClientWorkoutAsk | null;
  origin: ClientWorkoutOrigin;
};

export type ClientWorkoutResult = {
  clientId: string;
  /**
   * The save's id. The chat reply carries it as `workout_change_id`, so the
   * client gets one alert and not two.
   */
  changeId: string;
  /** The workout the client has now (their own version has its own id). */
  workoutId: string;
  workoutName: string;
  scope: WorkoutChangeScope;
  /** What the server says changed, in workout order. */
  changes: ClientWorkoutChange[];
};

type State = {
  contexts: Record<string, ClientWorkoutContext>;
  results: Record<string, ClientWorkoutResult>;
  /** Keeps the context and returns the key the route carries. */
  begin: (context: ClientWorkoutContext) => string;
  /** The editor's side: what a save changed. */
  finish: (key: string, result: ClientWorkoutResult) => void;
  /** The opener's side: ends the visit, giving its result if it had one. */
  takeResult: (key: string) => ClientWorkoutResult | null;
  reset: () => void;
};

let sequence = 0;

const without = <T>(all: Record<string, T>, key: string) =>
  Object.fromEntries(Object.entries(all).filter(([k]) => k !== key));

export const useClientWorkoutEdit = create<State>((set, get) => ({
  contexts: {},
  results: {},
  begin: (context) => {
    const key = `edit-${++sequence}`;
    set((s) => ({ contexts: { ...s.contexts, [key]: context } }));
    return key;
  },
  finish: (key, result) =>
    set((s) => ({ results: { ...s.results, [key]: result } })),
  takeResult: (key) => {
    const result = get().results[key] ?? null;
    set((s) => ({
      contexts: without(s.contexts, key),
      results: without(s.results, key),
    }));
    return result;
  },
  reset: () => set({ contexts: {}, results: {} }),
}));
