import {
  NOTHING_SHARED,
  sharesEverything,
  sharingSummary,
  withEveryArea,
} from "../sharingAreas";

describe("Share everything", () => {
  it("ticks and clears every row the athlete is shown", () => {
    const all = withEveryArea(NOTHING_SHARED, true);
    expect(Object.values(all).every(Boolean)).toBe(true);
    expect(sharesEverything(all)).toBe(true);
    expect(withEveryArea(all, false)).toEqual(NOTHING_SHARED);
    expect(sharesEverything({ ...all, food: false })).toBe(false);
  });

  it("never ticks Sleep while its row is hidden, and ignores it for 'everything'", () => {
    const all = withEveryArea(NOTHING_SHARED, true, false);
    expect(all.sleep).toBe(false);
    expect(all.workouts).toBe(true);
    expect(sharesEverything(all, false)).toBe(true);
    expect(sharesEverything(all, true)).toBe(false);
    // Cleared with the row hidden: Sleep stays as it was.
    expect(withEveryArea({ ...all, sleep: true }, false, false).sleep).toBe(
      true,
    );
  });
});

describe("sharingSummary (PER-247)", () => {
  it("names what's shared, in the rows' order, or Nothing", () => {
    const all = withEveryArea(NOTHING_SHARED, true);
    expect(sharingSummary(all)).toBe(
      "Workouts, food, weight, habits, photos, sleep",
    );
    expect(sharingSummary({ ...NOTHING_SHARED, body: true })).toBe("Weight");
    expect(sharingSummary(NOTHING_SHARED)).toBe("Nothing");
    // Sleep isn't named while its row is hidden.
    expect(sharingSummary({ ...NOTHING_SHARED, sleep: true }, false)).toBe(
      "Nothing",
    );
  });
});
