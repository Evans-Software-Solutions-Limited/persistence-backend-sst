import type { Question } from "@/domain/models/coachForms";
import type { BodyTrendPoint } from "@/domain/models/progress";
import {
  applyPrefill,
  filledInValues,
  prefilledIds,
  filledRows,
  prefillAnswers,
  prefillNote,
  sessionsWindow,
  type PrefillData,
} from "../formPrefill.service";

// Sunday 29 Nov 2026, 09:00 local.
const NOW = new Date(2026, 10, 29, 9, 0);
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY).toISOString();

const sessions: Question = {
  id: "s",
  type: "number",
  prompt: "Sessions done",
  required: true,
  prefill: "sessions_done",
};
const weight: Question = {
  id: "w",
  type: "number",
  prompt: "Weight",
  required: false,
  unit: "kg",
  prefill: "weight",
};

function data(over: Partial<PrefillData> = {}): PrefillData {
  const log = [daysAgo(1), daysAgo(3), daysAgo(5), daysAgo(6), daysAgo(9)];
  return {
    trainingLogSince: daysAgo(60),
    trainingLog: ({ from, to }) =>
      log
        .filter((t) => t >= from && t <= to)
        .map((startedAt) => ({ startedAt })),
    bodyTrend: [
      { date: daysAgo(10).slice(0, 10), weightKg: 81, bodyFat: null },
      {
        date: daysAgo(2).slice(0, 10),
        measuredAt: daysAgo(2),
        weightKg: 82.4,
        bodyFat: null,
      },
      { date: daysAgo(1).slice(0, 10), weightKg: null, bodyFat: 18 },
    ],
    ...over,
  };
}

describe("sessionsWindow", () => {
  it("today for a daily form, the last 7 days otherwise", () => {
    expect(sessionsWindow("daily", NOW).from).toEqual(new Date(2026, 10, 29));
    expect(sessionsWindow("weekly", NOW).from.getTime()).toBe(
      NOW.getTime() - 7 * DAY,
    );
    expect(sessionsWindow("once", NOW).to).toBe(NOW);
  });
});

describe("prefillAnswers (C4f Filled for you)", () => {
  it("fills sessions done from Train and weight from Body", () => {
    const out = prefillAnswers(
      [
        { id: "a", type: "short_text", prompt: "Win", required: false },
        sessions,
        weight,
      ],
      "weekly",
      data(),
      NOW,
    );
    expect(out).toEqual([
      { index: 1, value: "4", label: "4 sessions", source: "Train" },
      { index: 2, value: "82.4", label: "82.4 kg", source: "Body" },
    ]);
  });

  it("a daily form counts today; one session reads singular", () => {
    const out = prefillAnswers(
      [sessions],
      "daily",
      data({
        trainingLog: () => [{ startedAt: NOW.toISOString() }],
      }),
      NOW,
    );
    expect(out[0]).toMatchObject({ value: "1", label: "1 session" });
  });

  it("leaves sessions empty when the phone's log starts inside the window, or never started", () => {
    expect(
      prefillAnswers(
        [sessions],
        "weekly",
        data({ trainingLogSince: daysAgo(2) }),
        NOW,
      ),
    ).toEqual([]);
    expect(
      prefillAnswers(
        [sessions],
        "weekly",
        data({ trainingLogSince: null }),
        NOW,
      ),
    ).toEqual([]);
  });

  it("converts to pounds, and leaves other units, old weigh-ins and out-of-range values empty", () => {
    expect(
      prefillAnswers([{ ...weight, unit: "lbs" }], "weekly", data(), NOW)[0],
    ).toMatchObject({ value: "181.7", label: "181.7 lbs" });
    expect(
      prefillAnswers(
        [{ ...weight, unit: undefined }],
        "weekly",
        data(),
        NOW,
      )[0],
    ).toMatchObject({ label: "82.4 kg" });
    expect(
      prefillAnswers([{ ...weight, unit: "st" }], "weekly", data(), NOW),
    ).toEqual([]);
    expect(
      prefillAnswers(
        [weight],
        "weekly",
        data({
          bodyTrend: [
            { date: daysAgo(8).slice(0, 10), weightKg: 80, bodyFat: null },
            { date: "not a date", weightKg: 80, bodyFat: null },
          ] as BodyTrendPoint[],
        }),
        NOW,
      ),
    ).toEqual([]);
    expect(
      prefillAnswers([{ ...weight, max: 60 }], "weekly", data(), NOW),
    ).toEqual([]);
    expect(
      prefillAnswers([{ ...sessions, min: 5 }], "weekly", data(), NOW),
    ).toEqual([]);
  });

  it("other sources, and non-number questions, are never filled", () => {
    expect(
      prefillAnswers(
        [
          { ...sessions, prefill: "steps" },
          { ...sessions, prefill: "meal_plan_followed" },
          {
            id: "p",
            type: "photo",
            prompt: "Progress photos",
            required: false,
            prefill: "progress_photos",
          },
        ],
        "weekly",
        data(),
        NOW,
      ),
    ).toEqual([]);
  });
});

