import type { ContextType, ReactNode } from "react";
import { act, renderHook } from "@testing-library/react-native";
import { NavigationContext } from "expo-router/react-navigation";

import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";

/** The page's own navigation: which page is in front, and its focus event. */
function page() {
  let focused = true;
  const listeners = new Set<() => void>();
  const navigation = {
    isFocused: () => focused,
    addListener: (_event: string, listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as NonNullable<ContextType<typeof NavigationContext>>;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <NavigationContext.Provider value={navigation}>
      {children}
    </NavigationContext.Provider>
  );
  return {
    wrapper,
    listeners,
    cover: () => (focused = false),
    uncover: () =>
      act(() => {
        focused = true;
        [...listeners].forEach((l) => l());
      }),
  };
}

describe("useLeaveAfterSave", () => {
  it("leaves at once while the page is in front", () => {
    const { result } = renderHook(useLeaveAfterSave, {
      wrapper: page().wrapper,
    });
    const go = jest.fn();
    result.current(go);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it("does nothing once the page has gone, in or out of a navigator", () => {
    for (const options of [{ wrapper: page().wrapper }, {}]) {
      const { result, unmount } = renderHook(useLeaveAfterSave, options);
      const leave = result.current;
      unmount();
      const go = jest.fn();
      leave(go);
      expect(go).not.toHaveBeenCalled();
    }
  });

  it("waits under another page, then leaves once when it's back in front", () => {
    const p = page();
    const { result } = renderHook(useLeaveAfterSave, { wrapper: p.wrapper });
    const go = jest.fn();
    p.cover();
    result.current(go);
    expect(go).not.toHaveBeenCalled();
    p.uncover();
    expect(go).toHaveBeenCalledTimes(1);
    p.uncover();
    expect(go).toHaveBeenCalledTimes(1);
    expect(p.listeners.size).toBe(0);
  });

  it("stops waiting if the page goes while covered", () => {
    const p = page();
    const { result, unmount } = renderHook(useLeaveAfterSave, {
      wrapper: p.wrapper,
    });
    const go = jest.fn();
    p.cover();
    result.current(go);
    unmount();
    p.uncover();
    expect(go).not.toHaveBeenCalled();
  });
});
