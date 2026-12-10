import {
  HOME_CAROUSEL_LIMIT,
  homeCarouselWorkouts,
} from "../homeWorkoutCarousel";

const w = (id: string, extra: { variationKind?: string | null } = {}) => ({
  id,
  name: `Workout ${id}`,
  estimatedDurationMinutes: 40,
  description: null,
  ...extra,
});

const base = {
  mine: [],
  assigned: [],
  templates: [],
  showTemplates: true,
  loadoutAllowed: true,
};

describe("homeCarouselWorkouts", () => {
  it("shows templates for a new account with no workouts of its own", () => {
    const items = homeCarouselWorkouts({ ...base, templates: [w("tpl")] });
    expect(items).toEqual([
      {
        id: "tpl",
        title: "Workout tpl",
        mins: 40,
        sub: "",
        chips: ["Template"],
      },
    ]);
  });

  it("orders own, then coach-assigned, then templates", () => {
    const items = homeCarouselWorkouts({
      ...base,
      mine: [w("m")],
      assigned: [w("a")],
      templates: [w("t")],
    });
    expect(items.map((i) => [i.id, i.chips])).toEqual([
      ["m", []],
      ["a", ["From your coach"]],
      ["t", ["Template"]],
    ]);
  });

  it("hides templates when the preference is off", () => {
    const items = homeCarouselWorkouts({
      ...base,
      mine: [w("m")],
      templates: [w("t")],
      showTemplates: false,
    });
    expect(items.map((i) => i.id)).toEqual(["m"]);
  });

  it("drops Loadout variations without access and lists a workout once", () => {
    const items = homeCarouselWorkouts({
      ...base,
      loadoutAllowed: false,
      mine: [w("m"), w("hotel", { variationKind: "loadout" })],
      assigned: [w("m")],
    });
    expect(items.map((i) => i.id)).toEqual(["m"]);
  });

  it("caps the carousel", () => {
    const many = Array.from({ length: 20 }, (_, i) => w(`t${i}`));
    expect(homeCarouselWorkouts({ ...base, templates: many })).toHaveLength(
      HOME_CAROUSEL_LIMIT,
    );
  });
});
