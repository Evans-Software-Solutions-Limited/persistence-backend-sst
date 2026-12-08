import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

/**
 * Sheet presence — PER-185.
 *
 * A screen that pins chrome over its content (the coach tab bar on the client
 * screen) needs to know when a <BottomSheet> is open inside it. gorhom sheets
 * mount in place, with no portal, so a sheet opened inside a scroll sits under
 * anything absolutely positioned after that scroll: the pinned bar would paint
 * over the sheet's footer and still take taps.
 *
 * The screen hosts a provider (`useSheetPresenceHost`). Every <BottomSheet>
 * reports while it is `visible` (`useReportSheetPresence`). Outside a host,
 * reporting does nothing, so every other screen is unchanged.
 */

/** Marks one sheet open; returns the call that marks it closed. */
type RegisterSheet = () => () => void;

export const SheetPresenceContext = createContext<RegisterSheet | null>(null);

/**
 * For the screen: whether any sheet inside is open, and the context value to
 * hand `SheetPresenceContext.Provider`.
 */
export function useSheetPresenceHost(): {
  anyOpen: boolean;
  register: RegisterSheet;
} {
  const [open, setOpen] = useState(0);
  const register = useCallback<RegisterSheet>(() => {
    setOpen((n) => n + 1);
    let closed = false;
    return () => {
      if (closed) return;
      closed = true;
      setOpen((n) => n - 1);
    };
  }, []);
  return { anyOpen: open > 0, register };
}

/** For a sheet: report as open while `visible`, closed on hide or unmount. */
export function useReportSheetPresence(visible: boolean): void {
  const register = useContext(SheetPresenceContext);
  useEffect(() => {
    if (!register || !visible) return;
    return register();
  }, [register, visible]);
}
