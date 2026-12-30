import { useEffect, useState } from "react";
import {
  clearEmailChoice,
  readEmailChoice,
  saveEmailChoice,
  showOnPayStep,
  type EmailStep,
  type EmailSurface,
} from "./emailChoice";

/**
 * Whether the box shows on the step on screen (`null`: a step without it),
 * storing the answer from the moment it is first shown.
 */
export function useKeepEmailChoice(
  surface: EmailSurface,
  step: EmailStep | null,
  ticked: boolean,
): boolean {
  const show = step === "account" || (step === "pay" && showOnPayStep(surface));
  useEffect(() => {
    if (show && step) saveEmailChoice(surface, { ticked, step });
  }, [surface, show, step, ticked]);
  return show;
}

export interface EmailChoiceControl {
  show: boolean;
  ticked: boolean;
  setTicked: (ticked: boolean) => void;
}

/** The box for a flow that keeps plain state. */
export function useEmailChoice(
  surface: EmailSurface,
  step: EmailStep | null,
): EmailChoiceControl & { reset: () => void } {
  const [ticked, setTicked] = useState(
    () => readEmailChoice(surface)?.ticked ?? false,
  );
  const show = useKeepEmailChoice(surface, step, ticked);
  return {
    show,
    ticked,
    setTicked,
    /** Another person may be next: forget this one's answer. */
    reset: () => {
      clearEmailChoice(surface);
      setTicked(false);
    },
  };
}
