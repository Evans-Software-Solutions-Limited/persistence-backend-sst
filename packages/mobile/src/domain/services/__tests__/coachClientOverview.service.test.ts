import {
  nutritionBars,
  nutritionHeading,
  planLine,
  plansLabel,
  signed,
  soFarItems,
  weightView,
} from "../coachClientOverview.service";
import type { ActiveProgramme, BodyTrendPoint } from "@/domain/models/progress";
import type { ClientProgramme } from "../coachClientProgrammes.service";

/** PER-190: the coach's iPhone client Overview (C3b, C3c, C10n). */

const ACTIVE: ActiveProgramme = {
  assignmentId: "a-1",
  programId: "p-bulk",
  name: "Lean bulk · Upper / Lower",
  week: 6,
  totalWeeks: 12,
  endDate: null,
  startDate: "2026-09-15",
};

function programme(
  programmeId: string,
  name: string,
  line = "Week 2 of 4 · 7 a week",
): ClientProgramme {
  return {
    programmeId,
    assignmentId: `as-${programmeId}`,
    name,
    line,
    sequence: true,
    nextWorkoutId: null,
    workouts: [],
  };
}

describe("planLine", () => {
  it("the live programme first, then '+ <name>' for each other plan", () => {
    expect(
      planLine(ACTIVE, [
        programme("p-mob", "Mobility · 10 min daily"),
        programme("p-bulk", "Lean bulk · Upper / Lower"),
      ]),
    ).toEqual({
      name: "Lean bulk · Upper / Lower",
      sub: "Week 6 of 12 · + Mobility · 10 min daily",
      count: 2,
    });
  });

  it("until the list loads, the live programme alone", () => {
    expect(planLine(ACTIVE, null)).toEqual({
      name: "Lean bulk · Upper / Lower",
      sub: "Week 6 of 12",
      count: 1,
    });
    expect(planLine({ ...ACTIVE, totalWeeks: null }, []).sub).toBe("Week 6");
  });

  it("no live programme read: the first listed one, its week from its line", () => {
    expect(
      planLine(null, [
        programme("p-mob", "Mobility", "Week 2 of 4 · 7 a week"),
        programme("p-x", "Conditioning"),
      ]),
    ).toEqual({
      name: "Mobility",
      sub: "Week 2 of 4 · + Conditioning",
      count: 2,
    });
  });

  it("a live programme the list doesn't hold leads, the list's plans follow", () => {
    expect(planLine(ACTIVE, [programme("p-mob", "Mobility")])).toEqual({
      name: "Mobility",
      sub: "Week 2 of 4",
      count: 1,
    });
  });

  it("no programme at all", () => {
    expect(planLine(null, null)).toEqual({
      name: null,
      sub: "No programme yet",
      count: 0,
    });
  });

  it("plansLabel", () => {
    expect(plansLabel(1)).toBe("1 plan");
    expect(plansLabel(2)).toBe("2 plans");
  });
});

describe("nutritionBars / nutritionHeading", () => {
  it("each day against its own target; tone by result; no bar when not logged", () => {
    const bars = nutritionBars([
      { date: "2026-10-20", kcal: 2500, targetKcal: 2500, result: "on" },
      { date: "2026-10-22", kcal: 1750, targetKcal: 2500, result: "under" },
      { date: "2026-10-23", kcal: 3125, targetKcal: 2500, result: "over" },
      { date: "2026-10-24", kcal: null, targetKcal: 2500, result: "notLogged" },
      { date: "2026-10-25", kcal: 2000, targetKcal: null, result: "noTarget" },
    ]);
    expect(bars.map((b) => b.letter)).toEqual(["T", "T", "F", "S", "S"]);
    expect(bars.map((b) => b.tone)).toEqual([
      "on",
      "off",
      "off",
      "none",
      "none",
    ]);
    // The chart's top is the biggest value (3125).
    expect(bars[0]!.height).toBeCloseTo(0.8);
    expect(bars[0]!.target).toBeCloseTo(0.8);
    expect(bars[2]!.height).toBe(1);
    expect(bars[3]!.height).toBe(0);
    expect(bars[4]!.target).toBeNull();
    expect(bars[1]!.label).toBe("Thu, 1,750 of 2,500 kcal, under");
    expect(bars[3]!.label).toBe("Sat, nothing logged, not logged");
    expect(bars[4]!.label).toBe("Sun, 2,000 kcal, no target");
  });

  it("an empty week has no bars", () => {
    expect(nutritionBars([])).toEqual([]);
  });

  it("calories only, never blended", () => {
    expect(nutritionHeading({ daysOnTarget: 6, daysCounted: 7 })).toBe(
      "Nutrition · 6 of 7 days on target",
    );
    expect(nutritionHeading({ daysOnTarget: 0, daysCounted: 0 })).toBe(
      "Nutrition",
    );
  });
});

