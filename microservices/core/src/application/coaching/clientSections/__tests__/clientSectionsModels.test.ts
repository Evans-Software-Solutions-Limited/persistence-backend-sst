import { describe, expect, it } from "vitest";
import type { TrainingSession } from "@persistence/training-metrics";
import {
  coachChangesModel,
  habitsWeekModel,
  lastDays,
  lastSevenDays,
  notesTimelineModel,
  trainingWeekModel,
  windowDays,
} from "../clientSectionsModels";
import type { WindowRecord } from "../../../training/trainingReadRepository";

const TZ = "Europe/London";
const WINDOW = { from: "2026-11-16", to: "2026-11-22" };

function session(
  id: string,
  name: string,
  startedAt: string,
  sets: { reps: number | null; weightKg: number | null; done?: boolean }[],
  durationSeconds: number | null = 3000,
): TrainingSession {
  return {
    id,
    name,
    startedAt,
    completedAt: null,
    durationSeconds,
    exercises: [
      {
        exerciseId: "ex-1",
        name: "Squat",
        isSubstituted: false,
        primary: ["quadriceps"],
        secondary: [],
        sets: sets.map((s, i) => ({
          id: `${id}-${i}`,
          isCompleted: s.done ?? true,
          reps: s.reps,
          weightKg: s.weightKg,
        })),
      },
    ],
  };
}

function rec(
  achievedAt: string,
  sessionId: string | null,
  exerciseName = "Squat",
): WindowRecord {
  return {
    exerciseId: "ex-1",
    exerciseName,
    recordType: "3rm",
    value: 142.5,
    achievedAt,
    sessionId,
    setId: null,
  };
}

describe("lastSevenDays / windowDays", () => {
  it("covers today and the six days before, in the client's time zone", () => {
    // 23:30 UTC on the 21st is already the 22nd in Auckland.
    const now = new Date("2026-11-21T23:30:00Z");
    expect(lastSevenDays(now, TZ)).toEqual({
      from: "2026-11-15",
      to: "2026-11-21",
    });
    expect(lastSevenDays(now, "Pacific/Auckland")).toEqual({
      from: "2026-11-16",
      to: "2026-11-22",
    });
    expect(windowDays(WINDOW)).toEqual([
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
    ]);
  });
});

describe("trainingWeekModel", () => {
  const lowerA = {
    ...session("s-lower", "Lower A", "2026-11-17T07:00:00Z", [
      { reps: 3, weightKg: 142.5 },
      { reps: 5, weightKg: 100 },
      { reps: 5, weightKg: 100, done: false },
    ]),
    workoutId: "w-lower",
  };
  const upperA = session("s-upper", "Upper A", "2026-11-16T07:00:00Z", [
    { reps: 10, weightKg: null },
  ]);
  const before = session("s-old", "Old", "2026-11-10T07:00:00Z", [
    { reps: 1, weightKg: 1 },
  ]);

  it("builds the week strip, the sessions newest first and the totals", () => {
    const m = trainingWeekModel({
      window: WINDOW,
      timezone: TZ,
      sessions: [before, upperA, lowerA],
      records: [
        rec("2026-11-17T07:40:00Z", "s-lower", "Squat"),
        rec("2026-11-17T07:20:00Z", "s-lower", "Deadlift"),
        rec("2026-11-02T07:20:00Z", null, "Old record"),
      ],
      sessionsTarget: 4,
      asOf: "2026-11-22T12:00:00.000Z",
    });
    expect(m.days).toHaveLength(7);
    expect(m.days[0]).toEqual({
      date: "2026-11-16",
      sessions: [{ id: "s-upper", name: "Upper A" }],
      record: null,
    });
    // The day's earliest record leads the strip.
    expect(m.days[1]).toEqual({
      date: "2026-11-17",
      sessions: [{ id: "s-lower", name: "Lower A" }],
      record: { exerciseName: "Deadlift", recordType: "3rm", value: 142.5 },
    });
    expect(m.days[2]!.sessions).toEqual([]);
    expect(m.sessions.map((s) => s.id)).toEqual(["s-lower", "s-upper"]);
    expect(m.sessions[0]).toMatchObject({
      name: "Lower A",
      date: "2026-11-17",
      durationSeconds: 3000,
      volumeKg: 927.5,
      sets: 2,
      record: true,
      // PER-191: the workout it ran.
      workoutId: "w-lower",
    });
    // A session with no workout (or an older read) carries null.
    expect(m.sessions[1]).toMatchObject({
      record: false,
      volumeKg: 0,
      workoutId: null,
    });
    expect(m.totals).toEqual({
      workouts: 2,
      durationSeconds: 6000,
      volumeKg: 927.5,
      sets: 3,
    });
    expect(m.prs).toBe(2);
    expect(m).toMatchObject({
      from: "2026-11-16",
      to: "2026-11-22",
      timezone: TZ,
      sessionsTarget: 4,
      asOf: "2026-11-22T12:00:00.000Z",
    });
  });

  it("answers an empty week with zeros and no target", () => {
    const m = trainingWeekModel({
      window: WINDOW,
      timezone: TZ,
      sessions: [],
      records: [],
      sessionsTarget: null,
      asOf: "x",
    });
    expect(m.days.every((d) => d.sessions.length === 0 && !d.record)).toBe(
      true,
    );
    expect(m.sessions).toEqual([]);
    expect(m.totals).toEqual({
      workouts: 0,
      durationSeconds: 0,
      volumeKg: 0,
      sets: 0,
    });
    expect(m.prs).toBe(0);
    expect(m.sessionsTarget).toBeNull();
  });
});

