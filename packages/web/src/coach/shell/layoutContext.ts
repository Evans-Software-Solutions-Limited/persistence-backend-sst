import { useOutletContext } from "react-router";

/**
 * What the signed-in layout hands the page in its `<Outlet>` (PER-217): the
 * You place's Sign out row uses the layout's sign-out. It is the coach's only
 * way to sign out: the rail footer is the avatar and name only (PER-199).
 * Undefined outside the layout (e.g. a page rendered alone).
 */
export interface CoachLayoutContext {
  onSignOut: () => void;
}

export function useCoachLayout(): CoachLayoutContext | undefined {
  return useOutletContext<CoachLayoutContext | undefined>();
}
