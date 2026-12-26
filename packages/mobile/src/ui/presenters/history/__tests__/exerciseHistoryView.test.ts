import { setCurrentLanguage } from "@persistence/i18n";
import type {
  ExerciseHistoryPoint,
  ExerciseHistorySet,
} from "@/domain/models/exerciseHistory";
import {
  columnUnit,
  exerciseFacts,
  exerciseHistoryView,
  exerciseMetrics,
  exerciseWorkoutView,
  firstMetric,
} from "../exerciseHistoryView";

const NOW = new Date(2026, 11, 25, 9);
const point = (
  day: string,
  over: Partial<ExerciseHistoryPoint> = {},
): ExerciseHistoryPoint => ({
  sessionId: day,
  startedAt: `${day}T12:00:00.000Z`,
  day,
  weightKg: null,
  reps: null,
  estimatedOneRepMaxKg: null,
  volumeKg: null,
  bestDistanceMeters: null,
  distanceMeters: null,
  durationSeconds: null,
  ...over,
});
const set = (over: Partial<ExerciseHistorySet>): ExerciseHistorySet => ({
  id: "s",
  weightKg: null,
  reps: null,
  estimatedOneRepMaxKg: null,
  volumeKg: null,
  durationSeconds: null,
  distanceMeters: null,
  ...over,
});
const LIFTS = ["weight", "reps", "estimate", "volume"] as const;

afterEach(() => setCurrentLanguage("en"));

describe("which metrics an exercise shows", () => {
  const day = "2026-12-01";
  it("is lifts, or distance and time for cardio and timed work", () => {
    const timed = [point(day, { durationSeconds: 60 })];
    const lifted = [point(day, { reps: 5, durationSeconds: 60 })];
    expect(exerciseMetrics(null, [], [])).toEqual(LIFTS);
    expect(exerciseMetrics("strength", lifted, [])).toEqual(LIFTS);
    expect(exerciseMetrics("strength", timed, [])).toEqual([
      "distance",
      "time",
    ]);
    expect(exerciseMetrics("cardio", [], [])).toEqual(["distance", "time"]);
  });

  it("never hides what was logged behind the category", () => {
    const old = set({ reps: 10, weightKg: 20 });
    const run = set({ distanceMeters: 5000, durationSeconds: 1500 });
    // Cardio from before it had distance and time.
    expect(exerciseMetrics("cardio", [], [old])).toEqual(LIFTS);
    expect(exerciseMetrics("cardio", [], [run, old])).toEqual([
      "distance",
      "time",
      "reps",
      "weight",
    ]);
    // Older than the chart's 12 months: only the sets know.
    expect(
      exerciseMetrics("strength", [], [set({ durationSeconds: 60 })]),
    ).toEqual(["distance", "time"]);
  });

  it("shows a jump's reps and its best distance in cm or inches", () => {
    const jump = set({ reps: 5, distanceMeters: 2.4 });
    const metrics = exerciseMetrics("plyometric", [], [jump]);
    expect(metrics).toEqual(["reps", "jump"]);
    expect(exerciseMetrics("plyometric", [], [set({ reps: 5 })])).toEqual(
      LIFTS,
    );
    const row = exerciseWorkoutView(
      { id: "w", name: "Jumps", startedAt: day, day, sets: [jump] },
      metrics,
      "kg",
    ).rows[0]!;
    expect(row.accessibilityLabel).toBe("Set 1, 5 reps, Distance 240 cm");
    const { summary } = exerciseHistoryView(
      [point("2026-12-20", { bestDistanceMeters: 2.54, distanceMeters: 9 })],
      { metric: "jump", weightUnit: "lb", range: "3m", now: NOW },
    );
    expect(summary).toMatchObject({ value: "100", unit: "in" });
    expect(
      exerciseFacts(
        {
          workouts: 1,
          longestDistanceMeters: 2.4,
          longestDurationSeconds: null,
          performance: null,
          points: [],
        },
        metrics,
        "kg",
      ).map((f) => f.value),
    ).toEqual(["240 cm", "1"]);
  });

  it("opens on the first with anything to draw", () => {
    expect(firstMetric(LIFTS, [point("2026-12-01", { reps: 12 })])).toBe(
      "reps",
    );
    expect(firstMetric(LIFTS, [])).toBe("weight");
  });
});

