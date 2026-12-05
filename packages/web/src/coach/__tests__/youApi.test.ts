import { describe, expect, it, vi } from "vitest";

const coachFetch = vi.hoisted(() =>
  vi.fn(async (path: string, _init?: RequestInit) => ({ data: { path } })),
);
vi.mock("../api/coachApi", () => ({ coachFetch }));
vi.mock("../hooks/coachQueries", () => ({ COACH_NETWORK_MODE: "always" }));

import { youApi, youKeys } from "../you/api";

/** PER-217: the You place's reads call their routes and unwrap `data`. */
describe("youApi", () => {
  it("reads the practice numbers and the coach's own week", async () => {
    expect(await youApi.practice()).toEqual({ path: "/trainers/me/practice" });
    expect(await youApi.week()).toEqual({
      path: "/users/me/recap?period=week",
    });
  });

  it("reads the coach's own programme from their Home read", async () => {
    const programme = {
      name: "Strength block",
      weekOfProgramme: { week: 3, of: 8 },
      assignedByName: "Ellie Hart",
    };
    coachFetch.mockResolvedValueOnce({
      data: { activeProgramme: programme } as never,
    });
    expect(await youApi.programme()).toEqual(programme);
    expect(coachFetch).toHaveBeenLastCalledWith("/users/me/home");
  });

  it("reads the coach's own subscription management link", async () => {
    coachFetch.mockResolvedValueOnce({ data: null as never });
    expect(await youApi.management()).toBeNull();
    expect(coachFetch).toHaveBeenLastCalledWith("/subscriptions/me/management");
  });

  it("edits the profile with PATCH /profile, the app's endpoint", async () => {
    coachFetch.mockResolvedValueOnce({
      data: { id: "coach-1", fullName: "Ellie" } as never,
    });
    expect(await youApi.updateProfile({ fullName: "Ellie" })).toEqual({
      id: "coach-1",
      fullName: "Ellie",
    });
    expect(coachFetch).toHaveBeenLastCalledWith("/profile", {
      method: "PATCH",
      body: JSON.stringify({ fullName: "Ellie" }),
    });
  });

  it("keys live under coach, so signing out drops them", () => {
    expect(youKeys.practice[0]).toBe("coach");
    expect(youKeys.week[0]).toBe("coach");
    expect(youKeys.programme[0]).toBe("coach");
    expect(youKeys.management[0]).toBe("coach");
  });
});
