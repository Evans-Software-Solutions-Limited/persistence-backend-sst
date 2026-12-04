import { describe, expect, it } from "vitest";
import {
  CALORIES_ON_TRACK_SHARE,
  caloriesOnTrack,
  clientsOnTrack,
  type AdherenceReport,
  type CalorieAdherence,
  type TrainingAdherence,
} from "../computeAdherence";

/**
 * PER-223 (K1a "Clients on track"): per area, never blended. Pure.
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

describe("caloriesOnTrack", () => {
  it("needs at least 5 of 7 counted days within target", () => {
    expect(CALORIES_ON_TRACK_SHARE).toBeCloseTo(5 / 7);
    expect(caloriesOnTrack({ daysOnTarget: 5, daysCounted: 7 })).toBe(true);
    expect(caloriesOnTrack({ daysOnTarget: 4, daysCounted: 7 })).toBe(false);
    expect(caloriesOnTrack({ daysOnTarget: 5, daysCounted: 6 })).toBe(true);
    expect(caloriesOnTrack({ daysOnTarget: 4, daysCounted: 6 })).toBe(false);
    expect(caloriesOnTrack({ daysOnTarget: 3, daysCounted: 4 })).toBe(true);
    expect(caloriesOnTrack({ daysOnTarget: 1, daysCounted: 1 })).toBe(true);
    expect(caloriesOnTrack({ daysOnTarget: 0, daysCounted: 1 })).toBe(false);
  });

  it("is never on track with no counted days", () => {
    expect(caloriesOnTrack({ daysOnTarget: 0, daysCounted: 0 })).toBe(false);
  });
});

describe("clientsOnTrack", () => {
  it("counts each area separately, over the clients it applies to", () => {
    const out = clientsOnTrack([
      // Training met, calories on track.
      report({ training: training(4, 4), calories: calories(6, 7) }),
      // Training behind, calories off.
      report({ training: training(2, 4), calories: calories(3, 7) }),
      // Training only, met (more than the target counts too).
      report({ training: training(5, 3) }),
      // Calories only, on track.
      report({ calories: calories(5, 7) }),
    ]);
    expect(out).toEqual({
      training: { onTrack: 2, clients: 3 },
      calories: { onTrack: 2, clients: 3 },
    });
  });

  it("leaves out a training client with no target and a calorie client with no counted days", () => {
    const out = clientsOnTrack([
      report({ training: training(3, null), calories: calories(0, 0) }),
    ]);
    expect(out).toEqual({});
  });

  it("leaves out of training a client who joined partway through the week, met or not", () => {
    const joined = (done: number): TrainingAdherence => ({
      ...training(done, 3),
      from: "2026-11-17",
    });
    const out = clientsOnTrack([
      report({ training: joined(0), calories: calories(3, 3) }),
      report({ training: joined(4) }),
      report({ training: training(3, 3) }),
    ]);
    // Only the whole-week client counts for training; calories, judged on
    // the joiner's own counted days, still includes them.
    expect(out).toEqual({
      training: { onTrack: 1, clients: 1 },
      calories: { onTrack: 1, clients: 1 },
    });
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
    expect(clientsOnTrack([whole, partial])).toEqual({
      training: { onTrack: 1, clients: 1 },
    });
  });

  it("is empty with no clients or nothing tracked", () => {
    expect(clientsOnTrack([])).toEqual({});
    expect(clientsOnTrack([report({})])).toEqual({});
  });
});
