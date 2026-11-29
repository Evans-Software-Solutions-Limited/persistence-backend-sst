import { describe, expect, it } from "vitest";
import {
  REGENERATE_AFTER_MS,
  cachedStep,
  evidenceKey,
  generatedToday,
} from "../weeklySummaryCache";

const NOW = new Date("2026-11-26T10:00:00Z");
const hoursAgo = (h: number) =>
  new Date(NOW.getTime() - h * 3_600_000).toISOString();

describe("cachedStep — the regeneration rule's first two steps (PER-156)", () => {
  const base = {
    cachedCoversDate: "2026-11-23",
    coversDate: "2026-11-25",
    now: NOW,
    manual: false,
  };

  it("serves a summary under 24 hours old without evidence", () => {
    expect(cachedStep({ ...base, cachedGeneratedAt: hoursAgo(23.9) })).toBe(
      "serve",
    );
  });

  it("checks the evidence once the summary is 24 hours old", () => {
    expect(REGENERATE_AFTER_MS).toBe(86_400_000);
    expect(cachedStep({ ...base, cachedGeneratedAt: hoursAgo(24) })).toBe(
      "checkEvidence",
    );
  });

  it("a manual refresh checks the evidence at any age", () => {
    expect(
      cachedStep({ ...base, cachedGeneratedAt: hoursAgo(1), manual: true }),
    ).toBe("checkEvidence");
  });

  it("once today's generation is spent, always serves — even manual (daily cap)", () => {
    expect(
      cachedStep({
        ...base,
        cachedCoversDate: "2026-11-25",
        cachedGeneratedAt: hoursAgo(30),
        manual: true,
      }),
    ).toBe("serve");
  });

  it("generatedToday compares the cached day with the concluded day", () => {
    expect(generatedToday("2026-11-25", "2026-11-25")).toBe(true);
    expect(generatedToday("2026-11-24", "2026-11-25")).toBe(false);
  });
});

describe("evidenceKey", () => {
  const evidence = {
    training: { done: 3, target: 4, state: "behind" as const },
    checkIns: [
      {
        title: "Weekly",
        submittedOn: "2026-11-24",
        late: false,
        answers: [{ q: "Energy", a: "4/5" }],
      },
    ],
  };

  it("is versioned and stable regardless of key order or undefined fields", () => {
    const key = evidenceKey(evidence);
    expect(key).toMatch(/^v1:[0-9a-f]{64}$/);
    expect(
      evidenceKey({
        checkIns: evidence.checkIns,
        mealPlan: undefined,
        training: { state: "behind", target: 4, done: 3 },
      }),
    ).toBe(key);
  });

  it.each([
    ["a new session", { training: { done: 4, target: 4, state: "met" } }],
    [
      "a new form answer",
      {
        checkIns: [
          ...evidence.checkIns,
          {
            title: "Weekly",
            submittedOn: "2026-11-25",
            late: false,
            answers: [],
          },
        ],
      },
    ],
    ["a meal-plan log", { mealPlan: { plans: 1, mealsLogged: 1, days: 1 } }],
  ])("changes with %s", (_what, change) => {
    expect(evidenceKey({ ...evidence, ...change } as never)).not.toBe(
      evidenceKey(evidence),
    );
  });
});
