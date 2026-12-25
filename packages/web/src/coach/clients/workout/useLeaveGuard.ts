import { useEffect, useRef } from "react";

/**
 * S4 for the ways out that aren't on the page itself: the site's own menu,
 * and closing or reloading the tab. The page's links ask for themselves.
 * The browser's Back button isn't covered: the site's router can't hold it.
 */
export function useLeaveGuard(dirty: boolean, ask: (to: string) => void) {
  const latest = useRef(ask);
  useEffect(() => {
    latest.current = ask;
  });
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const link =
        e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.closest("main")) return;
      const elsewhere =
        e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
      if (elsewhere || link.target === "_blank") return;
      // Out of the site altogether, the browser asks.
      if (link.origin !== window.location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      latest.current(link.pathname + link.search + link.hash);
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);
}

/** Whether the page is still there when a request comes back. */
export function useStillHere() {
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return here;
}
