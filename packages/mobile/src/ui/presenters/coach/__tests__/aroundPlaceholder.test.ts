import { aroundPlaceholder } from "../aroundPlaceholder";

describe("aroundPlaceholder", () => {
  it("gives the words on each side of the part", () => {
    expect(
      aroundPlaceholder((name) => `Replacing ${name} with:`, "Leg day"),
    ).toEqual({ before: "Replacing ", after: " with:" });
  });

  it("follows a language that puts the part first", () => {
    expect(
      aroundPlaceholder((name) => `${name} wird ersetzt durch:`, "Leg day"),
    ).toEqual({ before: "", after: " wird ersetzt durch:" });
  });

  it("writes one full stop after a date that ends in one", () => {
    const on = (date: string) => `Die erste kommt am ${date}.`;
    expect(aroundPlaceholder(on, "Mo., 3. Nov.").after).toBe("");
    expect(aroundPlaceholder(on, "Mon 3 Nov").after).toBe(".");
  });
});