describe("exerciseHistoryView", () => {
  const points = [
    point("2026-10-10", {
      weightKg: 100,
      reps: 5,
      estimatedOneRepMaxKg: 116.67,
      volumeKg: 1500,
    }),
    point("2026-12-20", {
      weightKg: 105,
      reps: 8,
      estimatedOneRepMaxKg: 122.5,
      volumeKg: 1000,
    }),
    point("2026-12-20", { weightKg: 61.25, reps: 10, volumeKg: 500 }),
  ];
  const view = (metric: Parameters<typeof exerciseHistoryView>[1]["metric"]) =>
    exerciseHistoryView(points, {
      metric,
      weightUnit: "kg",
      range: "3m",
      now: NOW,
    });

  it("changes the headline and the chart with the metric", () => {
    expect(view("weight").summary).toMatchObject({
      value: "105",
      unit: "kg",
      change: { text: "+5.0 kg since 10 Oct", tone: "neutral" },
    });
    expect(view("reps").summary).toMatchObject({ value: "10", unit: "reps" });
    expect(view("estimate").summary.value).toBe("122.5");
    expect(view("volume").summary).toMatchObject({
      value: "1,500",
      change: { text: "No change since 10 Oct" },
    });
    expect(view("reps").chart!.points!.map((p) => p.value)).toEqual([5, 10]);
  });

  it("draws one point a day: the best lift, the day's whole volume", () => {
    expect(view("weight").chart!.points!.map((p) => p.value)).toEqual([
      100, 105,
    ]);
    expect(view("volume").chart!.points!.map((p) => p.value)).toEqual([
      1500, 1500,
    ]);
  });

  it("never labels the reps axis with half a rep", () => {
    const { chart } = exerciseHistoryView(
      [point("2026-12-01", { reps: 3 }), point("2026-12-20", { reps: 12 })],
      { metric: "reps", weightUnit: "kg", range: "3m", now: NOW },
    );
    expect(chart!.domain.ticks.length).toBeGreaterThan(1);
    expect(chart!.domain.ticks.every(Number.isInteger)).toBe(true);
  });

  it("draws in pounds and miles for lb", () => {
    const lb = exerciseHistoryView(
      [point("2026-12-20", { weightKg: 100, distanceMeters: 1609.344 })],
      { metric: "weight", weightUnit: "lb", range: "3m", now: NOW },
    );
    expect(lb.summary).toMatchObject({ value: "220.5", unit: "lb" });
    const mi = exerciseHistoryView(
      [point("2026-12-20", { distanceMeters: 1609.344 })],
      { metric: "distance", weightUnit: "lb", range: "3m", now: NOW },
    );
    expect(mi.summary).toMatchObject({ value: "1", unit: "mi" });
  });

  it("says when nothing was done in the range, and has no chart with no data", () => {
    const old = exerciseHistoryView([point("2026-03-01", { reps: 5 })], {
      metric: "reps",
      weightUnit: "kg",
      range: "1m",
      now: NOW,
    });
    expect(old.chart!.emptyInRange).toBe(true);
    expect(old.summary.value).toBeNull();
    expect(old.chart!.accessibilityLabel).toContain("nothing logged");
    expect(view("time").chart).toBeNull();
  });

  it("shows time in minutes", () => {
    const { summary } = exerciseHistoryView(
      [point("2026-12-20", { durationSeconds: 1530 })],
      { metric: "time", weightUnit: "kg", range: "3m", now: NOW },
    );
    expect(summary).toMatchObject({ value: "25.5", unit: "min" });
  });
});

