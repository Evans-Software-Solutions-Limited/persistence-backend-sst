import { describe, expect, it, vi } from "vitest";

const coachFetch = vi.hoisted(() =>
  vi.fn(async (path: string) => ({ data: { path } })),
);
vi.mock("../api/coachApi", () => ({ coachFetch }));

import { sectionKeys, sectionsApi } from "../clients/sections/api";

/** PER-159: each section read calls its coach route and unwraps `data`. */
describe("sectionsApi", () => {
  it("reads the client's routes", async () => {
    const id = "c 1";
    const enc = "c%201";
    expect(await sectionsApi.trainingWeek(id)).toEqual({
      path: `/trainers/me/clients/${enc}/training-week`,
    });
    expect(await sectionsApi.habitsWeek(id)).toEqual({
      path: `/trainers/me/clients/${enc}/habits-week`,
    });
    expect(await sectionsApi.coachChanges(id)).toEqual({
      path: `/trainers/me/clients/${enc}/coach-changes`,
    });
    expect(await sectionsApi.clientDetail(id)).toEqual({
      path: `/trainers/me/clients/${enc}`,
    });
    expect(await sectionsApi.bodyTrend(id)).toEqual({
      path: `/clients/${enc}/body-trend?window=30d`,
    });
    expect(await sectionsApi.expectedWeek(id)).toEqual({
      path: `/trainers/me/clients/${enc}/expected-week`,
    });
  });

  it("keys live under coach, per client", () => {
    expect(sectionKeys.trainingWeek("a")).toEqual([
      "coach",
      "training-week",
      "a",
    ]);
    expect(sectionKeys.bodyTrend("a")[0]).toBe("coach");
    expect(sectionKeys.expectedWeek("a")).toEqual([
      "coach",
      "expected-week",
      "a",
    ]);
  });
});
