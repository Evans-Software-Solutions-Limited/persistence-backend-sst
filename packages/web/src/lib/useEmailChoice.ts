import { useCallback, useEffect, useRef, useState } from "react";
import {
  claimEmailChoice,
  clearEmailChoice,
  readEmailChoice,
  saveEmailChoice,
  showOnPayStep,
  type EmailStep,
  type EmailSurface,
} from "./emailChoice";

/** What a box starts with: never an unstamped tick nobody signed in from. */
export function restoredTick(surface: EmailSurface): boolean {
  const stored = readEmailChoice(surface);
  return Boolean((stored?.account || stored?.submitted) && stored.ticked);
}

/** Keep the answer, with the mark its form's sign-in left. */
function keep(
  surface: EmailSurface,
  step: EmailStep,
  accountId: string | undefined,
  ticked: boolean,
) {
  const submitted = !accountId && readEmailChoice(surface)?.submitted;
  saveEmailChoice(surface, {
    ticked,
    step,
    ...(accountId ? { account: accountId } : {}),
    ...(submitted ? { submitted } : {}),
  });
}

/**
 * Whether the box shows on the step on screen (`null`: a step without it),
 * storing the answer from the moment it is first shown.
 *
 * `accountId` is whoever is signed in, once known. `step` "account" means the
 * form for someone who is not; showing it never replaces a stamped answer,
 * only `change` (the person using the box) does. A tick that isn't this
 * person's is undone through `setTicked`.
 */
export function useKeepEmailChoice(
  surface: EmailSurface,
  step: EmailStep | null,
  accountId: string | undefined,
  ticked: boolean,
  setTicked: (ticked: boolean) => void,
): { show: boolean; change: (ticked: boolean) => void } {
  const [storedOwner] = useState(() => readEmailChoice(surface)?.account);
  /** Whose tick the box is holding. */
  const owner = useRef(storedOwner);
  const show =
    step === "account" || (step === "pay" && showOnPayStep(surface, accountId));
  useEffect(() => {
    let value = ticked;
    const untick = () => {
      value = false;
      setTicked(false);
    };
    // The stored answer was cleared from outside (a session that ended, a
    // sign-out): the tick goes with it, so no box is ever shown ticked by
    // anything but the person ticking it.
    if (value && !readEmailChoice(surface)) untick();
    if (
      owner.current &&
      owner.current !== accountId &&
      (accountId || step === "account")
    ) {
      owner.current = undefined;
      untick();
    }
    if (accountId) {
      owner.current = accountId;
      if (claimEmailChoice(surface, accountId)) untick();
    }
    if (!show || !step) return;
    if (step === "account" && readEmailChoice(surface)?.account) return;
    keep(surface, step, accountId, value);
  }, [surface, show, step, accountId, ticked, setTicked]);
  const change = useCallback(
    (next: boolean) => {
      owner.current = accountId;
      setTicked(next);
      if (step) keep(surface, step, accountId, next);
    },
    [surface, step, accountId, setTicked],
  );
  return { show, change };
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
): EmailChoiceControl & { reset: () => void; dropUnclaimed: () => void } {
  const [ticked, setTicked] = useState(() => restoredTick(surface));
  const { show, change } = useKeepEmailChoice(
    surface,
    step,
    accountId,
    ticked,
    setTicked,
  );
  return {
    show,
    ticked,
    setTicked: change,
    /** Another person may be next: forget this one's answer. */
    reset: () => {
      clearEmailChoice(surface);
      setTicked(false);
    },
    /** The same, but an answer already stamped with its account stays. */
    dropUnclaimed: () => {
      if (readEmailChoice(surface)?.account) return;
      clearEmailChoice(surface);
      setTicked(false);
    },
  };
}
