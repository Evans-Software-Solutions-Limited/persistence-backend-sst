import { describe, expect, it } from "vitest";
import {
  trainingOnTrack,
  type AdherenceReport,
  type CalorieAdherence,
  type TrainingAdherence,
} from "../computeAdherence";

/**
 * PER-223 (K1a "Clients on track"), the Training row: against the coach's
 * sessions-per-week target only. Pure.
 */

const training = (done: number, target: number | null): TrainingAdherence => ({
  from: "2026-11-14",
  to: "2026-11-20",
  target,
  done,
  label: "",
  state: target === null ? "noTarget" : done >= target ? "met" : "behind",
});

const calories = (
  daysOnTarget: number,
  daysCounted: number,
): CalorieAdherence => ({
  from: "2026-11-13",
  to: "2026-11-19",
  daysOnTarget,
  daysCounted,
  daysNotLogged: 0,
  daysOver: daysCounted - daysOnTarget,
  daysUnder: 0,
  perDay: [],
});

const report = (r: Partial<AdherenceReport>): AdherenceReport => ({
  asOf: "2026-11-20T10:00:00.000Z",
  windowDays: 7,
  ...r,
});

describe("trainingOnTrack", () => {
  it("counts clients who met the coach's sessions target, over those with one", () => {
    expect(
      trainingOnTrack([
        report({ training: training(4, 4) }),
        report({ training: training(2, 4) }),
        // More than the target counts too.
        report({ training: training(5, 3) }),
      ]),
    ).toEqual({ onTrack: 2, clients: 3 });
  });

  it("leaves out a client with no target, and never looks at calories", () => {
    expect(
      trainingOnTrack([
        report({ training: training(3, null), calories: calories(7, 7) }),
        report({ calories: calories(7, 7) }),
      ]),
    ).toBeUndefined();
  });

  it("leaves out a client who joined partway through the week, met or not", () => {
    const joined = (done: number): TrainingAdherence => ({
      ...training(done, 3),
      from: "2026-11-17",
    });
    expect(
      trainingOnTrack([
        report({ training: joined(0) }),
        report({ training: joined(4) }),
        report({ training: training(3, 3) }),
      ]),
    ).toEqual({ onTrack: 1, clients: 1 });
  });

  it("uses the report's window for the whole-week check (28 days)", () => {
    const whole = report({
      windowDays: 28,
      training: { ...training(12, 12), from: "2026-10-24" },
    });
    const partial = report({
      windowDays: 28,
      training: { ...training(2, 12), from: "2026-11-10" },
    });
    expect(trainingOnTrack([whole, partial])).toEqual({
      onTrack: 1,
      clients: 1,
    });
  });

  it("is undefined with no clients or nothing tracked", () => {
    expect(trainingOnTrack([])).toBeUndefined();
    expect(trainingOnTrack([report({})])).toBeUndefined();
  });
});
