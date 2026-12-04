import type { ApiMeasurement } from "@/domain/ports/api.port";
import type { BodyTrendPoint } from "@/domain/models/progress";
import {
  bodyHero,
  measureRows,
  num,
  paceOf,
  toNum,
} from "../coachClientBody.service";

/** PER-213: the coach's iPhone Body tab maths (C3.5b). */

const pt = (date: string, weightKg: number | null): BodyTrendPoint => ({
  date,
  weightKg,
  bodyFat: null,
});

function m(
  measuredAt: string | null,
  over: Partial<ApiMeasurement> = {},
): ApiMeasurement {
  return {
    id: `m-${measuredAt}`,
    userId: "c1",
    loggedByUserId: null,
    weightKg: null,
    bodyFatPercentage: null,
    chestCm: null,
    waistCm: null,
    hipsCm: null,
    leftArmCm: null,
    rightArmCm: null,
    leftThighCm: null,
    rightThighCm: null,
    notes: null,
    measuredAt,
    ...over,
  };
}

describe("num / toNum", () => {
  it("shows one decimal at most, and reads stored numbers", () => {
    expect(num(82.44)).toBe("82.4");
    expect(num(82)).toBe("82");
    expect(toNum("14.5")).toBe(14.5);
    expect(toNum(3)).toBe(3);
    expect(toNum(null)).toBeNull();
    expect(toNum("")).toBeNull();
    expect(toNum("abc")).toBeNull();
  });
});

describe("paceOf", () => {
  const base = {
    weightKg: 82.4,
    weekChangeKg: 0.4,
    weekChangeFrom: "2026-10-20",
    lastWeighIn: "2026-10-27",
    targetKg: 84,
    targetDate: "2027-01-15",
  };

  it("is on pace when this week's rate reaches the target by its date", () => {
    expect(paceOf(base)).toBe("on");
  });

  it("is behind when the rate falls short or moves the wrong way", () => {
    expect(paceOf({ ...base, targetDate: "2026-11-03" })).toBe("behind");
    expect(paceOf({ ...base, weekChangeKg: -0.4 })).toBe("behind");
  });

  it("is on pace within 0.5 kg of the target", () => {
    expect(paceOf({ ...base, weightKg: 83.6 })).toBe("on");
  });

  it("is unknown without a target, its date, or a change over real days", () => {
    expect(paceOf({ ...base, targetKg: null })).toBeNull();
    expect(paceOf({ ...base, targetDate: null })).toBeNull();
    expect(paceOf({ ...base, weekChangeKg: null })).toBeNull();
    expect(paceOf({ ...base, weekChangeFrom: null })).toBeNull();
    expect(paceOf({ ...base, weekChangeFrom: "2026-10-27" })).toBeNull();
    expect(paceOf({ ...base, targetDate: "2026-10-01" })).toBeNull();
  });
});

describe("bodyHero", () => {
  const trend = [
    pt("2026-09-16", 80.2),
    pt("2026-10-06", 81.5),
    pt("2026-10-20", 82.0),
    pt("2026-10-27", 82.4),
    pt("2026-10-25", null),
  ];
  const goal = { targetKg: 84, targetDate: "2027-01-15" };

  it("is null with no weigh-in", () => {
    expect(bodyHero([], goal, "kg")).toBeNull();
    expect(bodyHero([pt("2026-10-01", null)], goal, "kg")).toBeNull();
  });

  it("shows the latest weight, the week's change and the pace (C3.5b)", () => {
    const v = bodyHero(trend, goal, "kg")!;
    expect(v.weight).toBe("82.4");
    expect(v.unit).toBe("kg");
    expect(v.pill).toEqual({ text: "+0.4 · on pace", tone: "ok" });
  });

  it("draws the line to the dashed target with its day labels", () => {
    const c = bodyHero(trend, goal, "kg")!.chart!;
    expect(c.path.startsWith("M4.0 ")).toBe(true);
    expect(c.path.split("L")).toHaveLength(4);
    expect(c.last.x).toBeCloseTo(358);
    // The target is the highest value: the top of the plot.
    expect(c.targetY).toBeCloseTo(12);
    expect(c.targetLabel).toBe("Target 84");
    expect(c.from).toBe("16 Sep");
    expect(c.to).toBe("27 Oct");
    expect(c.label).toBe(
      "Weight from 80.2 kg on 16 Sep to 82.4 kg on 27 Oct, target 84 kg",
    );
  });

  it("is behind pace in amber", () => {
    const v = bodyHero(trend, { targetKg: 90, targetDate: "2026-11-10" }, "kg");
    expect(v!.pill).toEqual({ text: "+0.4 · behind pace", tone: "warn" });
  });

  it("without a goal: the change alone, no target line", () => {
    const v = bodyHero(trend, { targetKg: null, targetDate: null }, "kg")!;
    expect(v.pill).toEqual({ text: "+0.4", tone: "ok" });
    expect(v.chart!.targetY).toBeNull();
    expect(v.chart!.targetLabel).toBeNull();
    expect(v.chart!.label).not.toContain("target");
  });

  it("one weigh-in: the weight, no change and no line", () => {
    const v = bodyHero([pt("2026-10-27", 82.4)], goal, "kg")!;
    expect(v.pill).toBeNull();
    expect(v.chart).toBeNull();
  });

  it("no weigh-in in the week before the latest: no change", () => {
    const v = bodyHero(
      [pt("2026-09-01", 80), pt("2026-10-27", 82.4)],
      goal,
      "kg",
    )!;
    expect(v.pill).toBeNull();
    expect(v.chart).not.toBeNull();
  });

  it("flat weights still draw", () => {
    const v = bodyHero(
      [pt("2026-10-27", 80), pt("2026-10-27", 80)],
      { targetKg: null, targetDate: null },
      "kg",
    )!;
    expect(v.chart!.path).not.toContain("NaN");
  });

  it("shows pounds in the coach's unit", () => {
    const v = bodyHero(trend, goal, "lb")!;
    expect(v.weight).toBe("181.7");
    expect(v.unit).toBe("lb");
    expect(v.pill!.text).toBe("+0.9 · on pace");
    expect(v.chart!.targetLabel).toBe("Target 185.2");
  });
});

