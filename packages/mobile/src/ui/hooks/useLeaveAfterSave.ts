import { useCallback, useContext, useEffect, useRef } from "react";
import { NavigationContext } from "expo-router/react-navigation";

/**
 * For a page that saves, then goes back or on to another page. The router acts
 * on whichever page is in front, and a save can outlast its own page: by the
 * time it lands the person may have gone back, or opened something on top.
 *
 * Pass the returned function what to do once saved. It runs only if this page
 * is still open: dropped if the page has gone, and held until the page is back
 * in front if another is covering it.
 *
 * For a sheet, use `useCloseAfterSave`.
 */
export function useLeaveAfterSave(): (go: () => void) => void {
  // Undefined outside a navigator (most tests): then only "gone" is checked.
  const navigation = useContext(NavigationContext);
  const gone = useRef(false);
  const stopWaiting = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      stopWaiting.current?.();
    };
  }, []);

  return useCallback(
    (go: () => void) => {
      if (gone.current) return;
      if (!navigation || navigation.isFocused()) {
        go();
        return;
      }
      stopWaiting.current?.();
      stopWaiting.current = navigation.addListener("focus", () => {
        stopWaiting.current?.();
        go();
      });
    },
    [navigation],
  );
}
