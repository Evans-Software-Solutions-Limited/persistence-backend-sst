import type {
  AdherenceByArea,
  CalorieAdherence,
} from "@/domain/models/adherence";
import {
  areaFigures,
  areaLabel,
  calorieFigure,
  calorieSub,
  dayName,
  dayRows,
  daysHeading,
  trainingFigure,
  trainingStatus,
} from "../adherence.service";

/** PER-127: per-area adherence display helpers (no recalculation). */

const BOTH: AdherenceByArea = {
  training: {
    done: 4,
    target: 4,
    label: "4 of 4 in the last 7 days",
    state: "met",
  },
  calories: { daysOnTarget: 6, daysCounted: 7, daysNotLogged: 0 },
};

const CAL: CalorieAdherence = {
  from: "2026-11-23",
  to: "2026-11-29",
  daysOnTarget: 3,
  daysCounted: 6,
  daysNotLogged: 1,
  perDay: [
    { date: "2026-11-23", kcal: 2480, targetKcal: 2500, result: "on" },
    { date: "2026-11-24", kcal: 2530, targetKcal: 2500, result: "on" },
    { date: "2026-11-25", kcal: 1650, targetKcal: 2400, result: "under" },
    { date: "2026-11-26", kcal: 3000, targetKcal: 2400, result: "over" },
    { date: "2026-11-27", kcal: null, targetKcal: 2400, result: "notLogged" },
    { date: "2026-11-28", kcal: 2400, targetKcal: 2400, result: "on" },
    { date: "2026-11-29", kcal: 900, targetKcal: null, result: "noTarget" },
  ],
};

describe("adherence.service", () => {
  it("one figure per tracked area, never blended", () => {
    expect(areaFigures(BOTH)).toEqual([
      { area: "Training", value: "4/4" },
      { area: "Calories", value: "6/7" },
    ]);
    expect(areaFigures({ training: BOTH.training })).toEqual([
      { area: "Training", value: "4/4" },
    ]);
    expect(areaFigures({})).toEqual([]);
    expect(areaFigures(null)).toBeNull();
    expect(areaFigures(undefined)).toBeNull();
  });

  it("no target, no counted days, labels", () => {
    expect(trainingFigure({ done: 2, target: null })).toBe("2");
    expect(calorieFigure({ daysOnTarget: 0, daysCounted: 0 })).toBe("–");
    expect(areaLabel(areaFigures(BOTH)!)).toBe(
      "Adherence: Training 4/4, Calories 6/7",
    );
    expect(areaLabel([])).toBe("Adherence: not tracked");
  });

  it("training status in words", () => {
    expect(trainingStatus("met")).toEqual({ text: "On track", tone: "ok" });
    expect(trainingStatus("behind")).toEqual({ text: "Behind", tone: "warn" });
    expect(trainingStatus("noTarget")).toEqual({
      text: "No target",
      tone: "idle",
    });
  });

  it("the calories line", () => {
    expect(calorieSub(CAL)).toBe("Days within target · 1 not logged");
    expect(calorieSub({ ...CAL, daysNotLogged: 0 })).toBe("Days within target");
    expect(calorieSub({ ...CAL, daysCounted: 0 })).toBe("No target set yet");
    expect(
      calorieSub({
        ...CAL,
        daysCounted: 0,
        perDay: [
          {
            date: "2026-11-29",
            kcal: null,
            targetKcal: 2000,
            result: "beforeCoaching",
          },
        ],
      }),
    ).toBe("No full days yet");
    expect(calorieSub({ ...CAL, daysCounted: 0, perDay: undefined })).toBe(
      "No full days yet",
    );
  });

  it("day rows against each day's own target", () => {
    expect(dayName("2026-11-23")).toBe("Mon");
    expect(dayRows(CAL.perDay!).map((r) => [r.day, r.kcal, r.vs])).toEqual([
      ["Mon", "2,480", "-20"],
      ["Tue", "2,530", "+30"],
      ["Wed", "1,650", "-750"],
      ["Thu", "3,000", "+600"],
      ["Fri", "–", "Not logged"],
      ["Sat", "2,400", "0"],
      ["Sun", "900", "No target"],
    ]);
    expect(
      dayRows([
        {
          date: "2026-11-01",
          kcal: 1,
          targetKcal: 2,
          result: "beforeCoaching",
        },
        { date: "2026-11-02", kcal: null, targetKcal: 2, result: "on" },
      ]).map((r) => r.vs),
    ).toEqual(["Before coaching", "–"]);
  });

  it("the C3.2b heading", () => {
    expect(daysHeading(CAL)).toBe("7 days · 3 on target");
    expect(daysHeading({ daysOnTarget: 0, daysCounted: 0 })).toBe("7 days");
  });
});
