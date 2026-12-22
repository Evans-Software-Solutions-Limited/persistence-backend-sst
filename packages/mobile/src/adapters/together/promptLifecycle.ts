import { AppState } from "react-native";

/**
 * Android pauses the app while a permission dialog is up, and React Native
 * reports that pause as `background`. Together stops its work in the
 * background, so its own Nearby prompt cancelled the search or host start
 * that had asked (PER-249).
 *
 * While that one request is open, `background` is held back from Together's
 * lobby and its two screens. It is delivered when the request settles if the
 * app has not come back by then. No radio starts until the request settles
 * (`withNearbyPermissionPrompt`), so a prompt nobody answers leaves nothing
 * running. A timeout could not promise that: Android stops JS timers while
 * the app is paused.
 *
 * iPhones never open a hold; every event passes straight through.
 */
interface Listener {
  callback: (state: string) => void;
  held: boolean;
}
const listeners = new Set<Listener>();
let current: symbol | undefined;

/** Opens a hold, replacing any earlier one. The release returns true if the app is still in the background. */
export function holdBackground(): () => boolean {
  const hold = Symbol("nearby-prompt");
  current = hold;
  return () => {
    if (current !== hold) return false;
    current = undefined;
    let background = false;
    for (const listener of [...listeners])
      if (listener.held) {
        listener.held = false;
        background = true;
        listener.callback("background");
      }
    return background;
  };
}

/** `AppState` for Together's lobby and its screens. */
export const togetherAppState = {
  get currentState() {
    return AppState.currentState;
  },
  addEventListener(type: "change", callback: (state: string) => void) {
    const listener: Listener = { callback, held: false };
    listeners.add(listener);
    const subscription = AppState.addEventListener(type, (state) => {
      if (state === "background" && current) {
        listener.held = true;
        return;
      }
      if (state === "active") listener.held = false;
      callback(state);
    });
    return {
      remove() {
        listeners.delete(listener);
        subscription.remove();
      },
    };
  },
};
