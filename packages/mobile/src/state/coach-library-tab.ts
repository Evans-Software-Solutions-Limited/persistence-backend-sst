import { create } from "zustand";

import type { LibrarySegment } from "@/ui/presenters/coachForms/CoachLibraryPresenter";

/**
 * PER-129 K shell: the coach Library tab's segment (Workouts · Programmes ·
 * Exercises (PER-198) ·
 * Meals · Resources · Forms). Kept for the session so leaving the tab and
 * coming back lands where the coach was; Forms first (C10g). Not persisted:
 * nothing about it is account-specific.
 *
 * PER-198: the library-wide search's query lives here too, so that every
 * way of picking a segment leaves the search: a tab press, the `?segment=`
 * param, the old Programs redirect and Coach You's "Plan training" all call
 * `setSegment`, and a repeat push with the same `?segment=` (which doesn't
 * re-run the Library's param effect) still clears it.
 */
export type CoachLibraryTabState = {
  segment: LibrarySegment;
  /** The library-wide search box's text. */
  query: string;
  /**
   * What Resources' own search starts with when it mounts: a resource
   * result's title. Cleared as soon as another search starts or a segment
   * is picked, so an old title doesn't come back on a later remount.
   */
  resourcesQuery: string;
  /** Picks a segment and leaves the search. */
  setSegment: (segment: LibrarySegment) => void;
  setQuery: (query: string) => void;
  /** A resource result: Resources, already searched for that resource. */
  openResource: (title: string) => void;
};

export const useCoachLibraryTab = create<CoachLibraryTabState>((set) => ({
  segment: "forms",
  query: "",
  resourcesQuery: "",
  setSegment: (segment) => set({ segment, query: "", resourcesQuery: "" }),
  setQuery: (query) =>
    set(query.trim() === "" ? { query } : { query, resourcesQuery: "" }),
  openResource: (title) =>
    set({ segment: "resources", query: "", resourcesQuery: title }),
}));
