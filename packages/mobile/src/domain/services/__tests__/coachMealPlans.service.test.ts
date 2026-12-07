import {
  asNutritionTarget,
  assignmentStatus,
  calorieLine,
  clientsPill,
  ASSIGNED,
  firstName,
  kcalText,
  librarySubline,
  loggedThisWeek,
  macroLine,
  planDayNames,
  plannedLine,
  sentAgo,
  targetSetBy,
} from "../coachMealPlans.service";
import { emptyPlanMeal, newDraftPlan } from "../nutritionPlans.service";

describe("coach meal plans copy (PER-135)", () => {
  it("numbers and plan lines", () => {
    expect(kcalText(2476.4)).toBe("2,476");
    expect(macroLine({ proteinG: 186.2, carbsG: 294, fatG: 62.6 })).toBe(
      "186P 294C 63F",
    );
    const one = newDraftPlan({
      id: "p",
      ownerId: "c",
      name: "Cut",
      now: "x",
      meals: [emptyPlanMeal("m", "Meal 1", "breakfast", 0)],
    });
    expect(librarySubline(one)).toBe("1 meal · 0P 0C 0F");
    expect(plannedLine({ ...one, meals: [] })).toBe("0 meals · 0 planned");
  });

  it("status of each plan with the client", () => {
    const base = {
      status: "added" as const,
      seenRevision: 1,
      sentAt: "2026-11-24T09:00:00",
      usedDays: 9,
    };
    expect(assignmentStatus(base, "Sam")).toEqual({
      text: "In Sam’s plans · used 9 days",
      tone: "done",
    });
    expect(assignmentStatus({ ...base, usedDays: 1 }, "Sam").text).toBe(
      "In Sam’s plans · used 1 day",
    );
    expect(assignmentStatus({ ...base, usedDays: 0 }, "Sam").text).toBe(
      "In Sam’s plans",
    );
    expect(assignmentStatus({ ...base, status: "dismissed" }, "Sam")).toEqual({
      text: "Sam chose Not now",
      tone: "paused",
    });
    // PER-191 (C3.2b): a sent plan says when, and whether it was opened.
    const now = new Date("2026-11-26T12:00:00");
    const sent = { ...base, status: "sent" as const, openedAt: null };
    expect(assignmentStatus(sent, "Sam", now)).toEqual({
      text: "Sent 2 days ago · not opened",
      tone: "waiting",
    });
    expect(
      assignmentStatus(
        { ...sent, openedAt: "2026-11-25T08:00:00Z" },
        "Sam",
        now,
      ).text,
    ).toBe("Sent 2 days ago · opened");
    // An older server sends no openedAt: just when.
    expect(
      assignmentStatus({ ...base, status: "sent" as const }, "Sam", now).text,
    ).toBe("Sent 2 days ago");
    expect(
      assignmentStatus(
        { status: "sent" as const, usedDays: 0, openedAt: null },
        "Sam",
        now,
      ).text,
    ).toBe("Sent · not opened");
    // The plan editor keeps its Assigned line.
    expect(ASSIGNED).toBe("Assigned");
  });

  it("PER-191: sentAgo words the day it was sent", () => {
    const now = new Date("2026-11-26T12:00:00");
    expect(sentAgo("2026-11-26T08:00:00", now)).toBe("Sent today");
    expect(sentAgo("2026-11-25T23:00:00", now)).toBe("Sent yesterday");
    expect(sentAgo("2026-11-20T09:00:00", now)).toBe("Sent 6 days ago");
    // A clock that ran ahead never reads in the future.
    expect(sentAgo("2026-11-27T09:00:00", now)).toBe("Sent today");
    expect(sentAgo("garbage", now)).toBe("Sent");
    expect(sentAgo(new Date().toISOString())).toBe("Sent today");
  });

  it("PER-191: planDayNames maps each day to the plan eaten from", () => {
    const plan = (name: string) => ({ name }) as never;
    expect(
      planDayNames([
        {
          plan: plan("Training day"),
          daysThisWeek: ["2026-11-23", "2026-11-24"],
        },
        { plan: plan("Rest day"), daysThisWeek: ["2026-11-24"] },
        { plan: plan("Old"), daysThisWeek: undefined },
      ]),
    ).toEqual({
      "2026-11-23": "Training day",
      "2026-11-24": "Training day, Rest day",
    });
    expect(planDayNames([{ plan: plan("x"), daysThisWeek: [] }])).toEqual({});
    // An older server: no column.
    expect(planDayNames([{ plan: plan("x") }])).toBeNull();
    expect(planDayNames([])).toBeNull();
  });

  it("usage, adherence, who set the target, names", () => {
    expect(
      loggedThisWeek([{ loggedThisWeek: 12 }, { loggedThisWeek: 7 }] as never),
    ).toBe(19);
    expect(calorieLine(null)).toBeNull();
    expect(
      calorieLine({ daysOnTarget: 0, daysCounted: 0, daysNotLogged: 0 }),
    ).toBeNull();
    expect(
      calorieLine({ daysOnTarget: 1, daysCounted: 1, daysNotLogged: 0 }),
    ).toBe("1 of 1 day on target");
    expect(
      calorieLine({ daysOnTarget: 5, daysCounted: 7, daysNotLogged: 1 }),
    ).toBe("5 of 7 days on target · 1 not logged");
    expect(targetSetBy("me", "me", "c", "Sam")).toBe("Set by you");
    expect(targetSetBy(null, "me", "c", "Sam")).toBe("Sam’s own target");
    expect(targetSetBy("c", "me", "c", "Sam")).toBe("Sam’s own target");
    expect(targetSetBy("x", "me", "c", "Sam")).toBe("Set by another coach");
    expect(firstName("Sam Patel")).toBe("Sam");
    expect(firstName(null)).toBe("your client");
    expect(asNutritionTarget(null, "c")).toBeNull();
    expect(
      asNutritionTarget(
        {
          dailyKcal: 2500,
          proteinG: 180,
          carbsG: 300,
          fatG: 70,
          setByUserId: null,
        },
        "c",
      ),
    ).toMatchObject({ userId: "c", dailyKcal: 2500, fatG: 70 });
  });

  it("PER-197: the library row's client pill", () => {
    expect(clientsPill(3)).toEqual({ text: "With 3 clients", sent: true });
    expect(clientsPill(1)).toEqual({ text: "With 1 client", sent: true });
    expect(clientsPill(0)).toEqual({ text: "Not sent yet", sent: false });
    expect(clientsPill(undefined)).toEqual({
      text: "Not sent yet",
      sent: false,
    });
  });
});