describe("applying prefill", () => {
  const prefill = [
    { index: 1, value: "4", label: "4 sessions", source: "Train" as const },
    { index: 2, value: "82.4", label: "82.4 kg", source: "Body" as const },
  ];
  const questions = [
    { id: "a", type: "short_text" as const, prompt: "Win", required: false },
    sessions,
    weight,
  ];

  it("fills empty answers but never over a saved one", () => {
    expect(
      applyPrefill({ q0: "", q1: "", q2: "" }, { q2: "80" }, prefill),
    ).toEqual({ q0: "", q1: "4", q2: "" });
    expect(applyPrefill({ q1: "" }, undefined, prefill)).toEqual({
      q1: "4",
      q2: "82.4",
    });
  });

  it("still fills a question the saved draft left blank", () => {
    // A draft saves every field, so an untouched number question is saved
    // as "" (or null in older drafts). Only a real answer blocks the fill.
    expect(
      applyPrefill(
        { q0: "Hit a PR", q1: "", q2: "" },
        { q0: "Hit a PR", q1: "", q2: null },
        prefill,
      ),
    ).toEqual({ q0: "Hit a PR", q1: "4", q2: "82.4" });
    expect(applyPrefill({ q1: "" }, { q1: "0" }, prefill)).toEqual({
      q1: "",
      q2: "82.4",
    });
  });

  it("remembers what earlier opens filled in, adding what this one fills", () => {
    // First open: nothing saved, both filled.
    expect(filledInValues(undefined, undefined, prefill)).toEqual({
      q1: "4",
      q2: "82.4",
    });
    // Resumed: the weight was filled days ago and kept; this open has
    // nothing for it (old weigh-in) or something newer, so the draft's
    // record stands. A blank sessions answer takes this open's fill.
    expect(
      filledInValues({ q1: "", q2: "82.4" }, { q2: "82.4" }, [prefill[0]!]),
    ).toEqual({ q1: "4", q2: "82.4" });
    expect(
      filledInValues({ q2: "82.4" }, { q2: "82.4" }, [
        { index: 2, value: "83", label: "83 kg", source: "Body" },
      ]),
    ).toEqual({ q2: "82.4" });
  });

  it("sends the ids of the filled answers the athlete kept", () => {
    const filled = { q1: "4", q2: "82.4" };
    expect(
      prefilledIds(questions, filled, { q0: "", q1: "4", q2: "82.4" }),
    ).toEqual(["s", "w"]);
    expect(
      prefilledIds(questions, filled, { q0: "", q1: "5", q2: "82.4" }),
    ).toEqual(["w"]);
    // A filled answer for a question the version doesn't have is skipped.
    expect(prefilledIds(questions, { q9: "1" }, { q9: "1" })).toEqual([]);
  });

  it("the card lists unchanged filled answers on other screens", () => {
    const values = { q0: "", q1: "4", q2: "82.4" };
    expect(filledRows(questions, prefill, values, 0)).toEqual([
      { index: 1, prompt: "Sessions done", detail: "4 sessions · from Train" },
      { index: 2, prompt: "Weight", detail: "82.4 kg · from Body" },
    ]);
    expect(
      filledRows(questions, prefill, values, 1).map((r) => r.index),
    ).toEqual([2]);
    // Changed by the athlete: no longer "filled for you".
    expect(
      filledRows(questions, prefill, { ...values, q2: "83" }, 0).map(
        (r) => r.index,
      ),
    ).toEqual([1]);
    expect(
      filledRows([], [{ ...prefill[0]!, index: 5 }], { q5: "4" }, 0)[0]!.prompt,
    ).toBe("");
  });

  it("the note shows on a filled question's own screen while unchanged", () => {
    expect(prefillNote(prefill, { q1: "4" }, 1)).toBe(
      "Filled for you · from Train",
    );
    expect(prefillNote(prefill, { q1: "5" }, 1)).toBeNull();
    expect(prefillNote(prefill, { q1: "4" }, 0)).toBeNull();
  });
});
