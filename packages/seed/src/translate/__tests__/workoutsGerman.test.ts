import { describe, expect, it } from "vitest";
import english from "../../../data/workouts.json";
import german from "../../../data/workouts.de.json";

/** PER-246: the server finds the German by its exact English, so none may drift. */
describe("workouts.de.json", () => {
  const shown = english.flatMap((workout) => [
    workout.name,
    workout.description,
    ...workout.exercises.map((exercise) => exercise.notes),
  ]);

  it("has German for exactly what workouts.json says", () => {
    expect(Object.keys(german.text).sort()).toEqual([...new Set(shown)].sort());
  });

  it("keeps every number, and isn't marked as checked", () => {
    const numbers = (text: string) => text.match(/\d+/g);
    for (const [from, to] of Object.entries(german.text)) {
      expect(to.trim()).not.toBe("");
      expect(numbers(to), from).toEqual(numbers(from));
    }
    expect(german.reviewed).toBe(false);
  });
});