describe("habitsWeekModel", () => {
  it("counts the days each habit was done and leaves calories out", () => {
    const m = habitsWeekModel({
      window: WINDOW,
      configs: [
        {
          goalId: "g-steps",
          category: "steps",
          label: "Steps",
          targetValue: "8000",
          unit: "steps",
        },
        {
          goalId: "g-cal",
          category: "calories",
          label: "Calories",
          targetValue: "2500",
          unit: "kcal",
        },
        {
          goalId: "g-x",
          category: null,
          label: "  ",
          targetValue: null,
          unit: null,
        },
        {
          goalId: "g-bad",
          category: "water",
          label: "Water",
          targetValue: "lots",
          unit: "l",
        },
      ],
      completions: [
        { goalId: "g-steps", day: "2026-11-16" },
        { goalId: "g-steps", day: "2026-11-16" },
        { goalId: "g-steps", day: new Date("2026-11-18T00:00:00Z") },
        { goalId: "g-steps", day: "2026-11-01" },
        { goalId: "g-cal", day: "2026-11-17" },
      ],
      asOf: "now",
    });
    expect(m.habits.map((h) => h.goalId)).toEqual(["g-steps", "g-x", "g-bad"]);
    expect(m.habits[0]).toEqual({
      goalId: "g-steps",
      category: "steps",
      label: "Steps",
      targetValue: 8000,
      unit: "steps",
      period: "daily",
      setByYou: false,
      daysDone: 2,
      days: [true, false, true, false, false, false, false],
    });
    expect(m.habits[1]).toMatchObject({
      category: "",
      label: "Habit",
      targetValue: null,
      unit: "",
      daysDone: 0,
    });
    expect(m.habits[2]!.targetValue).toBeNull();
    expect(m).toMatchObject({ from: WINDOW.from, to: WINDOW.to, asOf: "now" });
  });
});

describe("coachChangesModel", () => {
  it("lists changes newest first, capped, with a swap's old workout", () => {
    const m = coachChangesModel({
      rows: [
        {
          kind: "programme_added",
          at: new Date("2026-11-10T10:00:00Z"),
          name: "Mobility",
        },
        {
          kind: "workout_swapped",
          at: "2026-11-12T10:00:00Z",
          name: "Split squats",
          fromName: "Lunges",
        },
        {
          kind: "workout_added",
          at: "2026-11-11T10:00:00Z",
          name: null,
          fromName: "ignored",
        },
        { kind: "workout_swapped", at: "2026-11-01T10:00:00Z", name: "A" },
        { kind: "workout_removed", at: "2026-10-01T10:00:00Z", name: "Old" },
      ],
      limit: 4,
      asOf: "now",
    });
    expect(m.changes).toEqual([
      {
        kind: "workout_swapped",
        at: "2026-11-12T10:00:00.000Z",
        name: "Split squats",
        fromName: "Lunges",
      },
      {
        kind: "workout_added",
        at: "2026-11-11T10:00:00.000Z",
        name: null,
        fromName: null,
      },
      {
        kind: "programme_added",
        at: "2026-11-10T10:00:00.000Z",
        name: "Mobility",
        fromName: null,
      },
      {
        kind: "workout_swapped",
        at: "2026-11-01T10:00:00.000Z",
        name: "A",
        fromName: null,
      },
    ]);
    expect(m.asOf).toBe("now");
  });
});

