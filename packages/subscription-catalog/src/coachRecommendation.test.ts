import { describe, expect, it } from "vitest";
import {
  isCoachClientBand,
  isCoachTierId,
  recommendCoachTier,
} from "./coachRecommendation";

describe("recommendCoachTier", () => {
  it.each([
    ["16_30", true, "coach_pro"],
    ["16_30", false, "coach_pro"],
    ["6_15", true, "coach"],
    ["6_15", false, "coach"],
    ["1_5", true, "start_up_coach_plus"],
    ["1_5", null, "start_up_coach_plus"],
    ["1_5", false, "individual_trainer"],
    [null, false, "individual_trainer"],
    [null, null, "start_up_coach_plus"],
  ] as const)("band %s, trains %s → %s", (band, trains, tier) => {
    expect(recommendCoachTier(band, trains)).toBe(tier);
  });
});

describe("guards", () => {
  it("accepts only the three bands", () => {
    expect(isCoachClientBand("1_5")).toBe(true);
    expect(isCoachClientBand("31_plus")).toBe(false);
    expect(isCoachClientBand(5)).toBe(false);
  });
  it("accepts only the four coach plans", () => {
    expect(isCoachTierId("coach_pro")).toBe(true);
    expect(isCoachTierId("premium")).toBe(false);
  });
});
