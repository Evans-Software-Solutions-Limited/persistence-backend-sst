import { useEffect, useRef, useState } from "react";
import {
  claimEmailChoice,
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
 *
 * `accountId` is whoever is signed in, once known. `step` "account" means the
 * form for someone who is not. Either way, another account's tick is undone
 * through `setTicked`.
 */
export function useKeepEmailChoice(
  surface: EmailSurface,
  step: EmailStep | null,
  accountId: string | undefined,
  ticked: boolean,
  setTicked: (ticked: boolean) => void,
): boolean {
  const [storedOwner] = useState(() => readEmailChoice(surface)?.account);
  /** Whose tick the box is holding. */
  const owner = useRef(storedOwner);
  const show =
    step === "account" || (step === "pay" && showOnPayStep(surface, accountId));
  useEffect(() => {
    let value = ticked;
    if (
      owner.current &&
      owner.current !== accountId &&
      (accountId || step === "account")
    ) {
      owner.current = undefined;
      value = false;
      setTicked(false);
    }
    if (accountId) {
      owner.current = accountId;
      claimEmailChoice(surface, accountId);
    }
    if (show && step)
      saveEmailChoice(surface, {
        ticked: value,
        step,
        ...(accountId ? { account: accountId } : {}),
      });
  }, [surface, show, step, accountId, ticked, setTicked]);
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
  accountId: string | undefined,
): EmailChoiceControl & { reset: () => void } {
  const [ticked, setTicked] = useState(
    () => readEmailChoice(surface)?.ticked ?? false,
  );
  const show = useKeepEmailChoice(surface, step, accountId, ticked, setTicked);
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
