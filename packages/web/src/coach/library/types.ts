/**
 * Hand-kept mirrors of the API shapes the web coach Library reads for
 * programmes and workouts (PER-152). The backend is the source of truth;
 * each type names its handler or repository.
 */

// ─── Programmes (repositories/programRepository.ts) ─────────────────────────

/** GET /trainers/me/programs */
export interface ProgramSummary {
  id: string;
  name: string;
  description: string | null;
  /** null = ongoing (no end). */
  durationWeeks: number | null;
  daysPerWeek: number;
  workoutCount: number;
  activeClientCount: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ProgramWorkoutEntry {
  /** program_workouts row id. */
  id: string;
  workoutId: string;
  position: number;
  name: string;
  estimatedDurationMinutes: number | null;
}

/** PER-152: the client's Next and "workout N of 48" (sequence only). */
export interface NextWorkout {
  workoutId: string;
  workoutName: string;
  number: number;
  of: number | null;
}

export interface ProgramAssignmentEntry {
  id: string;
  clientId: string;
  clientName: string;
  clientInitials: string;
  avatarUrl: string | null;
  startDate: string;
  endDate: string | null;
  status: string;
  currentWeek: number;
  scheduleMode?: "dated" | "sequence";
  nextAssignmentId?: string | null;
  weekOfProgramme?: { week: number; of: number | null };
  /** Absent from an API older than PER-152. */
  next?: NextWorkout | null;
}

/** GET /trainers/me/programs/:id */
export interface ProgramDetail extends ProgramSummary {
  workouts: ProgramWorkoutEntry[];
  assignments: ProgramAssignmentEntry[];
}

/** POST/PUT /trainers/me/programs */
export interface ProgramInput {
  name: string;
  description: string | null;
  durationWeeks: number | null;
  daysPerWeek: number;
  workoutIds: string[];
}

// ─── Workouts (workouts/*, repositories/workoutRepository.ts) ───────────────

export type WorkoutVisibility = "private" | "friends" | "public";

/**
 * One set's prescription: exact `reps`, or a range from `reps` to
 * `repsMax` ("8–10"). The server omits `repsMax` for an exact number; the
 * builder always sends it (equal to `reps` when exact) so the server knows
 * this client understands ranges.
 */
export interface SetTarget {
  reps: number;
  repsMax?: number | null;
}

export interface WorkoutExerciseRef {
  id: string;
  name: string;
  category: string;
  difficultyLevel: string;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  sortOrder: number;
  supersetGroup: number | null;
  targetSets: number | null;
  targetRepsMin: number;
  targetRepsMax: number;
  targetDurationSeconds: number | null;
  restSeconds: number | null;
  notes: string | null;
  /** PER-111: omitted when the exercise only has the old range. */
  setTargets?: SetTarget[];
  exercise: WorkoutExerciseRef | null;
}

/** GET /workouts?type=mine, GET/POST/PATCH /workouts(/:id) */
export interface CoachWorkout {
  id: string;
  name: string;
  description: string | null;
  createdBy: string;
  visibility: WorkoutVisibility;
  estimatedDurationMinutes: number | null;
  showInOwnerLibrary: boolean;
  exercises: WorkoutExercise[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkoutExerciseInput {
  exerciseId: string;
  sortOrder: number;
  supersetGroup: number | null;
  targetSets: number | null;
  targetRepsMin: number;
  targetRepsMax: number;
  targetDurationSeconds?: number | null;
  restSeconds: number | null;
  notes?: string | null;
  /** Absent = keep stored per-set rows (design G's rule for old ranges). */
  setTargets?: SetTarget[];
}

export interface WorkoutInput {
  name: string;
  description: string | null;
  visibility: WorkoutVisibility;
  showInOwnerLibrary: boolean;
  exercises: WorkoutExerciseInput[];
}

// ─── Exercise library (exercises/*) ─────────────────────────────────────────

/** GET /exercises (inner page rows). Muscles and equipment are ids. */
export interface LibraryExercise {
  id: string;
  name: string;
  category: string | null;
  primaryMuscles: string[] | null;
  secondaryMuscles: string[] | null;
  equipmentRequired: string[] | null;
  description?: string | null;
  instructions?: string | null;
}

/** GET /exercises/muscle-groups and /exercises/equipment */
export interface ReferenceItem {
  id: string;
  name: string;
}

// ─── Assigning (trainersProgramsAssignHandler, workout-assignments) ─────────

export interface AssignProgrammeInput {
  clientId: string;
  showInPlan: boolean;
  showInLibrary: boolean;
}

/**
 * GET /trainers/me/clients/:clientId/workout-assignments
 * (`CoachClientAssignment`, programAssignmentRepository.ts): one OPEN
 * workout for the client. PER-140 reads it for the single workouts.
 */
export interface CoachClientAssignment {
  assignmentId: string;
  workoutId: string;
  name: string | null;
  estimatedDurationMinutes: number | null;
  dueDate: string | null;
  status: "assigned" | "started" | "completed" | "skipped";
  isProgrammeOccurrence: boolean;
  occurrenceIndex: number | null;
  isSwapped: boolean;
  /** PER-112: position in a sequence programme; absent otherwise. */
  sequenceIndex?: number;
}
