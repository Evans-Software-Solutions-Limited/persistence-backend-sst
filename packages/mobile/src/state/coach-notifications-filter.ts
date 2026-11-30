import { create } from "zustand";

import {
  NO_FEED_FILTER,
  type FeedFilter,
} from "@/domain/services/coachNotifications.service";

/**
 * PER-131 part 2 (C10l): the coach Notifications filter. "The filter stays
 * until you reset it", so it lives for the session, outside the screen.
 * Not persisted: a client key that's no longer in the feed is ignored.
 */
export type CoachNotificationsFilterState = {
  filter: FeedFilter;
  setFilter: (filter: FeedFilter) => void;
};

export const useCoachNotificationsFilter =
  create<CoachNotificationsFilterState>((set) => ({
    filter: NO_FEED_FILTER,
    setFilter: (filter) => set({ filter }),
  }));
