import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

/**
 * useTrainSegment — which page of the Train hub is open.
 *
 * PER-242: the header tabs are Plan · Library · Together, and Library holds
 * Workouts · Exercises · Gyms. A segment is still one of the five pages, so
 * `"Training"` is the Plan tab and the three library pages are the Library
 * tab. The names stay as they were because the value is saved on the phone.
 *
 * Spec: specs/14-navigation/design.md § <TrainHubContainer> — Segmented
 *       composition
 *       specs/14-navigation/requirements.md STORY-005 (AC 5.2)
 *
 * A Zustand store (not a plain React hook) so the deep-link redirect map
 * can call `useTrainSegment.getState().setSegment(...)` /
 * `.setPendingCreate(true)` imperatively without subscribing, while React
 * components read via idiomatic selectors. Matches the V2 state-primitive
 * pattern (`useUserMode`, `useDrawer`).
 */

/**
 * ⚠ Widening this widens `isTrainSegment`, which validates the **device-global**
 * persisted key — a value written by a DIFFERENT account on this device still has
 * to pass it. `reset()` (called from `useAuth.signOut`) and the deep-link map in
 * `navigation/notificationRoute.ts` both know this union; the deep-link map only
 * ever writes "Training", so a new member is inert there.
 *
 * "Gyms" added 2026-08-02 (spec-21 AC-7.2) — saved-gym management moved here from
 * Profile · Account.
 */
export type TrainSegment =
  | "Training"
  | "Workouts"
  | "Exercises"
  | "Together"
  | "Gyms";

/** The pages inside the Library tab, in the order they show. */
export const LIBRARY_SEGMENTS = ["Workouts", "Exercises", "Gyms"] as const;
export type LibrarySegment = (typeof LIBRARY_SEGMENTS)[number];

export function isLibrarySegment(
  segment: TrainSegment,
): segment is LibrarySegment {
  return (LIBRARY_SEGMENTS as readonly string[]).includes(segment);
}

/** Remembers the library page, so the Library tab reopens on it. */
function withLibrary(segment: TrainSegment) {
  return isLibrarySegment(segment)
    ? { segment, librarySegment: segment }
    : { segment };
}

export interface TrainSegmentState {
  segment: TrainSegment;
  /** The library page last open: where the Library tab goes back to. */
  librarySegment: LibrarySegment;
  /** One-shot flag set by the /exercises/create deep-link redirect. */
  pendingCreate: boolean;
  /**
   * One-shot target segment set by a cross-tab navigation (e.g. Home
   * "View all"). The Train hub consumes it in a focus effect and applies it
   * via `setSegment`, re-asserting intent even when react-native-screens has
   * frozen the backgrounded hub on its last-rendered (possibly Exercises)
   * frame. NOT a route param — expo-router tab params are sticky and would
   * fight the user's later manual segment toggle. Mirrors `pendingCreate`.
   */
  pendingSegment: TrainSegment | null;
  hydrated: boolean;
  setSegment: (next: TrainSegment) => void;
  setPendingCreate: (next: boolean) => void;
  clearPendingCreate: () => void;
  setPendingSegment: (next: TrainSegment | null) => void;
  /** Read + clear the one-shot pending segment (returns null when unset). */
  consumePendingSegment: () => TrainSegment | null;
  /**
   * Return the slice to its signed-out defaults and clear the persisted key.
   * Called from `useAuth.signOut()` so the Train segment + the one-shot
   * `pendingCreate` flag can't bleed into the next account on this device
   * (the KEY is device-global, not user-scoped). Mirrors `useUserMode.reset`.
   */
  reset: () => void;
}

const KEY = "persistence.train.segment";

function isTrainSegment(value: string | null): value is TrainSegment {
  return (
    value === "Training" ||
    value === "Workouts" ||
    value === "Exercises" ||
    value === "Together" ||
    value === "Gyms"
  );
}

export const useTrainSegment = create<TrainSegmentState>((set, get) => ({
  // The Train tab LEADS with the Training overview (M16), so a fresh install
  // lands there; a returning user keeps their last-persisted segment.
  segment: "Training",
  librarySegment: "Workouts",
  pendingCreate: false,
  pendingSegment: null,
  hydrated: false,
  setSegment: (next) => {
    // Flip `hydrated: true` here so a late-resolving module-load hydration
    // can't clobber this write. Cold-launch deep links can fire setSegment
    // before AsyncStorage.getItem resolves; without this guard the late
    // .then() callback would overwrite the deep-link write with the prior
    // session's value.
    set({ ...withLibrary(next), hydrated: true });
    AsyncStorage.setItem(KEY, next).catch(() => undefined);
  },
  setPendingCreate: (next) => set({ pendingCreate: next }),
  clearPendingCreate: () => set({ pendingCreate: false }),
  setPendingSegment: (next) => set({ pendingSegment: next }),
  consumePendingSegment: () => {
    const { pendingSegment } = get();
    if (pendingSegment !== null) set({ pendingSegment: null });
    return pendingSegment;
  },
  reset: () => {
    // Back to signed-out defaults + drop the persisted key. `hydrated: true`
    // so the next account's module-load hydration (if it re-runs) doesn't
    // resurrect the prior segment. Disk clear is best-effort (fire-and-forget).
    set({
      segment: "Training",
      librarySegment: "Workouts",
      pendingCreate: false,
      pendingSegment: null,
      hydrated: true,
    });
    AsyncStorage.removeItem(KEY).catch(() => undefined);
  },
}));

// Hydrate the persisted segment value on first import — but only if no
// setter has already written. Cold-launch deep-link redirects can fire
// setSegment before this resolves; without the guard the late disk-read
// would clobber the deep-link's segment write.
void AsyncStorage.getItem(KEY)
  .then((v) => {
    if (useTrainSegment.getState().hydrated) return; // setSegment already won the race
    if (isTrainSegment(v)) {
      useTrainSegment.setState({ ...withLibrary(v), hydrated: true });
    } else {
      useTrainSegment.setState({ hydrated: true });
    }
  })
  .catch(() => useTrainSegment.setState({ hydrated: true }));
