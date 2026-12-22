import {
  HOME_CAROUSEL_LIMIT,
  homeCarouselWorkouts,
  usedLine,
} from "../homeWorkoutCarousel";
import type { TodaysTrainingItem } from "@/domain/models/progress";

const w = (
  id: string,
  extra: { variationKind?: string | null; exercises?: unknown[] } = {},
) => ({
  id,
  name: `Workout ${id}`,
  estimatedDurationMinutes: 40,
  ...extra,
});
const three = { exercises: [1, 2, 3] };

const row = (workoutId: string, sequenceIndex: number): TodaysTrainingItem => ({
  assignmentId: `a-${workoutId}`,
  workoutId,
  name: workoutId,
  estimatedDurationMinutes: 40,
  dueDate: null,
  assignedByType: "personal_trainer",
  sequenceIndex,
});

// Wednesday 16 December 2026, local time.
const now = new Date(2026, 11, 16, 9);
const base = {
  mine: [],
  assigned: [],
  templates: [],
  showTemplates: true,
  loadoutAllowed: true,
  now,
};

describe("homeCarouselWorkouts", () => {
  it("shows templates for a new account with no workouts of its own", () => {
    const items = homeCarouselWorkouts({
      ...base,
      templates: [w("tpl", { exercises: [1] })],
    });
    expect(items).toEqual([
      {
        id: "tpl",
        title: "Workout tpl",
        mins: 40,
        sub: "Template · 1 exercise",
        chips: ["Template"],
        coachAssigned: false,
      },
    ]);
  });

  it("puts coach work first, then the person's own, and drops templates", () => {
    const items = homeCarouselWorkouts({
      ...base,
      mine: [w("m")],
      assigned: [w("a")],
      templates: [w("t")],
    });
    expect(items.map((i) => [i.id, i.coachAssigned])).toEqual([
      ["a", true],
      ["m", false],
    ]);
  });

  it("orders coach work by the programme, naming it and its Next", () => {
    const items = homeCarouselWorkouts({
      ...base,
      assigned: [w("loose", three), w("upper", three), w("lower", three)],
      plans: [
        {
          programmeName: "Strength block",
          order: [row("lower", 3), row("upper", 4)],
        },
      ],
    });
    expect(items.map((i) => [i.id, i.sub])).toEqual([
      ["lower", "Next in Strength block · 3 exercises"],
      ["upper", "Strength block · 3 exercises"],
      ["loose", "3 exercises"],
    ]);
  });

  it("ranks own workouts by use and says how much (H4)", () => {
    const items = homeCarouselWorkouts({
      ...base,
      mine: [w("never", three), w("some"), w("lots"), w("few")],
      use: new Map([
        ["some", { count: 9, lastAt: new Date(2026, 11, 12).toISOString() }],
        ["lots", { count: 12, lastAt: new Date(2026, 11, 14).toISOString() }],
        ["few", { count: 7, lastAt: new Date(2026, 10, 1).toISOString() }],
      ]),
    });
    expect(items.map((i) => [i.id, i.sub, i.chips])).toEqual([
      ["lots", "Used 12 times · last Mon", ["Most used"]],
      ["some", "Used 9 times · last Sat", ["Most used"]],
      ["few", "Used 7 times", []],
      ["never", "3 exercises", []],
    ]);
  });

  it("beside coach work, names the most used without a chip (H1)", () => {
    const items = homeCarouselWorkouts({
      ...base,
      assigned: [w("a")],
      mine: [w("push", three)],
      use: new Map([["push", { count: 12, lastAt: null }]]),
    });
    expect(items[1]).toMatchObject({
      id: "push",
      sub: "Your most used · 3 exercises",
      chips: [],
    });
  });

  it("hides templates when the preference is off", () => {
    expect(
      homeCarouselWorkouts({
        ...base,
        templates: [w("t")],
        showTemplates: false,
      }),
    ).toEqual([]);
  });

  it("drops Loadout variations without access and lists a workout once", () => {
    const items = homeCarouselWorkouts({
      ...base,
      loadoutAllowed: false,
      mine: [w("m"), w("hotel", { variationKind: "loadout" })],
      assigned: [w("m")],
    });
    expect(items.map((i) => [i.id, i.coachAssigned])).toEqual([["m", true]]);
  });

  it("shows at most four", () => {
    const many = Array.from({ length: 20 }, (_, i) => w(`t${i}`));
    expect(HOME_CAROUSEL_LIMIT).toBe(4);
    expect(homeCarouselWorkouts({ ...base, mine: many })).toHaveLength(4);
  });
});

describe("usedLine", () => {
  it("counts once, today, and leaves out a date it can't place", () => {
    const today = new Date(2026, 11, 16, 7).toISOString();
    expect(usedLine({ count: 1, lastAt: today }, now)).toBe(
      "Used once · last today",
    );
    expect(usedLine({ count: 2, lastAt: "nonsense" }, now)).toBe(
      "Used 2 times",
    );
    // Exactly a week ago would read as this week's day.
    expect(
      usedLine({ count: 2, lastAt: new Date(2026, 11, 9).toISOString() }, now),
    ).toBe("Used 2 times");
  });
});
