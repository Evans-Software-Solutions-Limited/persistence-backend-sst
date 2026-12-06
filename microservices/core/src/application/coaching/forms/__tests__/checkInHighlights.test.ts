import { describe, expect, it } from "vitest";
import { answerHighlights, gateHighlights } from "../checkInHighlights";
import {
  LEGACY_SHARING_AREAS,
  type SharingAreas,
} from "../../../relationships/sharingAreas";
import type { Question } from "../questions";

const q = (over: Partial<Question> & Pick<Question, "id">): Question => ({
  type: "number",
  prompt: "Question",
  required: false,
  ...over,
});

describe("answerHighlights", () => {
  it("reads the weight as kg, the sessions done and a named scale", () => {
    const questions = [
      q({ id: "w", prefill: "weight", unit: "lb" }),
      q({ id: "s", prefill: "sessions_done" }),
      q({ id: "m", type: "scale", prompt: "How's your MOOD?" }),
      q({ id: "e", type: "scale", prompt: "Energy" }),
    ];
    expect(answerHighlights(questions, { w: 200, s: 3, m: 2, e: 5 })).toEqual({
      weightKg: 90.72,
      weightKept: false,
      sessionsDone: 3,
      // The first answered scale that names a label.
      scale: { label: "mood", value: 2, max: 5 },
    });
  });

  it("skips unanswered, non-number and unnamed answers", () => {
    const questions = [
      q({ id: "s", prefill: "sessions_done" }),
      q({ id: "s2", prefill: "sessions_done" }),
      q({ id: "plain", type: "scale", prompt: "How was your week?" }),
      q({ id: "e", type: "scale", prompt: "Energy levels" }),
      q({ id: "steps", prefill: "steps" }),
    ];
    expect(
      answerHighlights(questions, {
        s: -1,
        s2: 2.5,
        plain: 3,
        e: "4",
        steps: 9000,
      }),
    ).toEqual({
      weightKg: null,
      weightKept: false,
      sessionsDone: null,
      scale: null,
    });
    expect(answerHighlights(questions, {})).toEqual({
      weightKg: null,
      weightKept: false,
      sessionsDone: null,
      scale: null,
    });
    // An inherited key is never read as an answer.
    expect(
      answerHighlights([q({ id: "constructor", prefill: "sessions_done" })], {})
        .sessionsDone,
    ).toBeNull();
  });

  it("picks the weight as the Body sync does: a typed one over a kept one", () => {
    const questions = [
      q({ id: "first", prefill: "weight" }),
      q({ id: "second", prefill: "weight" }),
    ];
    // First kept (prefilled), second changed: the second is the one saved.
    expect(
      answerHighlights(questions, { first: 82.4, second: 81.9 }, ["first"]),
    ).toMatchObject({ weightKg: 81.9, weightKept: false });
    // Only kept answers: the first kept one, marked as kept.
    expect(
      answerHighlights(questions, { first: 82.4, second: 81.9 }, [
        "first",
        "second",
      ]),
    ).toMatchObject({ weightKg: 82.4, weightKept: true });
  });

  it("does not take a word that only contains a label", () => {
    expect(
      answerHighlights([q({ id: "x", type: "scale", prompt: "Energetic?" })], {
        x: 3,
      }).scale,
    ).toBeNull();
  });
});

describe("gateHighlights", () => {
  const all: SharingAreas = { ...LEGACY_SHARING_AREAS };
  const payload = {
    formTitle: "Weekly check-in",
    highlights: {
      weightKg: 82.4,
      weightChangeKg: 0.4,
      sessions: { done: 4, target: 4 },
      scale: { label: "energy", value: 4, max: 5 },
    },
  };

  it("keeps every fact when both areas are shared (same object)", () => {
    expect(gateHighlights(payload, all)).toBe(payload);
  });

  it("drops weight and its change when Weight and body is off", () => {
    expect(gateHighlights(payload, { ...all, body: false })).toEqual({
      formTitle: "Weekly check-in",
      highlights: {
        sessions: { done: 4, target: 4 },
        scale: { label: "energy", value: 4, max: 5 },
      },
    });
  });

  it("drops sessions when Workouts and records is off", () => {
    expect(gateHighlights(payload, { ...all, workouts: false })).toEqual({
      formTitle: "Weekly check-in",
      highlights: {
        weightKg: 82.4,
        weightChangeKg: 0.4,
        scale: { label: "energy", value: 4, max: 5 },
      },
    });
  });

  it("drops both with no relationship, and the key when nothing is left", () => {
    const noScale = {
      formTitle: "Weekly check-in",
      highlights: { weightKg: 80, sessions: { done: 1, target: null } },
    };
    expect(gateHighlights(noScale, null)).toEqual({
      formTitle: "Weekly check-in",
    });
    // Only the change left over is still a weight fact.
    expect(
      gateHighlights(
        { highlights: { weightChangeKg: 1 } },
        {
          ...all,
          body: false,
        },
      ),
    ).toEqual({});
  });

  it("leaves payloads without highlights alone", () => {
    const plain = { formTitle: "Goals" };
    expect(gateHighlights(plain, null)).toBe(plain);
    const odd = { highlights: [1, 2] };
    expect(gateHighlights(odd, null)).toBe(odd);
    const scaleOnly = { highlights: { scale: { label: "mood", value: 1 } } };
    expect(gateHighlights(scaleOnly, null)).toBe(scaleOnly);
  });
});
