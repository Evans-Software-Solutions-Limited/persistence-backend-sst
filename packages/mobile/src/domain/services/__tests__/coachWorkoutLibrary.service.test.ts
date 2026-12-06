import type { Workout, WorkoutExercise } from "@/domain/models/workout";
import {
  exerciseSetCount,
  workoutLibraryLine,
  workoutSetCount,
} from "@/domain/services/coachWorkoutLibrary.service";

const ex = (over: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id: "we",
  exerciseId: "e",
  sortOrder: 0,
  supersetGroup: null,
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 10,
  targetDurationSeconds: null,
  restSeconds: null,
  notes: null,
  exercise: null,
  ...over,
});

const workout = (over: Partial<Workout> = {}): Workout => ({
  id: "w",
  name: "Upper A",
  description: null,
  createdBy: "coach",
  visibility: "private",
  estimatedDurationMinutes: 60,
  showInOwnerLibrary: true,
  exercises: [],
  createdAt: "2026-10-20T00:00:00Z",
  updatedAt: "2026-10-20T00:00:00Z",
  ...over,
});

describe("exerciseSetCount", () => {
  it("counts the per-set list when present, over targetSets", () => {
    expect(
      exerciseSetCount(
        ex({ targetSets: 3, setTargets: [{ reps: 8 }, { reps: 6 }] }),
      ),
    ).toBe(2);
  });
  it("falls back to targetSets, and to 0 for a timed exercise", () => {
    expect(exerciseSetCount(ex({ targetSets: 4 }))).toBe(4);
    expect(exerciseSetCount(ex({ targetSets: null }))).toBe(0);
  });
});

describe("workoutLibraryLine", () => {
  it("reads like the canvas list: exercises · sets", () => {
    const w = workout({
      exercises: [
        ex({
          setTargets: [{ reps: 8 }, { reps: 6 }, { reps: 6 }, { reps: 6 }],
        }),
        ex({ targetSets: 3 }),
      ],
    });
    expect(workoutSetCount(w)).toBe(7);
    expect(workoutLibraryLine(w)).toBe("2 exercises · 7 sets");
  });

  it("uses the singular, and leaves sets out when there are none", () => {
    expect(
      workoutLibraryLine(workout({ exercises: [ex({ targetSets: 1 })] })),
    ).toBe("1 exercise · 1 set");
    expect(
      workoutLibraryLine(workout({ exercises: [ex({ targetSets: null })] })),
    ).toBe("1 exercise");
    expect(workoutLibraryLine(workout())).toBe("0 exercises");
  });

  it("marks a workout hidden from the coach's own workouts", () => {
    expect(
      workoutLibraryLine(
        workout({
          showInOwnerLibrary: false,
          exercises: [ex({ targetSets: 1 })],
        }),
      ),
    ).toBe("1 exercise · 1 set · Hidden from my workouts");
  });
});
