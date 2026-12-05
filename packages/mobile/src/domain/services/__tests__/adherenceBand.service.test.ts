import type { Last7Days, WeekCheckIn } from "@/domain/models/adherence";
import { bandRows } from "../adherence.service";

/**
 * PER-222 (C10m): the This week band's rows on iPhone — Training, Weekly
 * check-in, Forms, Calories — from the server's `last7Days`. Nothing is
 * recalculated; training and calories stay per area.
 */

// Local times, so the labels don't depend on the machine's time zone.
const at = (d: number, h: number, m = 0) =>
  new Date(2026, 10, d, h, m).toISOString();

const CHECK_IN: WeekCheckIn = {
  state: "done",
  formTitle: "Weekly check-in",
  sentAt: at(29, 9),
  dueAt: at(30, 9),
  submittedAt: at(29, 10, 14),
  late: false,
  reviewed: false,
};

const WEEK: Last7Days = {
  training: {
    from: "2026-11-24",
    to: "2026-11-30",
    target: 4,
    done: 3,
    label: "3 of 4 in the last 7 days",
    state: "met",
  },
  calories: {
    from: "2026-11-23",
    to: "2026-11-29",
    daysOnTarget: 5,
    daysCounted: 6,
    daysNotLogged: 0,
    perDay: [],
  },
  checkIn: CHECK_IN,
  forms: {
    outstanding: 1,
    newest: { title: "Progress review", sentAt: at(28, 9) },
  },
  nextWorkout: "Upper B",
  caloriesOnTrack: true,
};

const row = (w: Partial<Last7Days>, key: string) =>
  bandRows({ ...WEEK, ...w }).find((r) => r.key === key)!;

describe("bandRows (C10m)", () => {
  it("gives the four canvas rows in order, with the canvas copy", () => {
    expect(bandRows(WEEK)).toEqual([
      {
        key: "training",
        area: "Training",
        sub: "Next: Upper B",
        value: "3/4",
        status: { text: "On track", tone: "ok" },
      },
      {
        key: "check-in",
        area: "Weekly check-in",
        sub: "Sun 10:14",
        value: "Done",
        status: { text: "On time", tone: "ok" },
      },
      {
        key: "forms",
        area: "Forms",
        sub: "Progress review",
        value: "1",
        status: { text: "Outstanding", tone: "warn" },
      },
      {
        key: "calories",
        area: "Calories",
        sub: "Days within target",
        value: "5/6",
        status: { text: "On track", tone: "ok" },
      },
    ]);
  });

  it("an older server or cache keeps Training and Calories only, as before", () => {
    const old: Last7Days = { training: WEEK.training, calories: WEEK.calories };
    expect(bandRows(old)).toEqual([
      {
        key: "training",
        area: "Training",
        sub: "3 of 4 in the last 7 days",
        value: "3/4",
        status: { text: "On track", tone: "ok" },
      },
      {
        key: "calories",
        area: "Calories",
        sub: "Days within target",
        value: "5/6",
      },
    ]);
    // The server couldn't read the week: check-in and forms come back null.
    expect(
      bandRows({ ...WEEK, checkIn: null, forms: null }).map((r) => r.key),
    ).toEqual(["training", "calories"]);
  });

  it("untracked areas stay out", () => {
    expect(
      bandRows({ ...WEEK, training: null, calories: null }).map((r) => r.key),
    ).toEqual(["check-in", "forms"]);
  });

  it("weekly check-in: late, waiting, missed and none", () => {
    expect(row({ checkIn: { ...CHECK_IN, late: true } }, "check-in")).toEqual({
      key: "check-in",
      area: "Weekly check-in",
      sub: "Sun 10:14",
      value: "Done",
      status: { text: "Late", tone: "warn" },
    });
    // An answer with no submit time falls back to when it was sent.
    expect(
      row({ checkIn: { ...CHECK_IN, submittedAt: null } }, "check-in").sub,
    ).toBe("Sun 09:00");
    const waiting = {
      ...CHECK_IN,
      state: "waiting" as const,
      submittedAt: null,
    };
    expect(
      row({ checkIn: { ...waiting, dueAt: at(30, 18) } }, "check-in"),
    ).toMatchObject({
      value: "Sent",
      sub: "Due Mon 18:00",
      status: { text: "Not yet", tone: "idle" },
    });
    expect(row({ checkIn: { ...waiting, dueAt: null } }, "check-in").sub).toBe(
      "Sent Sun",
    );
    const missed = { ...waiting, state: "missed" as const };
    expect(row({ checkIn: missed }, "check-in")).toMatchObject({
      value: "Missed",
      sub: "Was due Mon 09:00",
      status: { text: "Overdue", tone: "warn" },
    });
    expect(row({ checkIn: { ...missed, dueAt: null } }, "check-in").sub).toBe(
      "Sent Sun",
    );
    expect(row({ checkIn: null }, "check-in")).toEqual({
      key: "check-in",
      area: "Weekly check-in",
      value: "–",
      sub: "None sent this week",
    });
  });

  it("forms: several outstanding, and none", () => {
    expect(
      row(
        {
          forms: {
            outstanding: 3,
            newest: { title: "Intake", sentAt: at(20, 9) },
          },
        },
        "forms",
      ),
    ).toMatchObject({ value: "3", sub: "Intake +2" });
    expect(row({ forms: { outstanding: 0, newest: null } }, "forms")).toEqual({
      key: "forms",
      area: "Forms",
      value: "0",
      status: { text: "All done", tone: "ok" },
      sub: "Nothing outstanding",
    });
  });

  it("calories: behind, and no verdict means no pill", () => {
    expect(row({ caloriesOnTrack: false }, "calories").status).toEqual({
      text: "Behind",
      tone: "warn",
    });
    expect(row({ caloriesOnTrack: null }, "calories")).not.toHaveProperty(
      "status",
    );
  });
});
