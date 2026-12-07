import {
  changeText,
  changeWeek,
  clockTime,
  dayLabel,
  dayMonth,
  hoursText,
  minutesText,
  recordValue,
  recordsNewestFirst,
  sessionsCell,
  stripRecord,
  volumeText,
  weekdayOf,
} from "../coachClientSections.service";
import type { CoachClientTrainingWeek } from "@/domain/models/coachClientSections";

/** PER-159: the wording of the iPhone C3 / C3.1 sections. */

describe("coachClientSections.service", () => {
  it("words days, volume and time as the canvas does", () => {
    expect(weekdayOf("2026-10-24")).toBe("Sat");
    expect(dayLabel("2026-10-24")).toBe("Sat 24");
    expect(dayMonth("2026-09-30T22:00:00.000Z")).toBe("30 Sep");
    expect(dayMonth("2026-01-05")).toBe("5 Jan");
    expect(volumeText(18_600)).toBe("18.6 t");
    expect(volumeText(850.4)).toBe("850 kg");
    expect(hoursText(14_700)).toBe("4:05");
    expect(minutesText(3480)).toBe("58 min");
  });

  it("dates a timestamp by the coach's local day, a plain day as written", () => {
    // 00:30 BST on 14 Oct is 23:30Z on the 13th.
    expect(dayMonth("2026-10-13T23:30:00.000Z", "Europe/London")).toBe(
      "14 Oct",
    );
    expect(dayMonth("2026-10-14T10:30:00.000Z", "America/Los_Angeles")).toBe(
      "14 Oct",
    );
    expect(dayMonth("2026-10-14T00:30:00.000Z", "America/Los_Angeles")).toBe(
      "13 Oct",
    );
    // With no zone, the device's local day.
    const localMidnight = new Date(2026, 9, 14, 0, 30).toISOString();
    expect(dayMonth(localMidnight)).toBe("14 Oct");
    // A plain day is shown as written, whatever the zone.
    expect(dayMonth("2026-10-13")).toBe("13 Oct");
    expect(dayMonth("2026-10-13", "Pacific/Auckland")).toBe("13 Oct");
  });

  it("words records in the coach's unit", () => {
    expect(recordValue("1rm", 142.5)).toBe("142.5 kg");
    expect(recordValue("max_weight", 100)).toBe("100 kg");
    expect(recordValue("3rm", 120)).toBe("120 kg × 3");
    expect(recordValue("max_volume", 4200)).toBe("4,200 kg volume");
    expect(recordValue("1rm", 100, "lb")).toBe("220.5 lb");
    expect(stripRecord({ exerciseName: "Squat", value: 142.5 })).toBe(
      "Squat 142.5",
    );
    expect(stripRecord({ exerciseName: "Squat", value: 100 }, "lb")).toBe(
      "Squat 220.5",
    );
  });

  it("words coach changes, with fallbacks for deleted names", () => {
    const at = "2026-10-01T00:00:00.000Z";
    expect(
      changeText({
        kind: "programme_added",
        at,
        name: "Mobility",
        fromName: null,
      }),
    ).toBe("Mobility programme added");
    expect(
      changeText({ kind: "programme_added", at, name: null, fromName: null }),
    ).toBe("A programme added");
    expect(
      changeText({ kind: "workout_added", at, name: null, fromName: null }),
    ).toBe("A workout added");
    expect(
      changeText({ kind: "workout_removed", at, name: "Core", fromName: null }),
    ).toBe("Core removed");
    expect(
      changeText({
        kind: "workout_swapped",
        at,
        name: "Split squats",
        fromName: "Lunges",
      }),
    ).toBe("Lunges → Split squats");
    expect(
      changeText({ kind: "workout_swapped", at, name: null, fromName: null }),
    ).toBe("A workout → another workout");
  });

  it("PER-191: changeWeek counts programme weeks from the start day", () => {
    const start = "2026-10-01";
    expect(changeWeek("2026-10-01T09:00:00", start)).toBe(1);
    expect(changeWeek("2026-10-07T23:00:00", start)).toBe(1);
    expect(changeWeek("2026-10-08T00:30:00", start)).toBe(2);
    expect(changeWeek("2026-11-05T12:00:00", start)).toBe(6);
    // Before the start, without a programme, or unreadable: no week.
    expect(changeWeek("2026-09-30T12:00:00", start)).toBeNull();
    expect(changeWeek("2026-10-08T12:00:00", null)).toBeNull();
    expect(changeWeek("2026-10-08T12:00:00", undefined)).toBeNull();
    expect(changeWeek("not a date", start)).toBeNull();
    expect(changeWeek("2026-10-08T12:00:00", "soon")).toBeNull();
  });

  it("shows the sessions target only when the coach set one", () => {
    const week = {
      totals: { workouts: 3, durationSeconds: 0, volumeKg: 0, sets: 0 },
      sessionsTarget: 4,
    } as CoachClientTrainingWeek;
    expect(sessionsCell(week)).toEqual({ value: "3", of: "4" });
    expect(sessionsCell({ ...week, sessionsTarget: null })).toEqual({
      value: "3",
      of: null,
    });
  });

  it("orders records newest first, undated last", () => {
    const pr = (achievedAt: string | null, exerciseName: string) => ({
      type: "1rm",
      exerciseName,
      value: 1,
      unit: "kg",
      achievedAt,
    });
    expect(
      recordsNewestFirst([
        pr(null, "c"),
        pr("2026-10-01T00:00:00Z", "b"),
        pr("2026-10-20T00:00:00Z", "a"),
      ]).map((r) => r.exerciseName),
    ).toEqual(["a", "b", "c"]);
  });

  it("clock time for the offline line, empty for a bad time", () => {
    expect(clockTime("2026-10-26T10:24:00")).toBe("10:24");
    expect(clockTime("nope")).toBe("");
  });
});
