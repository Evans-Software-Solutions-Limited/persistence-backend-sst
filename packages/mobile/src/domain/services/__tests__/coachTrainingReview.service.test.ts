import {
  EMPTY_REVIEW,
  REVIEW,
} from "@/ui/containers/coachTraining/__tests__/fixtures";
import {
  REVIEW_COLORS,
  VIOLET_SHADES,
  asOfTime,
  changeText,
  drawerSubtitle,
  liftText,
  liftedText,
  musclesText,
  prCards,
  prDate,
  recordResult,
  setsText,
  strengthLabel,
  strengthRegions,
  strengthTone,
  topRows,
  weightText,
  workedLabel,
  workedRegions,
} from "../coachTrainingReview.service";

describe("coach training review (PER-142)", () => {
  it("top rows and the rest", () => {
    const { shown, more } = topRows(REVIEW.worked, 3);
    expect(shown.map((r) => r.muscle)).toEqual(["quads", "back", "chest"]);
    expect(more).toHaveLength(6);
  });

  it("sets and weight lifted, in the coach's unit", () => {
    expect(setsText(1)).toBe("1 set");
    expect(setsText(14)).toBe("14 sets");
    expect(liftedText(6400)).toBe("6.4 t");
    expect(liftedText(850.4)).toBe("850 kg");
    expect(liftedText(0)).toBe("bodyweight");
    expect(liftedText(6400, "lb")).toBe("14,110 lb");
    expect(weightText(142.5)).toBe("142.5 kg");
    expect(weightText(100, "lb")).toBe("220.5 lb");
  });

  it("worked regions: violet steps by level, gold where a PR trains it", () => {
    expect(VIOLET_SHADES).toEqual([
      "rgba(167,139,250,0.25)",
      "rgba(167,139,250,0.5)",
      "rgba(167,139,250,0.75)",
      "rgba(167,139,250,1)",
    ]);
    const regions = workedRegions([
      ...REVIEW.worked,
      { ...REVIEW.worked[1]!, muscle: "forearms", level: 0, pr: false },
      { ...REVIEW.worked[1]!, muscle: "calves", level: 0, pr: true },
    ]);
    expect(regions).toContainEqual({
      slug: "quadriceps",
      intensity: 4,
      fill: REVIEW_COLORS.gold,
    });
    expect(regions).toContainEqual({ slug: "chest", intensity: 4 });
    expect(regions).toContainEqual({ slug: "deltoids", intensity: 3 });
    expect(regions.some((r) => r.slug === "forearm")).toBe(false);
    expect(regions).toContainEqual({
      slug: "calves",
      intensity: 1,
      fill: REVIEW_COLORS.gold,
    });
  });

  it("strength tones and regions", () => {
    const [squat, bench, ohp, row] = REVIEW.strength;
    expect(strengthTone(squat!)).toBe("record");
    expect(strengthTone(bench!)).toBe("up");
    expect(strengthTone(ohp!)).toBe("down");
    expect(strengthTone(row!)).toBe("flat");
    expect(strengthTone({ ...bench!, change1RmPct: 1.4 })).toBe("flat");
    expect(strengthTone({ ...bench!, change1RmPct: -1.4 })).toBe("flat");
    const regions = strengthRegions(REVIEW.strength);
    expect(regions).toContainEqual({
      slug: "deltoids",
      intensity: 4,
      fill: REVIEW_COLORS.red,
    });
    expect(regions).toContainEqual({
      slug: "upper-back",
      intensity: 4,
      fill: REVIEW_COLORS.flat,
    });
  });

  it("change and lift text", () => {
    expect(changeText(4.2)).toBe("+4.2%");
    expect(changeText(-2)).toBe("−2.0%");
    expect(changeText(0)).toBe("0.0%");
    expect(changeText(null)).toBe("–");
    expect(liftText(REVIEW.strength[0]!)).toBe("Barbell back squat · 160.3 kg");
    expect(liftText(REVIEW.strength[1]!, "lb")).toBe("Bench press · 242.5 lb");
    expect(liftText(REVIEW.strength[3]!)).toBe("Barbell row");
  });

  it("one PR card per lift, the strongest record, newest lift first", () => {
    expect(
      prCards(REVIEW.prsHit).map((c) => `${c.exerciseId}:${c.recordType}`),
    ).toEqual(["hip:max_weight", "squat:3rm", "rdl:max_weight"]);
    expect(
      prCards([
        {
          ...REVIEW.prsHit[0]!,
          recordType: "odd" as never,
        },
        { ...REVIEW.prsHit[0]!, recordType: "max_reps" },
      ])[0]!.recordType,
    ).toBe("max_reps");
  });

  it("record results by type and unit", () => {
    expect(recordResult("3rm", 142.5)).toBe("142.5 kg × 3");
    expect(recordResult("1rm", 150)).toBe("150 kg");
    expect(recordResult("max_weight", 100, "lb")).toBe("220.5 lb");
    expect(recordResult("max_volume", 4820)).toBe("4,820 kg");
    expect(recordResult("max_volume", 1000, "lb")).toBe("2,205 lb");
    expect(recordResult("max_reps", 15.2)).toBe("15 reps");
    expect(recordResult("best_time", 65)).toBe("1:05");
    expect(recordResult("longest_distance", 2000)).toBe("2,000 m");
  });

  it("dates on the client's calendar; muscles in a line", () => {
    expect(prDate("2026-10-21T08:00:00.000Z", "Europe/London")).toBe(
      "Wed 21 Oct",
    );
    expect(prDate("2026-10-22T02:00:00.000Z", "America/New_York")).toBe(
      "Wed 21 Oct",
    );
    expect(prDate("2026-10-21T12:00:00.000Z", "Not/AZone")).toMatch(/21 Oct/);
    expect(musclesText(["quads", "glutes"])).toBe("Quads · glutes");
  });

  it("map labels", () => {
    expect(workedLabel(REVIEW)).toBe(
      "Muscles hit in the last 7 days. Most: quads 14 sets, back 13, chest 12. Gold: PRs on Hip thrust, Barbell back squat and Romanian deadlift.",
    );
    expect(workedLabel({ ...REVIEW, prsHit: [REVIEW.prsHit[0]!] })).toMatch(
      /Gold: PRs on Hip thrust\.$/,
    );
    expect(workedLabel({ ...REVIEW, prsHit: [] })).toBe(
      "Muscles hit in the last 7 days. Most: quads 14 sets, back 13, chest 12.",
    );
    expect(workedLabel(EMPTY_REVIEW)).toBe(
      "No muscles worked in the last 7 days.",
    );
    expect(strengthLabel(REVIEW.strength)).toBe(
      "Strength over 4 weeks. Quads +4.2%, record; Chest +1.6%; Shoulders −2.0%; Back –.",
    );
    expect(strengthLabel([])).toBe(
      "No lifts to compare over the last 4 weeks.",
    );
  });

  it("the drawer's subtitle and the as-of time", () => {
    expect(drawerSubtitle("Sam", REVIEW)).toBe(
      "Sam · 4 sessions · 18.6 t lifted",
    );
    expect(
      drawerSubtitle("Sam", {
        ...EMPTY_REVIEW,
        totals: { ...EMPTY_REVIEW.totals, workouts: 1 },
      }),
    ).toBe("Sam · 1 session");
    const d = new Date(2026, 9, 27, 9, 4);
    expect(asOfTime(d.toISOString())).toBe("09:04");
  });
});
