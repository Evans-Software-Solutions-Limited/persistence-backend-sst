import { act, renderHook } from "@testing-library/react-native";

/**
 * useModeSwitch tests.
 *
 * Spec: specs/14-navigation/design.md § Mode-switch animation
 * Closes: specs/14-navigation/tasks.md T-14.6.1, T-14.6.3
 * Satisfies: specs/14-navigation/requirements.md STORY-003 AC 3.7
 */

const mockDismissTo = jest.fn();
jest.mock("expo-router", () => ({
  router: { dismissTo: (...args: unknown[]) => mockDismissTo(...args) },
}));

// eslint-disable-next-line import/first
import { useDrawer } from "@/state/drawer";
// eslint-disable-next-line import/first
import { useUserMode } from "@/state/user-mode";
// eslint-disable-next-line import/first
import { useModeSwitch } from "@/ui/hooks/useModeSwitch";

// Captured once, pristine — QA-17's test below swaps in a fake `switchTo`
// with a controllable persist delay, then restores this original so it
// doesn't bleed into later tests.
const ORIGINAL_SWITCH_TO = useUserMode.getState().switchTo;

beforeEach(() => {
  mockDismissTo.mockReset();
  useDrawer.setState({ open: true });
  useUserMode.setState({
    mode: "athlete",
    isTrainerEligible: true,
    isEligibilityKnown: true,
  });
});

describe("useModeSwitch", () => {
  it.each(["coach", "athlete"] as const)(
    "switching to %s closes the menu, sets the mode and lands on the first tab",
    async (next) => {
      useUserMode.setState({ mode: next === "coach" ? "athlete" : "coach" });
      const { result } = renderHook(() => useModeSwitch());

      await act(async () => {
        await result.current.switchMode(next);
      });

      expect(useDrawer.getState().open).toBe(false);
      expect(useUserMode.getState().mode).toBe(next);
      expect(mockDismissTo.mock.calls).toEqual([["/(app)/(tabs)"]]);
    },
  );

  it("ineligible coach switch is a no-op: drawer stays, no navigation", async () => {
    useUserMode.setState({ isTrainerEligible: false });
    const { result } = renderHook(() => useModeSwitch());

    await act(async () => {
      await result.current.switchMode("coach");
    });

    expect(useUserMode.getState().mode).toBe("athlete");
    expect(useDrawer.getState().open).toBe(true);
    expect(mockDismissTo).not.toHaveBeenCalled();
  });

  // QA-17 (device-QA batch, BRIEF-7): navigation must not be deferred behind
  // the AsyncStorage persist. Fake `switchTo` mirrors the real store's shape
  // (flip `mode` synchronously, THEN await a persist) but with a persist that
  // stays pending until the test resolves it, so a regression back to
  // `await switchTo(next)` before navigating would show up as
  // `router.dismissTo` NOT having been called yet at the synchronous checkpoint.
  it("navigates in the same tick as the mode flip, without waiting for the persist", async () => {
    let resolvePersist: () => void = () => {};
    const persistPending = new Promise<void>((resolve) => {
      resolvePersist = resolve;
    });
    const fakeSwitchTo = jest.fn(async (next: "athlete" | "coach") => {
      useUserMode.setState({ mode: next });
      await persistPending;
    });
    useUserMode.setState({ switchTo: fakeSwitchTo });

    const { result } = renderHook(() => useModeSwitch());
    let switchPromise!: Promise<void>;

    act(() => {
      switchPromise = result.current.switchMode("coach");
    });

    // Synchronous checkpoint — the persist promise is still pending, but the
    // mode flip and the navigate call have already happened.
    expect(useUserMode.getState().mode).toBe("coach");
    expect(mockDismissTo).toHaveBeenCalledWith("/(app)/(tabs)");

    resolvePersist();
    await act(async () => {
      await switchPromise;
      useUserMode.setState({ switchTo: ORIGINAL_SWITCH_TO });
    });
  });
});
