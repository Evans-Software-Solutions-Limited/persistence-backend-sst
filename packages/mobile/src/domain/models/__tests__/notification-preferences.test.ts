import {
  CATEGORIES,
  COACH_ONLY_TYPES,
  COACHED_ATHLETE_TYPES,
  COACHING_REQUEST_TYPES,
  categoriesFor,
} from "../notification-preferences";

const typesOf = (audience: { isCoach: boolean; hasCoach: boolean }) =>
  categoriesFor(audience).flatMap((c) => c.types);

describe("categoriesFor (who sees which notification toggles)", () => {
  it("every coaching type is on the screen somewhere", () => {
    const all = CATEGORIES.flatMap((c) => c.types);
    for (const t of [
      ...COACH_ONLY_TYPES,
      ...COACHED_ATHLETE_TYPES,
      ...COACHING_REQUEST_TYPES,
    ]) {
      expect(all).toContain(t);
    }
  });

  it("an athlete with no coach: no coaching toggles, and no empty section", () => {
    const cats = categoriesFor({ isCoach: false, hasCoach: false });
    const types = cats.flatMap((c) => c.types);
    for (const t of [
      ...COACH_ONLY_TYPES,
      ...COACHED_ATHLETE_TYPES,
      ...COACHING_REQUEST_TYPES,
    ]) {
      expect(types).not.toContain(t);
    }
    expect(types).toEqual(
      expect.arrayContaining(["workout_assigned", "goal_milestone"]),
    );
    expect(cats.map((c) => c.title)).not.toContain("Trainer & Physio");
    expect(cats.every((c) => c.types.length > 0)).toBe(true);
  });

  it("an athlete with a coach: the coached toggles and requests, not the coach's own", () => {
    const types = typesOf({ isCoach: false, hasCoach: true });
    expect(types).toEqual(
      expect.arrayContaining([
        ...COACHED_ATHLETE_TYPES,
        ...COACHING_REQUEST_TYPES,
      ]),
    );
    for (const t of COACH_ONLY_TYPES) expect(types).not.toContain(t);
  });

  it("a coach: the coach-only toggles and requests; coached toggles only if they have a coach too", () => {
    const coach = typesOf({ isCoach: true, hasCoach: false });
    expect(coach).toEqual(
      expect.arrayContaining([...COACH_ONLY_TYPES, ...COACHING_REQUEST_TYPES]),
    );
    for (const t of COACHED_ATHLETE_TYPES) expect(coach).not.toContain(t);
    const both = typesOf({ isCoach: true, hasCoach: true });
    expect(both).toEqual(CATEGORIES.flatMap((c) => c.types));
  });
});
