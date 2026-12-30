import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

import { Sentry } from "@/lib/sentry";

import { PopUp } from "./PopUp";
import {
  closePopUp,
  currentPopUp,
  registerPopUpHost,
  safeAnswer,
  subscribeToPopUps,
  type PopUpButton,
  type PopUpEntry,
} from "./popUpQueue";

/**
 * <PopUpHost> — draws the pop-up at the front of the `showPopUp()` queue, one
 * at a time (PER-266 Part B).
 *
 * Mounted once at the root, above the update gate and the app's providers, so
 * the same host serves both. While none is mounted, `showPopUp()` falls back
 * to the system alert.
 */
export function PopUpHost({
  layerKey,
}: {
  /** The route on screen: a change puts a showing pop-up back on top. */
  layerKey?: string;
}) {
  useEffect(() => registerPopUpHost(), []);
  const entry = useSyncExternalStore(subscribeToPopUps, currentPopUp);
  // Keyed, so nothing of one pop-up (its busy button, its fade) is left over
  // for the next in the queue.
  return entry ? (
    <QueuedPopUp key={entry.id} entry={entry} layerKey={layerKey} />
  ) : null;
}

function QueuedPopUp({
  entry,
  layerKey,
}: {
  entry: PopUpEntry;
  layerKey?: string;
}) {
  const [busy, setBusy] = useState<PopUpButton | null>(null);
  // A second tap, or a tap outside, landing before the first has closed it.
  const answered = useRef(false);
  const mounted = useRef(true);
  const returnFocusTo = entry.options.returnFocusTo;
  const onShown = entry.options.onShown;
  useEffect(() => {
    onShown?.();
    // Once: this component is one pop-up, keyed by its id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Back to the control that opened it, once the pop-up has left.
      setTimeout(() => {
        const target = returnFocusTo?.current;
        if (target) {
          AccessibilityInfo.sendAccessibilityEvent(
            target as Parameters<
              typeof AccessibilityInfo.sendAccessibilityEvent
            >[0],
            "focus",
          );
        }
      }, 100);
    };
  }, [returnFocusTo]);

  const press = (button: PopUpButton, fromOutside = false) => {
    if (answered.current) return;
    answered.current = true;

    if (!button.busyText || !button.onPress) {
      closePopUp(entry.id);
      if (fromOutside) entry.options.onDismiss?.();
      void button.onPress?.();
      return;
    }

    // Working: locked and open until the work is done. If it fails, it stays
    // open for another try. A caller that wants to say why catches its own
    // failure; one that reaches here is reported, never lost.
    setBusy(button);
    let work: void | Promise<void>;
    try {
      work = button.onPress();
    } catch (cause) {
      work = Promise.reject(cause);
    }
    Promise.resolve(work).then(
      () => closePopUp(entry.id),
      (cause: unknown) => {
        Sentry.captureException(cause);
        answered.current = false;
        if (mounted.current) setBusy(null);
      },
    );
  };

  /** Android back, where the caller asked for it to only close. */
  const close = () => {
    if (answered.current) return;
    answered.current = true;
    closePopUp(entry.id);
    entry.options.onDismiss?.();
  };

  const safe = safeAnswer(entry.buttons, entry.options);
  const footer = entry.options.footer;

  /** The link: the pop-up closes with no answer, then the link is followed. */
  const follow = () => {
    if (answered.current) return;
    answered.current = true;
    closePopUp(entry.id);
    footer?.onPress();
  };

  return (
    <PopUp
      title={entry.title}
      body={entry.body}
      buttons={entry.buttons}
      onPress={(button) => press(button)}
      onOutside={safe ? () => press(safe, true) : undefined}
      onBack={entry.options.androidBack === "close" ? close : undefined}
      layerKey={layerKey}
      busy={busy}
      backdrop={entry.options.backdrop}
      footer={footer && { ...footer, onPress: follow }}
      testID={entry.options.testID}
    />
  );
}
