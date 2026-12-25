import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
} from "react";
import type { WorkoutName } from "./workouts";

/** Drawn by the second file, fetched when a phone comes near the screen. */
export type ExtraScreen =
  | "home"
  | "fuel"
  | "totals"
  | "mealprint"
  | "history"
  | "record"
  | "loadout"
  | "coach"
  | "join"
  | "invite"
  | "start";
/** In the page's own file, so the first phone never appears empty. */
export const WORKOUT_OF = {
  workout: "solo",
  alex: "alex",
  jo: "jo",
  sam: "sam",
  jade: "jade",
  alexTwo: "alexTwo",
  joTwo: "joTwo",
  onePhone: "onePhone",
} as const satisfies Record<string, WorkoutName>;
export type ScreenName = ExtraScreen | keyof typeof WORKOUT_OF;

export type Extras = Record<ExtraScreen, ComponentType> & {
  CoachWebsite: ComponentType;
};
let extras: Extras | null = null;
const listeners = new Set<() => void>();
const setExtras = (next: Extras | null) => {
  extras = next;
  listeners.forEach((listener) => listener());
};

/** How the other screens are fetched; swapped in tests. */
export const screenLoader = {
  load: (): Promise<Extras> => import("./screens").then((m) => m.SCREENS),
};
/** Tests only. */
export const forgetScreens = () => setExtras(null);

/**
 * The other screens, fetched once something has `wanted` them. A failed fetch
 * leaves a blank phone, and the next one to want them tries again.
 */
export function useExtraScreens(wanted: boolean): Extras | null {
  const loaded = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => extras,
  );
  useEffect(() => {
    if (wanted && !extras) screenLoader.load().then(setExtras, () => {});
  }, [wanted]);
  return loaded;
}

/** True once the element is within a screen or so of being seen. */
export function useNear<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(!("IntersectionObserver" in window));
  useEffect(() => {
    const element = ref.current;
    if (near || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "800px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);
  return [ref, near] as const;
}

export const isExtra = (name: ScreenName): name is ExtraScreen =>
  !(name in WORKOUT_OF);