describe("PER-218 additions", () => {
  it("lastDays gives the last n local days, today included", () => {
    const now = new Date("2026-11-22T12:00:00Z");
    expect(lastDays(now, TZ, 28)).toEqual({
      from: "2026-10-26",
      to: "2026-11-22",
    });
    expect(lastDays(now, TZ, 7)).toEqual(lastSevenDays(now, TZ));
    expect(windowDays(lastDays(now, TZ, 28))).toHaveLength(28);
  });

  it("habitsWeekModel scores a count (Gym) habit from completed sessions, not completions", () => {
    const m = habitsWeekModel({
      window: WINDOW,
      configs: [
        {
          goalId: "gym",
          category: "gym",
          label: "Gym",
          targetValue: 3,
          unit: "x",
          period: "weekly",
          completionRule: "count",
        },
      ],
      // A stray completion row on a Gym goal is not what counts.
      completions: [{ goalId: "gym", day: "2026-11-16" }],
      gymSessions: [
        new Date("2026-11-17T09:00:00Z"),
        new Date("2026-11-17T18:00:00Z"),
        new Date("2026-11-22T23:30:00Z"),
        new Date("2026-11-23T00:30:00Z"), // after the window (UTC)
      ],
      asOf: "now",
    });
    expect(m.habits[0]!.days).toEqual([
      false,
      true,
      false,
      false,
      false,
      false,
      true,
    ]);
    expect(m.habits[0]!.daysDone).toBe(2);
    // Two sessions on 17 Nov count twice.
    expect(m.habits[0]!.sessions).toEqual([0, 2, 0, 0, 0, 0, 1]);
  });

  it("habitsWeekModel says which habits the calling coach set, and a weekly period", () => {
    const m = habitsWeekModel({
      window: WINDOW,
      configs: [
        {
          goalId: "mine",
          category: "steps",
          label: "Steps",
          targetValue: 8000,
          unit: "steps",
          period: "daily",
          assignedByUserId: "coach-a",
        },
        {
          goalId: "theirs",
          category: "gym",
          label: "Gym",
          targetValue: 3,
          unit: "x",
          period: "weekly",
          assignedByUserId: "coach-b",
        },
        {
          goalId: "self",
          category: "water",
          label: "Water",
          targetValue: 3,
          unit: "l",
          assignedByUserId: null,
        },
      ],
      completions: [],
      asOf: "now",
      trainerId: "coach-a",
    });
    expect(m.habits.map((h) => [h.goalId, h.setByYou, h.period])).toEqual([
      ["mine", true, "daily"],
      ["theirs", false, "weekly"],
      ["self", false, "daily"],
    ]);
    // Without a caller nothing is "set by you".
    const anon = habitsWeekModel({
      window: WINDOW,
      configs: [
        {
          goalId: "x",
          category: "steps",
          label: "Steps",
          targetValue: 1,
          unit: "",
          assignedByUserId: null,
        },
      ],
      completions: [],
      asOf: "now",
    });
    expect(anon.habits[0]!.setByYou).toBe(false);
  });

  it("notesTimelineModel merges notes, briefs and sessions newest first, capped", () => {
    const m = notesTimelineModel({
      notes: [
        { id: "n1", content: " Left knee ", createdAt: "2026-10-14T09:00:00Z" },
        { id: "n2", content: "   ", createdAt: "2026-10-15T09:00:00Z" },
      ],
      briefs: [
        {
          id: "b1",
          payload: { message: "Week 6 focus" },
          createdAt: new Date("2026-10-20T09:00:00Z"),
        },
        { id: "b2", payload: {}, createdAt: "2026-10-22T09:00:00Z" },
        {
          id: "b3",
          payload: { message: 4 },
          createdAt: "2026-10-22T09:00:00Z",
        },
      ],
      sessions: [
        {
          id: "s1",
          startsAt: "2026-10-21T07:00:00Z",
          location: "Studio A",
          workoutName: "Lower A",
          notes: "great depth",
        },
        {
          id: "s2",
          startsAt: "2026-10-23T07:00:00Z",
          location: null,
          workoutName: " ",
          notes: "Video check-in",
        },
        {
          id: "s3",
          startsAt: "2026-10-24T07:00:00Z",
          location: "Gym",
          workoutName: null,
          notes: null,
        },
      ],
      limit: 3,
      asOf: "now",
    });
    expect(m.entries).toEqual([
      {
        id: "s2",
        kind: "session",
        at: "2026-10-23T07:00:00.000Z",
        text: "Video check-in",
      },
      {
        id: "s1",
        kind: "session",
        at: "2026-10-21T07:00:00.000Z",
        text: "Studio A · Lower A · great depth",
      },
      {
        id: "b1",
        kind: "brief",
        at: "2026-10-20T09:00:00.000Z",
        text: "Week 6 focus",
      },
    ]);
    expect(m.asOf).toBe("now");
  });
});
