import { t } from "@persistence/i18n";
import type { RefObject } from "react";
import { Alert, type AlertButton } from "react-native";

/**
 * The app's pop-ups, in the order they were asked for (PER-266, Part B).
 *
 * `showPopUp` takes what `Alert.alert` takes, so a call moves over by changing
 * its name. One pop-up shows at a time and the rest wait, as the system alert
 * did for us. `<PopUpHost>` draws the one at the front.
 */

/** How a button looks. Left out, it follows `style`. */
export type PopUpLook =
  /** The only thing you can do. */
  | "filled"
  /** A real choice. */
  | "choice"
  /** Loses or deletes something. */
  | "danger"
  /** Cancel. */
  | "cancel";

export type PopUpButton = {
  text: string;
  /**
   * Runs in the same press that closes the pop-up (it is still on screen for
   * that moment, as the system alert was). With `busyText`, the pop-up stays
   * open and locked until the promise this returns settles, and stays open if
   * it fails.
   */
  onPress?: () => void | Promise<void>;
  /**
   * As `Alert.alert`. `cancel` is the safe answer: it is drawn last, and
   * tapping outside or Android back presses it.
   */
  style?: "default" | "cancel" | "destructive";
  /** For a safe answer that is a real choice ("Keep going"), and "filled". */
  look?: PopUpLook;
  /** The button's words while its `onPress` is still running. */
  busyText?: string;
  testID?: string;
};

export type PopUpFooter = {
  text: string;
  link: string;
  onPress: () => void;
};

export type PopUpOptions = {
  /**
   * `false`: tapping outside and Android back do nothing, whatever the
   * buttons are. Left out, they press the safe answer when there is one.
   */
  dismissible?: boolean;
  /** Also runs when the safe answer was reached by tapping outside or back. */
  onDismiss?: () => void;
  /**
   * `close`: Android back takes the pop-up away without pressing anything,
   * whatever tapping outside does. For a question with no safe answer that
   * must still let people leave.
   */
  androidBack?: "close";
  /**
   * Where a screen reader goes when the pop-up closes: the control that
   * opened it. Android puts focus back by itself; iPhone needs to be told.
   */
  returnFocusTo?: RefObject<unknown>;
  /** A line with a link under the buttons. Pressing the link closes the pop-up. */
  footer?: PopUpFooter;
  /** Runs when it is drawn, which is later than asked if others are queued. */
  onShown?: () => void;
  /** `page`: the plain page colour, for a pop-up with no screen behind it. */
  backdrop?: "dim" | "page";
  testID?: string;
};

export type PopUpEntry = {
  id: number;
  title: string;
  body?: string;
  buttons: PopUpButton[];
  options: PopUpOptions;
};

export type PopUpHandle = {
  /** Takes the pop-up away, shown or waiting, without pressing anything. */
  dismiss: () => void;
};

let queue: readonly PopUpEntry[] = [];
let nextId = 1;
let hosts = 0;
const listeners = new Set<() => void>();

function publish(next: readonly PopUpEntry[]): void {
  queue = next;
  for (const listener of listeners) listener();
}

export function subscribeToPopUps(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The pop-up to draw now, if any. */
export function currentPopUp(): PopUpEntry | null {
  return queue[0] ?? null;
}

export function closePopUp(id: number): void {
  if (queue.some((entry) => entry.id === id)) {
    publish(queue.filter((entry) => entry.id !== id));
  }
}

/** For `<PopUpHost>`: say it is on screen. Returns the call that says it left. */
export function registerPopUpHost(): () => void {
  hosts += 1;
  let left = false;
  return () => {
    if (left) return;
    left = true;
    hosts -= 1;
  };
}

/**
 * The button tapping outside, or Android back, stands for: Cancel or the safe
 * answer, else a lone plain button (the OK of a message). With neither, there
 * is none, and tapping outside does nothing. It never discards, deletes or
 * agrees: a button drawn as danger is never safe, and neither is a lone
 * filled one, which is the only thing you can do and has to be meant.
 */
export function safeAnswer(
  buttons: readonly PopUpButton[],
  options: PopUpOptions = {},
): PopUpButton | null {
  if (options.dismissible === false) return null;
  const cancel = buttons.find((button) => button.style === "cancel");
  if (cancel) return popUpLook(cancel) === "danger" ? null : cancel;
  const only = buttons.length === 1 ? buttons[0] : undefined;
  return only && popUpLook(only) === "choice" ? only : null;
}

/** The action comes first; Cancel or the safe answer comes last. */
export function inPopUpOrder(buttons: readonly PopUpButton[]): PopUpButton[] {
  return [
    ...buttons.filter((button) => button.style !== "cancel"),
    ...buttons.filter((button) => button.style === "cancel"),
  ];
}

/**
 * A lone OK is an outline, as frame P4 draws it. "Filled" is for the pop-up
 * that can't be closed (the forced update), and is asked for by name.
 */
export function popUpLook(button: PopUpButton): PopUpLook {
  if (button.look) return button.look;
  if (button.style === "destructive") return "danger";
  if (button.style === "cancel") return "cancel";
  return "choice";
}

export function showPopUp(
  title: string,
  body?: string,
  buttons?: PopUpButton[],
  options: PopUpOptions = {},
): PopUpHandle {
  const shown: PopUpButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: t("account:ok") }];

  // Nothing on screen can draw it (a host has not mounted yet, or a test
  // renders one screen on its own): the system alert, so it is never lost.
  if (hosts === 0) {
    const safe = safeAnswer(shown, options);
    options.onShown?.();
    Alert.alert(
      title,
      body,
      shown.map(
        (button): AlertButton => ({
          text: button.text,
          style: button.style,
          onPress: button.onPress ? () => void button.onPress?.() : undefined,
        }),
      ),
      {
        cancelable: safe !== null,
        // Android's alert tells only `onDismiss` about a tap outside. The
        // safe answer runs too, as it does in the app's own pop-up.
        onDismiss: () => {
          options.onDismiss?.();
          void safe?.onPress?.();
        },
      },
    );
    return { dismiss: () => undefined };
  }

  const id = nextId++;
  publish([...queue, { id, title, body, buttons: shown, options }]);
  return { dismiss: () => closePopUp(id) };
}

/** Tests only: an empty queue and no hosts. */
export function resetPopUpsForTests(): void {
  hosts = 0;
  queue = [];
  listeners.clear();
}