describe("measureRows", () => {
  const rows = [
    m("2026-10-27T08:00:00Z", {
      weightKg: "82.4",
      bodyFatPercentage: "14.5",
      waistCm: "82",
      chestCm: "104",
      leftArmCm: "37.5",
      rightArmCm: "37.5",
      leftThighCm: "61",
    }),
    m("2026-10-22T08:00:00Z", {
      weightKg: "82.2",
      bodyFatPercentage: "14.6",
      waistCm: "82",
    }),
    m("2026-10-20T08:00:00Z", { weightKg: "82.0", chestCm: "103" }),
    m("2026-09-16T08:00:00Z", {
      weightKg: "80.2",
      bodyFatPercentage: "15.2",
      waistCm: "83",
      chestCm: "101",
      leftArmCm: "36",
      rightArmCm: "36",
      leftThighCm: "59",
      rightThighCm: "59",
    }),
    m(null, { weightKg: "99" }),
  ];

  it("lists each measure in the canvas order with Now, Week and Start", () => {
    const out = measureRows(rows, "kg");
    expect(out.map((r) => r.label)).toEqual([
      "Weight",
      "Body fat",
      "Waist",
      "Chest",
      "Arm",
      "Thigh",
    ]);
    expect(out[0]).toEqual({
      key: "weight",
      label: "Weight",
      now: "82.4 kg",
      week: "+0.4",
      weekTone: "up",
      start: "80.2",
    });
    expect(out[1]).toMatchObject({
      now: "14.5 %",
      week: "−0.1",
      weekTone: "muted",
      start: "15.2",
    });
    expect(out[2]).toMatchObject({
      now: "82 cm",
      week: "0",
      weekTone: "muted",
    });
    expect(out[3]).toMatchObject({ now: "104 cm", week: "+1", start: "101" });
    // Arm: the mean of the sides measured; no reading that week.
    expect(out[4]).toMatchObject({ now: "37.5 cm", week: "—", start: "36" });
    // Thigh: one side only on the latest.
    expect(out[5]).toMatchObject({ now: "61 cm", start: "59" });
  });

  it("leaves out a measure never taken, and undated rows", () => {
    const out = measureRows(
      [m("2026-10-27T08:00:00Z", { waistCm: "80" })],
      "kg",
    );
    expect(out).toEqual([
      {
        key: "waist",
        label: "Waist",
        now: "80 cm",
        week: "—",
        weekTone: "muted",
        start: "80",
      },
    ]);
    expect(measureRows([m(null, { weightKg: "80" })], "kg")).toEqual([]);
  });

  it("shows weight in pounds for a coach who uses them; cm as stored", () => {
    const out = measureRows(rows, "lb");
    expect(out[0]).toMatchObject({ now: "181.7 lb", week: "+0.9" });
    expect(out[2]).toMatchObject({ now: "82 cm" });
  });
});
