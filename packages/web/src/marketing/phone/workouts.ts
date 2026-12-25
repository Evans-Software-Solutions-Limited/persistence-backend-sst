import type { Person } from "./data";

/** Last time's reps and kg, then this time's. No kg yet is null. */
type SetRow = [number | null, number | null, number, number | null];

export interface Exercise {
  name:
    | "marketing:screen.benchPress"
    | "marketing:screen.barbellRow"
    | "marketing:screen.backSquat"
    | "marketing:screen.romanianDeadlift";
  /** The target, a number or a range. */
  reps: string;
  /** Rest in seconds. */
  rest: number;
  sets: SetRow[];
  /** How many sets are ticked off. */
  done: number;
  /** One phone: whose sets are open. */
  owner?: string;
}

interface Workout {
  named: "marketing:screen.upperB" | "marketing:screen.lowerA";
  time: string;
  exercises: Exercise[];
  /** Train Together: who is in, the phone's owner first. */
  seats?: Person[];
  host?: boolean;
  onePhone?: boolean;
}

const bench = (sets: SetRow[], done: number): Exercise => ({
  name: "marketing:screen.benchPress",
  reps: "5–8",
  rest: 120,
  sets,
  done,
});
const row = (sets: SetRow[], done: number): Exercise => ({
  name: "marketing:screen.barbellRow",
  reps: "10",
  rest: 90,
  sets,
  done,
});

const alexBench = bench(
  [
    [8, 90, 8, 92.5],
    [6, 92.5, 6, 95],
    [4, 95, 6, 95],
    [null, null, 5, 97.5],
  ],
  4,
);
const alexRow = row(
  [
    [10, 67.5, 10, 70],
    [10, 67.5, 10, 70],
    [9, 67.5, 10, null],
    [8, 67.5, 10, null],
  ],
  2,
);
/** The same exercise before the first set. */
const fresh = (exercise: Exercise): Exercise => ({
  ...exercise,
  done: 0,
  sets: exercise.sets.map(([lastReps, lastKg, reps]) => [
    lastReps,
    lastKg,
    lastReps ?? reps,
    null,
  ]),
});
const joBench = bench(
  [
    [8, 50, 8, 50],
    [8, 50, 8, 52.5],
    [7, 52.5, 7, 52.5],
    [6, 52.5, 7, 52.5],
  ],
  4,
);
const joRow = row(
  [
    [10, 40, 10, 42.5],
    [10, 40, 10, null],
    [10, 40, 10, null],
    [10, 40, 10, null],
  ],
  1,
);

const started: Omit<Workout, "time"> = {
  named: "marketing:screen.upperB",
  exercises: [fresh(alexBench), fresh(alexRow)],
  host: true,
};

/** Every workout in a picture. Everyone has their own numbers. */
export const WORKOUTS = {
  solo: {
    named: "marketing:screen.upperB",
    time: "31:12",
    exercises: [alexBench, alexRow],
  },
  alex: {
    named: "marketing:screen.upperB",
    time: "31:12",
    exercises: [alexBench, alexRow],
    seats: ["alex", "jo", "sam", "jade"],
    host: true,
  },
  jo: {
    named: "marketing:screen.upperB",
    time: "30:48",
    exercises: [joBench, joRow],
    seats: ["jo", "alex", "sam", "jade"],
  },
  sam: {
    named: "marketing:screen.upperB",
    time: "30:31",
    exercises: [
      bench(
        [
          [8, 70, 8, 72.5],
          [8, 70, 8, 72.5],
          [6, 75, 6, 75],
          [6, 75, 6, 77.5],
        ],
        4,
      ),
      row(
        [
          [10, 55, 10, 57.5],
          [10, 55, 10, 57.5],
          [10, 55, 10, 57.5],
          [9, 55, 10, null],
        ],
        3,
      ),
    ],
    seats: ["sam", "alex", "jo", "jade"],
  },
  jade: {
    named: "marketing:screen.upperB",
    time: "29:57",
    exercises: [
      bench(
        [
          [8, 40, 8, 42.5],
          [8, 40, 8, 42.5],
          [8, 40, 8, null],
          [7, 40, 8, null],
        ],
        2,
      ),
      row(
        [
          [10, 35, 10, null],
          [10, 35, 10, null],
          [10, 35, 10, null],
          [10, 35, 10, null],
        ],
        0,
      ),
    ],
    seats: ["jade", "alex", "jo", "sam"],
  },
  alexStart: { ...started, time: "00:00" },
  alexInvite: { ...started, time: "00:06", seats: ["alex"] },
  alexTwo: { ...started, time: "00:52", seats: ["alex", "jo"] },
  joTwo: {
    named: "marketing:screen.upperB",
    time: "00:09",
    exercises: [fresh(joBench), fresh(joRow)],
    seats: ["jo", "alex"],
  },
  onePhone: {
    named: "marketing:screen.lowerA",
    time: "18:40",
    exercises: [
      {
        name: "marketing:screen.backSquat",
        reps: "6",
        rest: 150,
        owner: "Jo",
        sets: [
          [6, 80, 6, 82.5],
          [6, 80, 6, 82.5],
          [6, 80, 6, null],
          [5, 80, 6, null],
        ],
        done: 2,
      },
      {
        name: "marketing:screen.romanianDeadlift",
        reps: "10",
        rest: 90,
        owner: "Jo",
        sets: [
          [10, 60, 10, null],
          [10, 60, 10, null],
          [9, 60, 10, null],
        ],
        done: 0,
      },
    ],
    seats: ["alex", "jo", "sam"],
    onePhone: true,
  },
} satisfies Record<string, Workout> as Record<
  | "solo"
  | "alex"
  | "jo"
  | "sam"
  | "jade"
  | "alexStart"
  | "alexInvite"
  | "alexTwo"
  | "joTwo"
  | "onePhone",
  Workout
>;
export type WorkoutName = keyof typeof WORKOUTS;
