import { describe, expect, it, vi } from "vitest";

const coachFetch = vi.hoisted(() =>
  vi.fn(async (path: string) => ({ data: { path } })),
);
vi.mock("../api/coachApi", () => ({ coachFetch }));

import { youApi, youKeys } from "../you/api";

/** PER-217: the You place's reads call their routes and unwrap `data`. */
describe("youApi", () => {
  it("reads the practice numbers and the coach's own week", async () => {
    expect(await youApi.practice()).toEqual({ path: "/trainers/me/practice" });
    expect(await youApi.week()).toEqual({
      path: "/users/me/recap?period=week",
    });
  });

  it("keys live under coach, so signing out drops them", () => {
    expect(youKeys.practice[0]).toBe("coach");
    expect(youKeys.week[0]).toBe("coach");
  });
});