describe("exerciseFacts", () => {
  const source = { weightKg: 120, reps: 6, completedAt: "2026-09-01" };
  const overview = {
    workouts: 12,
    longestDistanceMeters: null,
    longestDurationSeconds: null,
    performance: {
      estimatedOneRepMax: { estimateKg: 144, source },
      estimatedTenRepMax: null,
      tenRepMax: null,
      heaviestSet: { weightKg: 130, source },
      bestSetVolume: { volumeKg: 720, source },
      lifetimeVolumeKg: 720,
    },
    points: [],
  };

  it("gives a lift's bests in the chosen unit", () => {
    const values = (unit: "kg" | "lb") =>
      exerciseFacts(overview, LIFTS, unit).map((f) => [f.label, f.value]);
    expect(values("kg")).toEqual([
      ["Heaviest weight", "130 kg"],
      ["Best estimated 1 rep max", "144.0 kg"],
      ["Best set", "120 kg × 6"],
      ["Workouts", "12"],
    ]);
    expect(values("lb")[2]![1]).toBe("264.6 lb × 6");
  });

  it("gives cardio its distance and time", () => {
    const facts = exerciseFacts(
      {
        ...overview,
        performance: null,
        longestDistanceMeters: 10_000,
        longestDurationSeconds: 3725,
      },
      ["distance", "time"],
      "kg",
    );
    expect(facts.map((f) => f.value)).toEqual(["10.00 km", "1:02:05", "12"]);
  });

  it("leaves out the bests there aren't", () => {
    const none = { ...overview, performance: null };
    expect(exerciseFacts(none, LIFTS, "kg").map((f) => f.key)).toEqual([
      "workouts",
    ]);
    expect(
      exerciseFacts(none, ["distance", "time"], "kg").map((f) => f.key),
    ).toEqual(["workouts"]);
  });
});

describe("exerciseWorkoutView", () => {
  const workout = {
    id: "w",
    name: "Push",
    startedAt: "2026-12-20T12:00:00.000Z",
    day: "2026-12-20",
    sets: [
      set({
        id: "a",
        weightKg: 61.25,
        reps: 5,
        estimatedOneRepMaxKg: 71.4583,
        volumeKg: 1306.25,
      }),
      set({ id: "b", reps: 12 }),
    ],
  };

  it("lists each set, a dash where it has no value", () => {
    const v = exerciseWorkoutView(workout, LIFTS, "kg");
    expect([v.name, v.date]).toEqual(["Push", "20 Dec 2026"]);
    expect(v.rows.map((r) => r.cells.map((c) => c.short))).toEqual([
      ["61.25", "5", "71.5", "1,306"],
      ["–", "12", "–", "–"],
    ]);
    expect(v.rows[1]!.accessibilityLabel).toBe("Set 2, 12 reps");
  });

  it("reads in German, and names a workout that has no name", () => {
    setCurrentLanguage("de");
    const v = exerciseWorkoutView({ ...workout, name: null }, LIFTS, "kg");
    expect(v.name).toBe("Workout");
    expect(v.rows[0]!.accessibilityLabel).toMatch(/^Satz 1, Gewicht 61,25 kg/);
  });

  it("shows a cardio set's distance and time", () => {
    const v = exerciseWorkoutView(
      {
        ...workout,
        sets: [set({ distanceMeters: 5250, durationSeconds: 1500 })],
      },
      ["distance", "time"],
      "kg",
    );
    expect(v.rows[0]!.cells.map((c) => c.short)).toEqual(["5.25", "25:00"]);
  });

  it("puts a unit under the columns that need one", () => {
    expect(
      ([...LIFTS, "distance", "time"] as const).map((m) => columnUnit(m, "lb")),
    ).toEqual(["lb", null, "lb", "lb", "mi", null]);
  });
});
