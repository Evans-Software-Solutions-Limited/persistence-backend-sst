import { describe, expect, it } from "vitest";
import {
  BATCH_SIZE,
  PILOT_SIZE,
  planBatches,
  sameName,
  sourceHash,
} from "../source";
import { paths, readJson } from "../store";
import { catalogue, DATA, english } from "./fixtures";

describe("batches", () => {
  const plan = planBatches(catalogue, []);

  it("puts every exercise in exactly one batch, pilot first", () => {
    const keys = plan.flatMap((batch) => batch.keys);
    expect(keys).toHaveLength(catalogue.length);
    expect(new Set(keys)).toEqual(new Set(catalogue.map((row) => row.name)));
    expect(plan[0]!.id).toBe("pilot-1");
    expect(plan[1]!.id).toBe("pilot-2");
    expect(plan[0]!.keys.length + plan[1]!.keys.length).toBe(PILOT_SIZE);
    for (const batch of plan)
      expect(batch.keys.length).toBeLessThanOrEqual(BATCH_SIZE);
  });

  it("leaves the committed split alone, so ids mean the same to everyone", () => {
    const committed = readJson(paths({ data: DATA }).batches) as typeof plan;
    const next = planBatches(catalogue, committed);
    const names = new Set(catalogue.map((row) => row.name));
    for (const batch of committed)
      expect(next.find((b) => b.id === batch.id)?.keys ?? []).toEqual(
        batch.keys.filter((key) => names.has(key)),
      );
  });

  it("copes with a library smaller than the pilot", () => {
    const twins = ["Glute Ham Raise", "Glute-Ham Raise"].map(english);
    const others = ["Pull Up", "Pull-Up"].map((name) => ({
      ...english("Burpee"),
      name,
    }));
    expect(
      planBatches([...twins, ...others], [])
        .flatMap((b) => b.keys)
        .sort(),
    ).toEqual(["Glute Ham Raise", "Glute-Ham Raise", "Pull Up", "Pull-Up"]);
  });

  it("covers every category, a blank field and a left or right in the pilot", () => {
    const pilot = plan.slice(0, 2).flatMap((b) => b.keys.map(english));
    expect(new Set(pilot.map((row) => row.category))).toEqual(
      new Set(catalogue.map((row) => row.category)),
    );
    expect(pilot.some((row) => row.instructions === null)).toBe(true);
    expect(pilot.some((r) => /\bleft\b/i.test(r.instructions ?? ""))).toBe(
      true,
    );
    const spelled = pilot.map((row) => sameName(row.name));
    expect(new Set(spelled).size).toBeLessThan(spelled.length);
  });

  it("keeps two spellings of one exercise in the same batch", () => {
    const batchOf = new Map(
      plan.flatMap((batch) => batch.keys.map((key) => [key, batch.id])),
    );
    const spellings = [
      ...Map.groupBy(catalogue, (row) => sameName(row.name)).values(),
    ].filter((group) => group.length > 1);
    expect(spellings).toHaveLength(19);
    for (const group of spellings)
      expect(new Set(group.map((row) => batchOf.get(row.name))).size).toBe(1);
  });

  it("keeps a row where it is when others come and go", () => {
    const [removed, ...rest] = catalogue;
    const added = { ...removed!, name: "A Brand New Exercise" };
    const next = planBatches([added, ...rest], plan);
    const where = (batches: typeof plan, key: string) =>
      batches.find((b) => b.keys.includes(key))?.id;
    for (const row of rest)
      expect(where(next, row.name)).toBe(where(plan, row.name));
    expect(where(next, removed!.name)).toBeUndefined();
    expect(next.at(-1)).toEqual({
      id: String(Number(plan.at(-1)!.id) + 1).padStart(3, "0"),
      keys: ["A Brand New Exercise"],
    });
  });
});

describe("source hash", () => {
  const row = english("Side Plank");

  it("changes with any translated field and with nothing else", () => {
    const before = sourceHash(row);
    expect(sourceHash({ ...row, name: "Side plank" })).not.toBe(before);
    expect(sourceHash({ ...row, description: "New" })).not.toBe(before);
    expect(sourceHash({ ...row, instructions: null })).not.toBe(before);
    expect(sourceHash({ ...row, accessibilityModifications: "Sit" })).not.toBe(
      before,
    );
    expect(sourceHash({ ...row, category: "cardio", primaryMuscles: [] })).toBe(
      before,
    );
  });
});