describe("signed", () => {
  it("+, − and 0", () => {
    expect(signed(0.4)).toBe("+0.4");
    expect(signed(-0.25)).toBe("−0.3");
    expect(signed(0)).toBe("0");
  });
});

const pt = (date: string, weightKg: number | null): BodyTrendPoint => ({
  date,
  weightKg,
  bodyFat: null,
});

describe("weightView", () => {
  const trend = [
    pt("2026-10-27", 82.4),
    pt("2026-09-16", 80.2),
    pt("2026-10-20", 82.0),
    pt("2026-10-01", null),
  ];

  it("heads with the latest weigh-in and the week's change; the line and target", () => {
    const v = weightView(trend, 84, "kg");
    expect(v.heading).toBe("Weight · 82.4 kg, +0.4");
    expect(v.spark).not.toBeNull();
    const s = v.spark!;
    expect(s.path.startsWith("M4.0 ")).toBe(true);
    expect(s.path.split("L")).toHaveLength(3);
    expect(s.last.x).toBeCloseTo(358);
    // The target (84) is the top of the range.
    expect(s.targetY).toBeCloseTo(11);
    expect(s.targetLabel).toBe("Target 84");
    expect(s.from).toBe("16 Sep");
    expect(s.to).toBe("27 Oct");
    expect(s.label).toBe(
      "Weight from 80.2 kg on 16 Sep to 82.4 kg on 27 Oct, target 84 kg",
    );
  });

  it("in the coach's lb, with no goal weight", () => {
    const v = weightView(trend, null, "lb");
    expect(v.heading).toBe("Weight · 181.7 lb, +0.9");
    expect(v.spark!.targetY).toBeNull();
    expect(v.spark!.targetLabel).toBeNull();
    expect(v.spark!.label).not.toContain("target");
  });

  it("no change without an earlier weigh-in that week", () => {
    const v = weightView(
      [pt("2026-10-01", 80), pt("2026-10-27", 82.4)],
      84,
      "kg",
    );
    expect(v.heading).toBe("Weight · 82.4 kg");
  });

  it("one weigh-in: the heading, no line; none: 'Weight'", () => {
    expect(weightView([pt("2026-10-27", 82.4)], null, "kg")).toEqual({
      heading: "Weight · 82.4 kg",
      spark: null,
    });
    expect(weightView([pt("2026-10-27", null)], null, "kg")).toEqual({
      heading: "Weight",
      spark: null,
    });
  });

  it("a flat line on one day doesn't divide by zero", () => {
    const v = weightView(
      [pt("2026-10-27", 80), pt("2026-10-27", 80)],
      null,
      "kg",
    );
    expect(v.spark!.path).not.toContain("NaN");
  });
});

describe("soFarItems", () => {
  it("forms and workouts, oldest first, worded as the canvas", () => {
    const items = soFarItems(
      [
        {
          id: "r1",
          title: "New client: goals and health",
          submittedAt: "2026-10-28T08:00:00Z",
        },
      ],
      {
        sessions: [
          {
            id: "s1",
            name: "Full body A",
            date: "2026-10-28",
            startedAt: "2026-10-28T18:00:00Z",
            durationSeconds: 2880,
            volumeKg: 0,
            sets: 0,
            record: false,
          },
        ],
      },
      () => "Tue",
      (id) => (id === "r1" ? "goal: first pull-up" : ""),
    );
    expect(items).toEqual([
      {
        key: "form-r1",
        kind: "form",
        title: "New client: goals and health",
        sub: "Done Tue · goal: first pull-up",
        at: "2026-10-28T08:00:00Z",
      },
      {
        key: "workout-s1",
        kind: "workout",
        title: "Full body A",
        sub: "Wed · 48 min",
        at: "2026-10-28T18:00:00Z",
      },
    ]);
  });

  it("no summary, no week", () => {
    expect(
      soFarItems(
        [{ id: "r1", title: "Lifestyle", submittedAt: "2026-10-28T08:00:00Z" }],
        null,
        () => "Tue",
      ),
    ).toEqual([expect.objectContaining({ sub: "Done Tue", kind: "form" })]);
  });
});
