import { NO_FEED_FILTER } from "@/domain/services/coachNotifications.service";
import { useCoachNotificationsFilter } from "../coach-notifications-filter";

describe("coach notifications filter (C10l)", () => {
  it("starts empty and keeps what it's given until reset", () => {
    expect(useCoachNotificationsFilter.getState().filter).toEqual(
      NO_FEED_FILTER,
    );
    useCoachNotificationsFilter
      .getState()
      .setFilter({ types: ["forms"], who: ["client:c1"] });
    expect(useCoachNotificationsFilter.getState().filter).toEqual({
      types: ["forms"],
      who: ["client:c1"],
    });
    useCoachNotificationsFilter.getState().setFilter(NO_FEED_FILTER);
    expect(useCoachNotificationsFilter.getState().filter).toEqual(
      NO_FEED_FILTER,
    );
  });
});
