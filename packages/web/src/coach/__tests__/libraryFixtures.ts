import { vi } from "vitest";
import type { LibraryApi } from "../library/api";
import type {
  CoachWorkout,
  LibraryExercise,
  ProgramAssignmentEntry,
  ProgramDetail,
  ProgramSummary,
  WorkoutExercise,
} from "../library/types";

/** PER-152 fixtures: Ellie's programmes and workouts from the C12 boards. */

export const SAM = "22222222-2222-4222-8222-222222222222";

export function exercise(
  over: Partial<WorkoutExercise> & { name?: string } = {},
): WorkoutExercise {
  const { name = "Bench press", ...rest } = over;
  return {
    id: `we-${name}`,
    exerciseId: `ex-${name}`,
    sortOrder: 0,
    supersetGroup: null,
    targetSets: 4,
    targetRepsMin: 6,
    targetRepsMax: 8,
    targetDurationSeconds: null,
    restSeconds: 150,
    notes: null,
    setTargets: [{ reps: 8 }, { reps: 6 }, { reps: 6 }, { reps: 6 }],
    exercise: {
      id: `ex-${name}`,
      name,
      category: "strength",
      difficultyLevel: "beginner",
    },
    ...rest,
  };
}

export function workout(over: Partial<CoachWorkout> = {}): CoachWorkout {
  return {
    id: "w-upper-a",
    name: "Upper A",
    description: null,
    createdBy: "coach-1",
    visibility: "private",
    estimatedDurationMinutes: 60,
    showInOwnerLibrary: true,
    exercises: [
      exercise(),
      exercise({
        name: "Barbell row",
        sortOrder: 1,
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 10,
        restSeconds: 120,
        setTargets: [{ reps: 10 }, { reps: 8 }, { reps: 8 }],
      }),
    ],
    createdAt: "2026-10-01T09:00:00.000Z",
    updatedAt: "2026-10-20T09:00:00.000Z",
    ...over,
  };
}

export const WORKOUTS: CoachWorkout[] = [
  workout(),
  workout({
    id: "w-lower-a",
    name: "Lower A",
    estimatedDurationMinutes: 55,
    exercises: [exercise({ name: "Back squat" })],
  }),
  workout({
    id: "w-mobility",
    name: "Mobility reset",
    showInOwnerLibrary: false,
    estimatedDurationMinutes: null,
    exercises: [
      exercise({
        name: "Hip opener",
        setTargets: undefined,
        targetSets: 2,
        targetRepsMin: 8,
        targetRepsMax: 12,
      }),
    ],
    updatedAt: "2025-09-14T09:00:00.000Z",
  }),
];

export function summary(over: Partial<ProgramSummary> = {}): ProgramSummary {
  return {
    id: "prog-lean",
    name: "Lean bulk · Upper / Lower",
    description: "Four days a week, upper and lower split.",
    durationWeeks: 12,
    daysPerWeek: 4,
    workoutCount: 2,
    activeClientCount: 2,
    createdAt: "2026-09-01T09:00:00.000Z",
    updatedAt: "2026-10-20T09:00:00.000Z",
    ...over,
  };
}

export function assignment(
  over: Partial<ProgramAssignmentEntry> = {},
): ProgramAssignmentEntry {
  return {
    id: "pa-sam",
    clientId: SAM,
    clientName: "Sam Patel",
    clientInitials: "SP",
    avatarUrl: null,
    startDate: "2026-09-01",
    endDate: null,
    status: "started",
    currentWeek: 6,
    scheduleMode: "sequence",
    nextAssignmentId: "wa-22",
    weekOfProgramme: { week: 6, of: 12 },
    next: {
      workoutId: "w-lower-a",
      workoutName: "Lower A",
      number: 22,
      of: 48,
    },
    ...over,
  };
}

export function detail(over: Partial<ProgramDetail> = {}): ProgramDetail {
  return {
    ...summary(),
    workouts: [
      {
        id: "pw-1",
        workoutId: "w-upper-a",
        position: 0,
        name: "Upper A",
        estimatedDurationMinutes: 60,
      },
      {
        id: "pw-2",
        workoutId: "w-lower-a",
        position: 1,
        name: "Lower A",
        estimatedDurationMinutes: 55,
      },
    ],
    assignments: [
      assignment(),
      assignment({
        id: "pa-priya",
        clientId: "client-priya",
        clientName: "Priya Shah",
        clientInitials: "PS",
        next: {
          workoutId: "w-upper-a",
          workoutName: "Upper A",
          number: 9,
          of: 48,
        },
      }),
      assignment({
        id: "pa-old",
        clientId: "client-old",
        clientName: "Old Client",
        status: "skipped",
      }),
    ],
    ...over,
  };
}

export const PROGRAMMES: ProgramSummary[] = [
  summary(),
  summary({
    id: "prog-ppl",
    name: "Hypertrophy PPL",
    durationWeeks: null,
    daysPerWeek: 3,
    workoutCount: 0,
    activeClientCount: 0,
  }),
];

export const EXERCISES: LibraryExercise[] = [
  {
    id: "ex-incline",
    name: "Incline DB press",
    category: "strength",
    primaryMuscles: ["m-chest"],
    secondaryMuscles: [],
    equipmentRequired: ["e-db"],
  },
  {
    id: "ex-dips",
    name: "Dips",
    category: "strength",
    primaryMuscles: ["m-chest", "m-triceps"],
    secondaryMuscles: [],
    equipmentRequired: [],
  },
  {
    id: "ex-Bench press",
    name: "Bench press",
    category: "strength",
    primaryMuscles: ["m-chest"],
    secondaryMuscles: [],
    equipmentRequired: ["e-bar"],
  },
];

export type FakeLibraryApi = {
  [K in keyof LibraryApi]: ReturnType<typeof vi.fn>;
};

export function fakeLibraryApi(
  over: Partial<FakeLibraryApi> = {},
): FakeLibraryApi {
  return {
    programmes: vi.fn().mockResolvedValue([]),
    programme: vi
      .fn()
      .mockImplementation((id: string) => Promise.resolve(detail({ id }))),
    createProgramme: vi.fn(),
    updateProgramme: vi.fn(),
    deleteProgramme: vi.fn().mockResolvedValue(undefined),
    assignProgramme: vi.fn().mockResolvedValue(undefined),
    unassignProgramme: vi.fn().mockResolvedValue(undefined),
    workouts: vi.fn().mockResolvedValue([]),
    workout: vi.fn().mockResolvedValue(workout()),
    createWorkout: vi.fn(),
    updateWorkout: vi.fn(),
    assignWorkout: vi.fn().mockResolvedValue(undefined),
    exercises: vi.fn().mockResolvedValue(EXERCISES),
    exercise: vi.fn().mockImplementation((id: string) =>
      Promise.resolve({
        id,
        name: EXERCISES.find((e) => e.id === id)?.name ?? "Exercise",
      }),
    ),
    muscleGroups: vi.fn().mockResolvedValue([
      { id: "m-chest", name: "Chest" },
      { id: "m-triceps", name: "Triceps" },
      { id: "m-quads", name: "Quadriceps" },
    ]),
    equipment: vi.fn().mockResolvedValue([
      { id: "e-db", name: "Dumbbell" },
      { id: "e-bar", name: "Barbell" },
    ]),
    clientSingleWorkouts: vi.fn().mockResolvedValue([]),
    ...over,
  };
}
