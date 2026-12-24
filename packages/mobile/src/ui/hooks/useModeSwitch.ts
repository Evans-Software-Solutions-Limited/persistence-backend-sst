import { router } from "expo-router";
import { useCallback } from "react";

import { useDrawer } from "@/state/drawer";
import { useUserMode, type UserMode } from "@/state/user-mode";

/**
 * useModeSwitch — the athlete↔coach mode-switch handler.
 *
 * Spec: specs/14-navigation/design.md § Mode-switch animation
 *       specs/14-navigation/requirements.md STORY-003 (AC 3.7)
 *       specs/14-navigation/tasks.md T-14.6.1, T-14.6.3
 *
 * The menu, quick actions, Clients and the coach's You all call this handler. The handler owns the atomic
 * sequence so there's no flash of the wrong tabs (AC 3.7):
 *   1. closeDrawer() — the drawer slides out (250ms).
 *   2. switchTo(next) — writes `mode` SYNCHRONOUSLY (the store's `set` call
 *      happens before its internal `await` on the AsyncStorage persist), so
 *      <TabBar>/<TabsLayout> re-read it and swap the spec immediately.
 *   3. Go to the first tab, Home or Today, wherever the switch was made
 *      (PER-242, Brad after the 1.4.0 phone test). `dismissTo` also leaves any
 *      page open over the tabs; `navigate` would open a second set of tabs on
 *      top of it.
 *
 * Navigate in the SAME tick as the mode flip (step 2/3 aren't separated by an
 * `await`) — only the disk-persist half of `switchTo` is left running in the
 * background. Gating navigation behind `await switchTo(next)` would defer it
 * behind that persist, leaving a window where `mode` has already flipped but
 * the previous mode's route is still focused (QA-17: a coach screen briefly
 * renders under athlete mode and its stranded-route guard flashes an error).
 *
 * `switchTo` is a no-op when switching to coach without eligibility, so the
 * navigation is gated on the switch actually taking effect.
 */

export type UseModeSwitch = {
  /** Switch to `next` mode and land on its first tab. */
  switchMode: (next: UserMode) => Promise<void>;
};

export function useModeSwitch(): UseModeSwitch {
  const switchTo = useUserMode((s) => s.switchTo);
  const isTrainerEligible = useUserMode((s) => s.isTrainerEligible);
  const closeDrawer = useDrawer((s) => s.closeDrawer);

  const switchMode = useCallback(
    async (next: UserMode) => {
      // Coach switch requires eligibility — bail before closing the drawer so
      // an ineligible tap leaves the UI untouched (switchTo also guards +
      // warns, but we avoid the drawer-close side effect here).
      if (next === "coach" && !isTrainerEligible) {
        return;
      }

      // 1. Close the drawer (slides out) before the tab spec swaps.
      closeDrawer();

      // 2. Kick off the mode switch. `switchTo` writes `mode` SYNCHRONOUSLY
      //    (before its internal `await` on the AsyncStorage persist) — don't
      //    `await` the call itself here, or the navigate below would be
      //    deferred behind the disk write, leaving `mode` already flipped
      //    while the previous mode's route is still focused (QA-17: a stale
      //    coach screen flashes an error under athlete mode). Persistence is
      //    awaited last instead, purely so callers can tell when it settles.
      const persist = switchTo(next);

      // 3. Land on the first tab, in the SAME tick as the (synchronous) mode
      //    flip above. It is the tabs DIRECTORY route: Expo Router treats
      //    `index.tsx` as that directory, not a child named "index".
      router.dismissTo("/(app)/(tabs)");

      await persist;
    },
    [switchTo, isTrainerEligible, closeDrawer],
  );

  return { switchMode };
}
