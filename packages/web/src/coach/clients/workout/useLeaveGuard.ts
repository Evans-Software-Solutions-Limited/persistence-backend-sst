import { useLayoutEffect, useRef, type MouseEvent as LinkClick } from "react";

/** What the editor has out: a save, going back to the Library copy, a reload. */
export type EditorRequest = "save" | "drop" | "load";

/** Leave now, ask first (S4), or wait for the save to finish. */
export type LeaveRule = "go" | "ask" | "hold";

/** The one rule for every way out: the page's links, the menu, the tab. */
export function leaveRule(
  dirty: boolean,
  request: EditorRequest | null,
): LeaveRule {
  // Nothing is being lost, and the save's dialog says "Saving…".
  if (request === "save") return "hold";
  // The coach has already let the changes go.
  if (request === "drop") return "go";
  return dirty ? "ask" : "go";
}

/** A click that opens a new tab or window leaves this page as it is. */
function opensElsewhere(e: MouseEvent | LinkClick): boolean {
  return e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
}

/** For a link on the page: goes to its page only when `mayLeave` says so. */
export function leaveOnClick(mayLeave: () => boolean) {
  return (e: LinkClick) => {
    if (!opensElsewhere(e) && !mayLeave()) e.preventDefault();
  };
}

/**
 * S4 for the ways out that aren't on the page itself: the site's own menu,
 * and closing or reloading the tab. The page's links ask for themselves.
 * The browser's Back button isn't covered: the site's router can't hold it.
 *
 * Layout effects, so the rule changes with what's on screen: these listeners
 * can run before React's passive effects do.
 */
export function useLeaveGuard(rule: LeaveRule, ask: (to: string) => void) {
  const guarded = rule !== "go";
  const latest = useRef(ask);
  useLayoutEffect(() => {
    latest.current = ask;
  });
  useLayoutEffect(() => {
    if (!guarded) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const link =
        e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.closest("main")) return;
      if (opensElsewhere(e) || link.target === "_blank") return;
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
  }, [guarded]);
}

/**
 * Asks whether the coach is still on this page when a request comes back.
 * The address changes as they leave, before the next page is drawn; a layout
 * effect's cleanup runs as this one is taken away.
 */
export function useStillHere(): () => boolean {
  const page = useRef<string | null>(null);
  useLayoutEffect(() => {
    page.current = window.location.pathname;
    return () => {
      page.current = null;
    };
  }, []);
  return () => page.current === window.location.pathname;
}
