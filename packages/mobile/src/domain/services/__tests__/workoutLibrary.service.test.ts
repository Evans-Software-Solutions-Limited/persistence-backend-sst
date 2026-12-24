import type { Workout } from "@/domain/models/workout";
import type { TodaysTrainingItem } from "@/domain/models/progress";
import {
  recentFirst,
  workoutLibrary,
  workoutLine,
} from "../workoutLibrary.service";

const w = (id: string, createdBy = "t1", extra: Partial<Workout> = {}) =>
  ({
    id,
    name: id,
    createdBy,
    estimatedDurationMinutes: 50,
    exercises: [{}, {}],
    ...extra,
  }) as unknown as Workout;
const row = (workoutId: string, sequenceIndex?: number) =>
  ({
    assignmentId: `a-${workoutId}`,
    workoutId,
    name: workoutId,
    estimatedDurationMinutes: 50,
    dueDate: sequenceIndex === undefined ? "2026-12-22" : null,
    assignedByType: "personal_trainer",
    ...(sequenceIndex === undefined ? {} : { sequenceIndex }),
  }) as TodaysTrainingItem;
const JORDAN = { trainerId: "t1", name: "Jordan Reid" };
const base = {
  mine: [],
  assigned: [],
  coaches: [JORDAN],
  plans: [],
  userId: "me",
};
const lines = (list: { workout: Workout; detail: string }[]) =>
  list.map((x) => `${x.workout.id}: ${x.detail}`);

describe("workoutLine", () => {
  it("gives exercises and minutes, and leaves out minutes it doesn't have", () => {
    expect(workoutLine(w("a"))).toBe("2 exercises · about 50 min");
    expect(
      workoutLine(
        w("a", "t1", {
          exercises: [{}] as never,
          estimatedDurationMinutes: 0,
        }),
      ),
    ).toBe("1 exercise");
  });
});

describe("workoutLibrary", () => {
  it("puts a programme's workouts first, in order, and names Next", () => {
    const lib = workoutLibrary({
      ...base,
      assigned: [w("extra"), w("second"), w("first")],
      plans: [
        {
          trainerId: "t1",
          programmeName: "Strength block",
          order: [row("first", 3), row("second", 4), row("first", 5)],
        },
      ],
    });
    expect(lines(lib.assigned)).toEqual([
      "first: Strength block · next",
      "second: Strength block",
      "extra: 2 exercises · about 50 min",
    ]);
    expect(lib.assignedFrom).toBe("from Jordan");
  });

  it("claims no programme or Next for dated rows", () => {
    const lib = workoutLibrary({
      ...base,
      assigned: [w("leg day")],
      plans: [
        { trainerId: "t1", programmeName: "Old plan", order: [row("leg day")] },
      ],
    });
    expect(lines(lib.assigned)).toEqual([
      "leg day: 2 exercises · about 50 min",
    ]);
  });

  it("keeps a workout the athlete set themselves in My workouts, once", () => {
    const lib = workoutLibrary({
      ...base,
      mine: [w("listed", "me")],
      assigned: [w("listed", "me"), w("older", "me"), w("coach")],
    });
    expect(lib.mine.map((x) => x.workout.id)).toEqual(["listed", "older"]);
    expect(lib.assigned.map((x) => x.workout.id)).toEqual(["coach"]);
  });

  it("names a coach only when everything assigned is theirs", () => {
    const from = (over: Partial<Parameters<typeof workoutLibrary>[0]>) =>
      workoutLibrary({ ...base, assigned: [w("a")], ...over }).assignedFrom;
    expect(from({})).toBe("from Jordan");
    // A past coach's workout is still in the library.
    expect(from({ assigned: [w("a"), w("b", "past-coach")] })).toBeNull();
    expect(
      from({ coaches: [JORDAN, { trainerId: "t2", name: "Ellie Ward" }] }),
    ).toBeNull();
    expect(from({ coaches: [{ trainerId: "t1", name: " " }] })).toBeNull();
    // Their programme can use a workout somebody else wrote.
    expect(
      from({
        assigned: [w("shared", "library")],
        plans: [
          {
            trainerId: "t1",
            programmeName: "Block",
            order: [row("shared", 0)],
          },
        ],
      }),
    ).toBe("from Jordan");
  });
});

describe("recentFirst", () => {
  const lib = workoutLibrary({
    ...base,
    mine: [w("mine-1", "me"), w("mine-2", "me")],
    assigned: [w("set-1"), w("set-2")],
  });
  const order = (used: [string, number][]) =>
    recentFirst(lib, new Map(used)).map((x) => x.workout.id);

  it("keeps Library's order when nothing is known", () => {
    expect(order([])).toEqual(["set-1", "set-2", "mine-1", "mine-2"]);
  });

  it("puts what was done last first, and the rest in Library's order", () => {
    expect(
      order([
        ["set-2", 10],
        ["mine-2", 20],
        ["gone", 30],
      ]),
    ).toEqual(["mine-2", "set-2", "set-1", "mine-1"]);
  });
});
