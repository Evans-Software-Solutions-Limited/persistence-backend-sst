import { setImmediate, setTimeout } from "node:timers";

import { act } from "@testing-library/react-native";

/**
 * Let work already under way finish inside `act`: the loads a screen starts
 * when it mounts, or what a press sets off. Use it when a test has nothing to
 * wait for but the component still has state to set; prefer `waitFor` when
 * something visible changes. Works under fake timers, and doesn't move them.
 *
 * One load often starts the next (the session, then the subscription), and
 * `act` holds the second back until it exits, so this goes round a few times.
 * React Query reports a result on a zero-delay timer: the immediate lets
 * resolved fetches queue that timer, and ours then fires after it.
 */
export async function settle() {
  for (let round = 0; round < 3; round++) {
    await act(async () => {
      await new Promise<void>((resolve) =>
        setImmediate(() => setTimeout(resolve, 0)),
      );
    });
  }
}

/**
 * Finish a delay the component set itself, such as a search box that waits for
 * typing to stop, and whatever that starts. The test must be on fake timers
 * since before the delay began, so it can't end early on a slow run.
 */
export async function settleDelay(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await settle();
}
