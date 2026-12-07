import {
  activeAgo,
  checkInsToReview,
  clientHeaderView,
  latestWeightKg,
  type ClientHeaderInput,
} from "@/domain/services/coachClientHeader.service";
import type { FormResponse } from "@/domain/models/coachForms";

const NOW = new Date("2026-12-07T12:00:00.000Z");

const SHARE_ALL = {
  workouts: true,
  food: true,
  body: true,
  habits: true,
  photos: true,
  sleep: false,
};

function input(over: Partial<ClientHeaderInput> = {}): ClientHeaderInput {
  return {
    ageYears: 27,
    heightCm: 181,
    trend: [
      { date: "2026-12-06", weightKg: 82.4, bodyFat: null },
      { date: "2026-11-29", weightKg: 82.0, bodyFat: null },
      { date: "2026-12-05", weightKg: null, bodyFat: 15 },
    ],
    fallbackWeightKg: 80,
    unit: "kg",
    lastSeenAt: "2026-12-07T10:00:00.000Z",
    thisWeek: {
      workoutsCompleted: 4,
      workoutsPlanned: 4,
      volumeKg: null,
      prs: 0,
      checkIns: null,
    },
    programme: { name: "Lean bulk", week: 6, totalWeeks: 12 },
    delivery: "in_person",
    sharing: SHARE_ALL,
    now: NOW,
    ...over,
  };
}

describe("clientHeaderView (PER-189, C3b / C3.xb)", () => {
  it("draws the canvas: meta, compact line and the three pills", () => {
    const v = clientHeaderView(input());
    expect(v.meta).toBe("27 · 181 cm · 82.4 kg · active 2h ago");
    expect(v.compact).toBe("Lean bulk · wk 6/12 · 82.4 kg");
    expect(v.pills).toEqual([
      { key: "training", text: "4 of 4", tone: "success" },
      { key: "week", text: "WK 6/12", tone: "trainer" },
      { key: "delivery", text: "In person", tone: "info" },
    ]);
  });

  it("Training behind plan is grey; Online is its own pill", () => {
    const v = clientHeaderView(
      input({
        thisWeek: {
          workoutsCompleted: 1,
          workoutsPlanned: 4,
          volumeKg: null,
          prs: 0,
          checkIns: null,
        },
        delivery: "online",
      }),
    );
    expect(v.pills[0]).toEqual({
      key: "training",
      text: "1 of 4",
      tone: "neutral",
    });
    expect(v.pills[2]?.text).toBe("Online");
  });

  it("shows the weight in the coach's unit", () => {
    expect(clientHeaderView(input({ unit: "lb" })).meta).toContain("181.7 lb");
  });

  it("falls back to the goal's weight with no weigh-in", () => {
    expect(clientHeaderView(input({ trend: [] })).compact).toBe(
      "Lean bulk · wk 6/12 · 80 kg",
    );
  });

  it("leaves out an area the client doesn't share (PER-212)", () => {
    const v = clientHeaderView(
      input({ sharing: { ...SHARE_ALL, body: false, workouts: false } }),
    );
    expect(v.meta).toBe("27 · 181 cm");
    expect(v.compact).toBe("Lean bulk · wk 6/12");
    expect(v.pills.map((p) => p.key)).toEqual(["week", "delivery"]);
  });

  it("hides what isn't known", () => {
    const v = clientHeaderView(
      input({
        ageYears: null,
        heightCm: null,
        trend: [],
        fallbackWeightKg: null,
        lastSeenAt: null,
        thisWeek: null,
        programme: null,
        delivery: undefined,
        sharing: undefined,
      }),
    );
    expect(v).toEqual({ meta: "", compact: "", pills: [] });
  });

  it("an open-ended programme reads 'wk 3' and has no WK pill; no plan, no Training pill", () => {
    const v = clientHeaderView(
      input({
        programme: { name: "Base", week: 3, totalWeeks: null },
        thisWeek: {
          workoutsCompleted: 2,
          workoutsPlanned: 0,
          volumeKg: null,
          prs: 0,
          checkIns: null,
        },
      }),
    );
    expect(v.compact).toBe("Base · wk 3 · 82.4 kg");
    expect(v.pills.map((p) => p.key)).toEqual(["delivery"]);
  });
});

describe("activeAgo", () => {
  it.each([
    ["2026-12-07T11:59:40.000Z", "active just now"],
    ["2026-12-07T13:00:00.000Z", "active just now"],
    ["2026-12-07T11:48:00.000Z", "active 12m ago"],
    ["2026-12-07T10:00:00.000Z", "active 2h ago"],
    ["2026-12-04T12:00:00.000Z", "active 3d ago"],
    ["2026-11-16T12:00:00.000Z", "active 3w ago"],
  ])("%s → %s", (iso, text) => {
    expect(activeAgo(iso, NOW)).toBe(text);
  });

  it("is null for a bad time", () => {
    expect(activeAgo("nope", NOW)).toBeNull();
  });
});

describe("latestWeightKg", () => {
  it("takes the latest day with a weight, whatever the order", () => {
    expect(
      latestWeightKg([
        { date: "2026-12-06", weightKg: 82.4, bodyFat: null },
        { date: "2026-12-07", weightKg: null, bodyFat: 15 },
        { date: "2026-12-01", weightKg: 81, bodyFat: null },
      ]),
    ).toBe(82.4);
    expect(latestWeightKg([])).toBeNull();
  });
});

describe("checkInsToReview", () => {
  it("counts the responses not reviewed yet", () => {
    const r = (reviewedAt: string | null) => ({ reviewedAt }) as FormResponse;
    expect(checkInsToReview([r(null), r("2026-12-01"), r(null)])).toBe(2);
    expect(checkInsToReview(null)).toBe(0);
  });
});
